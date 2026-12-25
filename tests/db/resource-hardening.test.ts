import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupTestUsers,
  createAdminClient,
  createAnonClient,
  createTestUser,
  type TestUser,
} from "../helpers/supabase";

/**
 * Verifies the resource-reliability migration: notification dedupe by logical
 * event key and the combined rate-limit/analytics RPC. Uses reserved `.test`
 * test accounts (email preference disabled) so no provider email is queued.
 */
describe("resource reliability hardening", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let filmmaker: TestUser;
  const createdUserIds: string[] = [];
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e5).toString(36)}`;
  let filmId = "";
  const eventPath = `/resource-test-${stamp}`;
  const rateKey = createHash("sha256").update(`resource-test-${stamp}-${randomBytes(8).toString("hex")}`).digest("hex");
  const rateBucket = "resource_test";

  beforeAll(async () => {
    admin = createAdminClient();
    anon = createAnonClient();
    filmmaker = await createTestUser(admin, "resourcefilm", "filmmaker");
    createdUserIds.push(filmmaker.id);
    await admin.from("profiles").update({ email_notifications_enabled: false }).eq("id", filmmaker.id);
  });

  afterAll(async () => {
    if (admin) {
      await admin.from("email_outbox").delete().in("user_id", createdUserIds);
      if (filmId) {
        await admin.from("email_outbox").delete().eq("link_path", `/admin/submissions/${filmId}`);
        await admin.from("notifications").delete().contains("metadata", { film_id: filmId });
      }
      await admin.from("notifications").delete().in("user_id", createdUserIds);
      if (filmId) await admin.from("films").delete().eq("id", filmId);
      await admin.from("platform_events").delete().eq("path", eventPath);
      await admin.from("api_rate_limits").delete().eq("bucket", rateBucket).eq("key_hash", rateKey);
      await cleanupTestUsers(admin, createdUserIds);
    }
  });

  it("deduplicates duplicate submission notifications for the same submission timestamp", async () => {
    const { data: film, error: filmError } = await admin
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title: `Resource Film ${stamp}`,
        slug: `resource-film-${stamp}`,
        synopsis: "Resource reliability dedupe test draft with enough characters.",
        ai_visual_use: "none",
        moderation_status: "draft",
        publication_status: "unpublished",
      })
      .select("id")
      .single();
    expect(filmError).toBeNull();
    filmId = film!.id as string;

    const submittedAt = new Date().toISOString();
    const { error: updateError } = await admin
      .from("films")
      .update({ moderation_status: "pending_review", submitted_at: submittedAt })
      .eq("id", filmId);
    expect(updateError).toBeNull();

    // Keep any staff-alert rows (excluded from email anyway) away from scheduler.
    await admin
      .from("notifications")
      .delete()
      .contains("metadata", { film_id: filmId });

    const insertNotification = () =>
      admin
        .from("notifications")
        .insert({
          user_id: filmmaker.id,
          type: "submission_received",
          title: "Submission received for review",
          body: "Your film is now pending review.",
          link_path: `/dashboard/films/${filmId}`,
          metadata: { film_id: filmId },
        });

    const first = await insertNotification();
    expect(first.error).toBeNull();
    // Simulates two duplicate producers/RPC retries in the same logical event.
    const duplicate = await insertNotification();
    expect(duplicate.error).toBeNull();

    const { data: rows } = await admin
      .from("notifications")
      .select("id, metadata")
      .eq("user_id", filmmaker.id)
      .eq("type", "submission_received")
      .contains("metadata", { film_id: filmId });
    expect(rows).toHaveLength(1);
    expect(String(rows?.[0]?.metadata?.event_key)).toContain(`film:${filmId}:`);

    // A later resubmission timestamp is a distinct logical event and is allowed.
    const nextSubmittedAt = new Date(Date.now() + 2000).toISOString();
    await admin.from("films").update({ submitted_at: nextSubmittedAt }).eq("id", filmId);
    const resubmission = await insertNotification();
    expect(resubmission.error).toBeNull();
    const { data: afterResubmission } = await admin
      .from("notifications")
      .select("id")
      .eq("user_id", filmmaker.id)
      .eq("type", "submission_received")
      .contains("metadata", { film_id: filmId });
    expect(afterResubmission).toHaveLength(2);
  });

  it("creates one outbox email for duplicate notifications of the same logical event", async () => {
    const mailUser = await createTestUser(admin, "resourcemail", "filmmaker", {
      emailDomain: "indiesociety-mail.org",
    });
    createdUserIds.push(mailUser.id);
    await admin.from("profiles").update({ email_notifications_enabled: true }).eq("id", mailUser.id);

    const { data: film, error: filmError } = await admin
      .from("films")
      .insert({
        owner_id: mailUser.id,
        title: `Resource Mail Film ${stamp}`,
        slug: `resource-mail-film-${stamp}`,
        synopsis: "Resource reliability outbox dedupe test draft with enough characters.",
        ai_visual_use: "none",
        moderation_status: "draft",
        publication_status: "unpublished",
        submitted_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    expect(filmError).toBeNull();
    const mailFilmId = film!.id as string;

    const insertNotification = () =>
      admin.from("notifications").insert({
        user_id: mailUser.id,
        type: "submission_received",
        title: "Submission received for review",
        body: "Your film is now pending review.",
        link_path: `/dashboard/films/${mailFilmId}`,
        metadata: { film_id: mailFilmId },
      });

    const first = await insertNotification();
    expect(first.error).toBeNull();
    const duplicate = await insertNotification();
    expect(duplicate.error).toBeNull();

    const { data: notifications } = await admin
      .from("notifications")
      .select("id")
      .eq("user_id", mailUser.id)
      .eq("type", "submission_received")
      .contains("metadata", { film_id: mailFilmId });
    expect(notifications).toHaveLength(1);

    const { data: outbox, error: outboxError } = await admin
      .from("email_outbox")
      .select("id, notification_id, status")
      .eq("user_id", mailUser.id)
      .eq("type", "submission_received");
    expect(outboxError).toBeNull();
    expect(outbox).toHaveLength(1);
    expect(outbox?.[0]?.notification_id).toBe(notifications?.[0]?.id);

    // Keep the queued fixture away from any live scheduler during cleanup.
    await admin
      .from("email_outbox")
      .update({ next_attempt_at: new Date(Date.now() + 3_600_000).toISOString() })
      .eq("id", outbox![0]!.id as string);
  });

  it("enforces the IP-hash rate limit and records a batch of analytics events in one RPC", async () => {
    const first = await anon.rpc("record_platform_events_limited", {
      p_events: [
        { event_type: "page_view", film_id: null, path: eventPath, metadata: {} },
        { event_type: "search", film_id: null, path: eventPath, metadata: { query_length: 3, result_count: 0 } },
      ],
      p_rate_bucket: rateBucket,
      p_rate_key_hash: rateKey,
      p_rate_limit: 2,
      p_rate_window_seconds: 300,
    });
    expect(first.error).toBeNull();
    expect(first.data).toBe(true);

    const { data: recorded, error: recordedError } = await admin
      .from("platform_events")
      .select("event_type, path, metadata")
      .eq("path", eventPath);
    expect(recordedError).toBeNull();
    expect(recorded).toHaveLength(2);
    expect(recorded?.map((row) => row.event_type).sort()).toEqual(["page_view", "search"]);

    // Second request consumes the second slot in the fixed window.
    const second = await anon.rpc("record_platform_events_limited", {
      p_events: [{ event_type: "page_view", film_id: null, path: eventPath, metadata: {} }],
      p_rate_bucket: rateBucket,
      p_rate_key_hash: rateKey,
      p_rate_limit: 2,
      p_rate_window_seconds: 300,
    });
    expect(second.error).toBeNull();
    expect(second.data).toBe(true);

    // Third request is rate-limited and records nothing.
    const third = await anon.rpc("record_platform_events_limited", {
      p_events: [{ event_type: "page_view", film_id: null, path: eventPath, metadata: {} }],
      p_rate_bucket: rateBucket,
      p_rate_key_hash: rateKey,
      p_rate_limit: 2,
      p_rate_window_seconds: 300,
    });
    expect(third.error).toBeNull();
    expect(third.data).toBe(false);
    const { data: afterThird } = await admin.from("platform_events").select("id").eq("path", eventPath);
    expect(afterThird).toHaveLength(3);

    // Input validation rejects oversized batches.
    const invalid = await anon.rpc("record_platform_events_limited", {
      p_events: [],
      p_rate_bucket: rateBucket,
      p_rate_key_hash: rateKey,
      p_rate_limit: 60,
      p_rate_window_seconds: 300,
    });
    expect(invalid.error).not.toBeNull();
  });
});

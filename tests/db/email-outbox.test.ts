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
 * Transactional email outbox integration tests against the linked Supabase
 * project. Verifies the notification -> outbox trigger, opt-out preference,
 * RLS/grants, service-role claim/retry/sent state machine and admin requeue.
 */
describe("transactional email outbox and delivery state machine", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let member: TestUser;
  let optedOut: TestUser;
  let moderator: TestUser;
  let adminUser: TestUser;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    admin = createAdminClient();
    anon = createAnonClient();
    member = await createTestUser(admin, "emailmember", "member", { emailDomain: "indiesociety-mail.org" });
    optedOut = await createTestUser(admin, "emailoptout", "member", { emailDomain: "indiesociety-mail.org" });
    moderator = await createTestUser(admin, "emailmoderator", "moderator");
    adminUser = await createTestUser(admin, "emailadmin", "admin");
    createdUserIds.push(member.id, optedOut.id, moderator.id, adminUser.id);
    // Only the member used for outbox assertions needs email enqueuing.
    await admin.from("profiles").update({ email_notifications_enabled: true }).eq("id", member.id);
  });

  afterAll(async () => {
    if (admin) await cleanupTestUsers(admin, createdUserIds);
  });

  async function insertNotification(userId: string, title: string) {
    const { data, error } = await admin
      .from("notifications")
      .insert({
        user_id: userId,
        type: "submission_received",
        title,
        body: "Your film was received and is queued for human review.",
        link_path: "/dashboard/films",
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`notification insert failed: ${error?.message}`);
    // Keep rows out of reach of the live 5-minute scheduler during assertions;
    // tests that exercise claim move the specific row to due first.
    await admin
      .from("email_outbox")
      .update({ next_attempt_at: new Date(Date.now() + 3_600_000).toISOString() })
      .eq("notification_id", data.id);
    return data.id as string;
  }

  it("queues exactly one email snapshot when an in-app notification is created", async () => {
    const notificationId = await insertNotification(member.id, "Submission received");
    const { data: rows, error } = await admin
      .from("email_outbox")
      .select("*")
      .eq("notification_id", notificationId);
    expect(error).toBeNull();
    expect(rows).toHaveLength(1);
    expect(rows?.[0]).toMatchObject({
      user_id: member.id,
      recipient_email: member.email,
      type: "submission_received",
      title: "Submission received",
      link_path: "/dashboard/films",
      status: "queued",
      attempts: 0,
      max_attempts: 4,
      priority: 40,
    });
    // Unique per notification: direct duplicate snapshots are rejected by DB constraint.
    const { error: duplicateError } = await admin.from("email_outbox").insert({
      user_id: member.id,
      notification_id: notificationId,
      recipient_email: member.email,
      type: "submission_received",
      title: "Duplicate",
      body: "",
      link_path: "/dashboard/films",
    });
    expect(duplicateError?.code).toBe("23505");
  });

  it("never queues outbox email for reserved test/example recipient domains", async () => {
    await admin.from("profiles").update({ email_notifications_enabled: true }).eq("id", moderator.id);
    const notificationId = await insertNotification(moderator.id, "Reserved domain test");
    const { data: notificationRows } = await admin.from("notifications").select("id").eq("id", notificationId);
    expect(notificationRows).toHaveLength(1);
    const { data: outboxRows } = await admin.from("email_outbox").select("id").eq("notification_id", notificationId);
    expect(outboxRows ?? []).toHaveLength(0);
    await admin.from("profiles").update({ email_notifications_enabled: false }).eq("id", moderator.id);
  });

  it("respects the member email notification preference and can re-enable it", async () => {
    const { error: optOutError } = await optedOut.client
      .from("profiles")
      .update({ email_notifications_enabled: false })
      .eq("id", optedOut.id);
    expect(optOutError).toBeNull();

    const firstId = await insertNotification(optedOut.id, "While opted out");
    const { data: firstRows } = await admin.from("email_outbox").select("id").eq("notification_id", firstId);
    expect(firstRows ?? []).toHaveLength(0);

    const { error: optInError } = await optedOut.client
      .from("profiles")
      .update({ email_notifications_enabled: true })
      .eq("id", optedOut.id);
    expect(optInError).toBeNull();
    const secondId = await insertNotification(optedOut.id, "After opting back in");
    const { data: secondRows } = await admin.from("email_outbox").select("*").eq("notification_id", secondId);
    expect(secondRows).toHaveLength(1);
    expect(secondRows?.[0].status).toBe("queued");
  });

  it("blocks direct client writes and restricts reads to administrators", async () => {
    const { data: memberRows } = await member.client.from("email_outbox").select("id");
    expect(memberRows ?? []).toHaveLength(0);

    const { data: moderatorRows } = await moderator.client.from("email_outbox").select("id");
    expect(moderatorRows ?? []).toHaveLength(0);

    const { data: adminRows, error: adminReadError } = await adminUser.client
      .from("email_outbox")
      .select("id")
      .eq("user_id", member.id);
    expect(adminReadError).toBeNull();
    expect((adminRows ?? []).length).toBeGreaterThanOrEqual(1);

    const { data: anonRows } = await anon.from("email_outbox").select("id");
    expect(anonRows ?? []).toHaveLength(0);

    for (const client of [member.client, moderator.client, adminUser.client]) {
      const { error: insertError } = await client.from("email_outbox").insert({
        user_id: member.id,
        recipient_email: "attacker@example.com",
        type: "submission_received",
        title: "Injected",
        body: "",
      });
      expect(insertError).not.toBeNull();
      const { error: updateError } = await client
        .from("email_outbox")
        .update({ status: "sent" })
        .eq("user_id", member.id);
      expect(updateError).not.toBeNull();
    }
    const { data: stillQueued } = await admin
      .from("email_outbox")
      .select("status")
      .eq("user_id", member.id)
      .eq("status", "sent");
    expect(stillQueued ?? []).toHaveLength(0);
  });

  it("requires service_role to claim or mark outbox rows", async () => {
    for (const client of [member.client, adminUser.client, anon]) {
      const { error: claimError } = await client.rpc("claim_email_outbox", { p_limit: 1 });
      expect(claimError).not.toBeNull();
      const { error: sentError } = await client.rpc("mark_email_outbox_sent", { p_id: crypto.randomUUID() });
      expect(sentError).not.toBeNull();
      const { error: failError } = await client.rpc("mark_email_outbox_failed", {
        p_id: crypto.randomUUID(),
        p_error: "nope",
        p_retryable: true,
        p_retry_delay_seconds: 60,
      });
      expect(failError).not.toBeNull();
      const { error: deferError } = await client.rpc("defer_email_outbox", {
        p_id: crypto.randomUUID(),
        p_reason: "nope",
        p_delay_seconds: 900,
      });
      expect(deferError).not.toBeNull();
    }
    const { error: statsError } = await anon.rpc("get_email_outbox_stats");
    expect(statsError).not.toBeNull();
  });

  it("defers a claimed row for quota exhaustion without consuming a retry attempt", async () => {
    const notificationId = await insertNotification(member.id, "Quota deferral");
    const { data: queuedRow } = await admin
      .from("email_outbox")
      .select("id")
      .eq("notification_id", notificationId)
      .single();
    const outboxId = queuedRow!.id as string;
    await admin
      .from("email_outbox")
      .update({ next_attempt_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", outboxId);
    const { data: claimed, error: claimError } = await admin.rpc("claim_email_outbox", { p_limit: 100 });
    expect(claimError).toBeNull();
    const mine = (claimed as Array<{ id: string; attempts: number }>).find((row) => row.id === outboxId);
    expect(mine?.attempts).toBe(1);

    const { error: deferError } = await admin.rpc("defer_email_outbox", {
      p_id: outboxId,
      p_reason: "provider_429: daily quota exceeded",
      p_delay_seconds: 900,
    });
    expect(deferError).toBeNull();
    const { data: deferred } = await admin.from("email_outbox").select("*").eq("id", outboxId).single();
    expect(deferred).toMatchObject({
      status: "queued",
      attempts: 0,
      locked_at: null,
      last_error: "provider_429: daily quota exceeded",
    });
    expect(new Date(deferred!.next_attempt_at).getTime()).toBeGreaterThan(Date.now() + 600_000);
    // Keep it out of the live scheduler's path until cleanup.
    await admin
      .from("email_outbox")
      .update({ next_attempt_at: new Date(Date.now() + 3_600_000).toISOString() })
      .eq("id", outboxId);
  });

  it("claims, retries with backoff, fails permanently, sends once and rejects invalid transitions", async () => {
    const notificationId = await insertNotification(member.id, "Delivery flow");
    const { data: queuedRow } = await admin
      .from("email_outbox")
      .select("id")
      .eq("notification_id", notificationId)
      .single();
    expect(queuedRow?.id).toBeTruthy();
    const outboxId = queuedRow!.id as string;

    // Make this row immediately due and claim it (the RPC claims all due rows up to limit).
    await admin
      .from("email_outbox")
      .update({ next_attempt_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", outboxId);
    const { data: claimed, error: claimError } = await admin.rpc("claim_email_outbox", { p_limit: 100 });
    expect(claimError).toBeNull();
    const mine = (claimed as Array<{ id: string; status: string; attempts: number }>).find(
      (row) => row.id === outboxId,
    );
    expect(mine).toMatchObject({ id: outboxId, status: "sending", attempts: 1 });

    // Retryable failure -> returns to queued with backoff (minimum 30s) and error recorded.
    const { error: failRetryError } = await admin.rpc("mark_email_outbox_failed", {
      p_id: outboxId,
      p_error: "provider_429: rate limited",
      p_retryable: true,
      p_retry_delay_seconds: 0,
    });
    expect(failRetryError).toBeNull();
    const { data: retried } = await admin.from("email_outbox").select("*").eq("id", outboxId).single();
    expect(retried).toMatchObject({
      status: "queued",
      attempts: 1,
      last_error: "provider_429: rate limited",
      locked_at: null,
    });
    expect(new Date(retried!.next_attempt_at).getTime()).toBeGreaterThan(Date.now() + 20_000);

    // Bring it forward for the next attempt.
    await admin
      .from("email_outbox")
      .update({ next_attempt_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", outboxId);
    const { data: claimedAgain, error: claimAgainError } = await admin.rpc("claim_email_outbox", { p_limit: 100 });
    expect(claimAgainError).toBeNull();
    const mineAgain = (claimedAgain as Array<{ id: string; attempts: number }>).find((row) => row.id === outboxId);
    expect(mineAgain?.attempts).toBe(2);

    // Mark sent; only valid while sending. Provider id is stored (truncated).
    const { error: sentError } = await admin.rpc("mark_email_outbox_sent", {
      p_id: outboxId,
      p_provider_message_id: "re_msg_abc123",
    });
    expect(sentError).toBeNull();
    const { data: sentRow } = await admin.from("email_outbox").select("*").eq("id", outboxId).single();
    expect(sentRow).toMatchObject({ status: "sent", provider_message_id: "re_msg_abc123", locked_at: null });
    expect(sentRow?.sent_at).toBeTruthy();

    // A second mark_sent is rejected because the row is no longer being sent.
    const { error: doubleSentError } = await admin.rpc("mark_email_outbox_sent", { p_id: outboxId });
    expect(doubleSentError?.code).toBe("P0002");

    // Exercise a permanent failure and admin requeue using a second notification.
    const permanentNotification = await insertNotification(member.id, "Permanent failure");
    const { data: permanentQueued } = await admin
      .from("email_outbox")
      .select("id")
      .eq("notification_id", permanentNotification)
      .single();
    const permanentId = permanentQueued!.id as string;
    await admin
      .from("email_outbox")
      .update({ next_attempt_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", permanentId);
    const { data: claimedThird } = await admin.rpc("claim_email_outbox", { p_limit: 100 });
    expect((claimedThird as Array<{ id: string }>).some((row) => row.id === permanentId)).toBe(true);
    const { error: permanentError } = await admin.rpc("mark_email_outbox_failed", {
      p_id: permanentId,
      p_error: "provider_422: invalid recipient",
      p_retryable: false,
      p_retry_delay_seconds: 60,
    });
    expect(permanentError).toBeNull();
    const { data: failedRow } = await admin.from("email_outbox").select("*").eq("id", permanentId).single();
    expect(failedRow).toMatchObject({ status: "failed", last_error: "provider_422: invalid recipient" });

    // Mark failed on a non-sending row is rejected.
    const { error: invalidFail } = await admin.rpc("mark_email_outbox_failed", {
      p_id: permanentId,
      p_error: "again",
      p_retryable: true,
      p_retry_delay_seconds: 60,
    });
    expect(invalidFail?.code).toBe("P0002");

    // Non-admin moderator cannot requeue; admin can, resetting attempts/status, audited.
    const { error: moderatorRequeue } = await moderator.client.rpc("admin_requeue_email", { p_id: permanentId });
    expect(moderatorRequeue).not.toBeNull();
    const { error: adminRequeue } = await adminUser.client.rpc("admin_requeue_email", { p_id: permanentId });
    expect(adminRequeue).toBeNull();
    const { data: requeued } = await admin.from("email_outbox").select("*").eq("id", permanentId).single();
    expect(requeued).toMatchObject({
      status: "queued",
      attempts: 0,
      last_error: null,
      sent_at: null,
      provider_message_id: null,
    });
    const { data: auditRows } = await admin
      .from("moderation_audit_logs")
      .select("action, metadata")
      .eq("action", "email_requeued")
      .contains("metadata", { outbox_id: permanentId });
    expect(auditRows?.length).toBe(1);

    // Keep the requeued fixture away from the live scheduler until cleanup.
    await admin
      .from("email_outbox")
      .update({ next_attempt_at: new Date(Date.now() + 3_600_000).toISOString() })
      .eq("id", permanentId);

    // Requeue on a queued (not failed) row is rejected.
    const { error: requeueQueued } = await adminUser.client.rpc("admin_requeue_email", { p_id: permanentId });
    expect(requeueQueued).not.toBeNull();

    const { data: stats, error: statsError } = await admin.rpc("get_email_outbox_stats");
    expect(statsError).toBeNull();
    expect(stats).toMatchObject({
      sent_today: expect.any(Number),
      sent_month: expect.any(Number),
      queued: expect.any(Number),
      sending: expect.any(Number),
      stale_sending: expect.any(Number),
      failed: expect.any(Number),
    });
  });
});

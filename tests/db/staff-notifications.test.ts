import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupTestUsers,
  createAdminClient,
  createTestUser,
  type TestUser,
} from "../helpers/supabase";

/**
 * Verifies the staff_new_submission notification trigger: staff receive one
 * in-app notification and one queued email snapshot (no private notes), the
 * submitting filmmaker does not receive the staff alert, and opted-out staff
 * receive no email outbox row. All test records are removed afterwards.
 */
describe("staff new-submission notifications and email outbox", () => {
  let admin: SupabaseClient;
  let staff: TestUser;
  let filmmaker: TestUser;
  let ownerEmailBefore: boolean | null = null;
  const createdUserIds: string[] = [];
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e5).toString(36)}`;
  let filmId = "";

  beforeAll(async () => {
    admin = createAdminClient();
    staff = await createTestUser(admin, "staffnotify", "moderator");
    filmmaker = await createTestUser(admin, "subnotify", "filmmaker");
    createdUserIds.push(staff.id, filmmaker.id);
    // Staff alerts only queue email when the staff member has email enabled.
    await admin.from("profiles").update({ email_notifications_enabled: true }).eq("id", staff.id);
    const ownerId = "86d7c35e-1272-4749-8a33-1daf345569a7";
    const { data: owner } = await admin
      .from("profiles")
      .select("email_notifications_enabled")
      .eq("id", ownerId)
      .maybeSingle();
    if (owner) {
      ownerEmailBefore = owner.email_notifications_enabled;
      await admin.from("profiles").update({ email_notifications_enabled: false }).eq("id", ownerId);
    }
  });

  afterAll(async () => {
    if (filmId) {
      await admin.from("notifications").delete().contains("metadata", { film_id: filmId });
      await admin.from("email_outbox").delete().in("user_id", createdUserIds);
      await admin.from("notifications").delete().in("user_id", createdUserIds);
    }
    if (ownerEmailBefore !== null) {
      await admin
        .from("profiles")
        .update({ email_notifications_enabled: ownerEmailBefore })
        .eq("id", "86d7c35e-1272-4749-8a33-1daf345569a7");
    }
    await cleanupTestUsers(admin, createdUserIds);
  });

  it("notifies staff and queues an email snapshot without alerting the filmmaker", async () => {
    const { data: film, error: filmError } = await admin
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title: `Staff Notify Film ${stamp}`,
        slug: `staff-notify-${stamp}`,
        synopsis: "Draft used to verify staff submission notifications.",
        ai_visual_use: "none",
        moderation_status: "draft",
        publication_status: "unpublished",
      })
      .select("id")
      .single();
    expect(filmError).toBeNull();
    filmId = film!.id as string;

    const { error: updateError } = await admin
      .from("films")
      .update({ moderation_status: "pending_review", submitted_at: new Date().toISOString() })
      .eq("id", filmId);
    expect(updateError).toBeNull();

    // Keep the queued fixture away from the live scheduler while assertions run.
    await admin
      .from("email_outbox")
      .update({ next_attempt_at: new Date(Date.now() + 3_600_000).toISOString() })
      .eq("user_id", staff.id)
      .eq("type", "staff_new_submission");

    const { data: staffNotifications } = await admin
      .from("notifications")
      .select("id, user_id, type, title, body, link_path")
      .eq("user_id", staff.id)
      .eq("type", "staff_new_submission");
    expect(staffNotifications).toHaveLength(1);
    expect(staffNotifications?.[0]?.link_path).toBe(`/admin/submissions/${filmId}`);
    expect(staffNotifications?.[0]?.body).toContain(`Staff Notify Film ${stamp}`);
    expect(staffNotifications?.[0]?.body).not.toMatch(/private|notes|email/i);

    const { data: staffOutbox } = await admin
      .from("email_outbox")
      .select("id, notification_id, recipient_email, type, title, status, link_path")
      .eq("user_id", staff.id)
      .eq("type", "staff_new_submission");
    expect(staffOutbox).toHaveLength(1);
    expect(staffOutbox?.[0]?.status).toBe("queued");
    expect(staffOutbox?.[0]?.link_path).toBe(`/admin/submissions/${filmId}`);

    const { data: filmmakerNotifications } = await admin
      .from("notifications")
      .select("id, type")
      .eq("user_id", filmmaker.id)
      .eq("type", "staff_new_submission");
    expect(filmmakerNotifications ?? []).toHaveLength(0);
  });

  it("does not enqueue staff email when the staff member opted out", async () => {
    await admin.from("profiles").update({ email_notifications_enabled: false }).eq("id", staff.id);
    const { data: film } = await admin
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title: `Staff OptOut Film ${stamp}`,
        slug: `staff-optout-${stamp}`,
        synopsis: "Second draft used to verify opt-out behavior.",
        ai_visual_use: "none",
        moderation_status: "draft",
        publication_status: "unpublished",
      })
      .select("id")
      .single();
    const secondFilmId = film!.id as string;
    await admin.from("films").update({ moderation_status: "pending_review" }).eq("id", secondFilmId);

    const { data: outbox } = await admin
      .from("email_outbox")
      .select("id")
      .eq("user_id", staff.id)
      .eq("link_path", `/admin/submissions/${secondFilmId}`);
    expect(outbox ?? []).toHaveLength(0);
    // In-app notification is still created.
    const { data: notif } = await admin
      .from("notifications")
      .select("id")
      .eq("user_id", staff.id)
      .contains("metadata", { film_id: secondFilmId });
    expect(notif).toHaveLength(1);

    await admin.from("notifications").delete().contains("metadata", { film_id: secondFilmId });
    await admin.from("films").delete().eq("id", secondFilmId);
    await admin.from("profiles").update({ email_notifications_enabled: true }).eq("id", staff.id);
  });
});

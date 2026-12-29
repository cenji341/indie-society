import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  authorizeFilmForTest,
  cleanupTestUsers,
  createAdminClient,
  createAnonClient,
  createTestUser,
  type TestUser,
} from "../helpers/supabase";
import { createPublishedFilmForTest, createPublishedSeriesForTest } from "../helpers/published-works";
import { parseViewingVideo } from "../../lib/validation/urls";

const OWNER_PROFILE_ID = "86d7c35e-1272-4749-8a33-1daf345569a7";
const TEST_CHANNEL_ID = "UCwebsiteOnlyTest";
const RIGHTS = {
  music: true,
  footage: true,
  artwork: true,
  performances: true,
  other_third_party: true,
  notes: "Website-only exception database test authorization evidence.",
};

function expectNoError(error: { message?: string } | null, context: string): void {
  if (error) throw new Error(`${context}: ${error.message ?? "unknown error"}`);
}

describe("Website-only exceptions: admin-only restrictions, YouTube blocking and publication", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let filmmaker: TestUser;
  let filmmakerB: TestUser;
  let member: TestUser;
  let moderator: TestUser;
  let adminUser: TestUser;
  let dramaId = "";
  let ownerEmailBefore: boolean | null = null;
  let channelSettingBefore: unknown = null;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    admin = createAdminClient();
    anon = createAnonClient();
    const { data: owner } = await admin
      .from("profiles")
      .select("email_notifications_enabled")
      .eq("id", OWNER_PROFILE_ID)
      .maybeSingle();
    if (owner) {
      ownerEmailBefore = owner.email_notifications_enabled;
      await admin.from("profiles").update({ email_notifications_enabled: false }).eq("id", OWNER_PROFILE_ID);
    }
    const { data: existingChannel } = await admin
      .from("site_settings")
      .select("value")
      .eq("key", "youtube_channel")
      .maybeSingle();
    channelSettingBefore = existingChannel?.value ?? null;
    expectNoError(
      (
        await admin.from("site_settings").upsert(
          {
            key: "youtube_channel",
            value: {
              channel_id: TEST_CHANNEL_ID,
              channel_title: "Indie Society Website-Only Test",
              channel_handle: "@indiesocietyonline",
              channel_url: "https://www.youtube.com/@indiesocietyonline",
              status: "active",
            },
          },
          { onConflict: "key" },
        )
      ).error,
      "youtube channel setting setup",
    );

    filmmaker = await createTestUser(admin, "wo_filmmaker", "filmmaker");
    filmmakerB = await createTestUser(admin, "wo_filmmaker2", "filmmaker");
    member = await createTestUser(admin, "wo_member", "member");
    moderator = await createTestUser(admin, "wo_moderator", "moderator");
    adminUser = await createTestUser(admin, "wo_admin", "admin");
    createdUserIds.push(filmmaker.id, filmmakerB.id, member.id, moderator.id, adminUser.id);

    const { data: genre, error: genreError } = await admin.from("genres").select("id").eq("slug", "drama").single();
    if (genreError || !genre) throw new Error(`genre lookup failed: ${genreError?.message}`);
    dramaId = genre.id as string;
  });

  afterAll(async () => {
    if (admin) {
      if (channelSettingBefore !== null) {
        await admin.from("site_settings").upsert({ key: "youtube_channel", value: channelSettingBefore }, { onConflict: "key" });
      } else {
        await admin.from("site_settings").delete().eq("key", "youtube_channel");
      }
      await cleanupTestUsers(admin, createdUserIds);
    }
    if (admin && ownerEmailBefore !== null) {
      await admin.from("profiles").update({ email_notifications_enabled: ownerEmailBefore }).eq("id", OWNER_PROFILE_ID);
    }
  });

  async function setWebsiteOnlyAs(
    client: SupabaseClient,
    workType: "film" | "series",
    targetId: string,
    overrides: {
      note?: string;
      reference?: string | null;
      documented?: boolean;
      details?: string;
    } = {},
  ) {
    const { data, error } = await client.rpc("admin_set_website_only_exception", {
      p_work_type: workType,
      p_film_id: workType === "film" ? targetId : null,
      p_series_id: workType === "series" ? targetId : null,
      p_internal_note: overrides.note ?? "Internal note: creator only granted website feature permission.",
      p_permission_reference: overrides.reference === undefined ? "Ops mailbox thread 2026-12-26" : overrides.reference,
      p_website_permission_documented: overrides.documented ?? true,
      p_website_permission_details:
        overrides.details ??
        "Creator confirmed in writing that Indie Society may feature this work on its website using the existing external video embed; permission recorded in the ops mailbox.",
    });
    return { data: data ? String(data) : null, error };
  }

  async function setWebsiteOnly(
    workType: "film" | "series",
    targetId: string,
    overrides: {
      note?: string;
      reference?: string | null;
      documented?: boolean;
      details?: string;
    } = {},
  ) {
    return setWebsiteOnlyAs(adminUser.client, workType, targetId, overrides);
  }

  async function removeWebsiteOnlyAs(
    client: SupabaseClient,
    workType: "film" | "series",
    targetId: string,
    reason: string | null = null,
  ) {
    return client.rpc("admin_remove_website_only_exception", {
      p_work_type: workType,
      p_film_id: workType === "film" ? targetId : null,
      p_series_id: workType === "series" ? targetId : null,
      p_reason: reason,
    });
  }

  async function removeWebsiteOnly(workType: "film" | "series", targetId: string, reason: string | null = null) {
    return removeWebsiteOnlyAs(adminUser.client, workType, targetId, reason);
  }

  async function createApprovedUnpublishedFilm(title: string, viewingUrl: string) {
    const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
    const { data: film, error: insertError } = await filmmaker.client
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title,
        synopsis: "A complete synopsis used to verify website-only publication rules in the database tests.",
        release_year: 2026,
        runtime_minutes: 11,
        country: "Testland",
        language: "English",
        primary_genre_id: dramaId,
        poster_path: `${filmmaker.id}/wo-${stamp}/poster.png`,
        is_original_work: true,
        has_artwork_permission: true,
        ai_visual_use: "none",
        viewing_url: viewingUrl,
      })
      .select("id")
      .single();
    expectNoError(insertError, "website-only test film insert");
    if (!film?.id) throw new Error("film insert returned no id");
    const filmId = film.id as string;
    expectNoError((await filmmaker.client.from("film_genres").insert({ film_id: filmId, genre_id: dramaId })).error, "film genre insert");
    expectNoError(
      (
        await filmmaker.client.from("credits").insert({
          film_id: filmId,
          person_name: "Website Only Director",
          credit_type: "director",
          display_order: 0,
        })
      ).error,
      "film credit insert",
    );
    await authorizeFilmForTest(filmmaker.client, filmId);
    expectNoError(
      (await filmmaker.client.rpc("submit_film_for_review", { p_film_id: filmId, p_guidelines_confirmed: true })).error,
      "film submit",
    );
    expectNoError(
      (
        await moderator.client.rpc("moderate_film", {
          p_film_id: filmId,
          p_decision: "approved",
          p_private_notes: "Approved for website-only publication test.",
          p_filmmaker_feedback: "Approved.",
          p_reason: null,
        })
      ).error,
      "film moderate",
    );
    return filmId;
  }

  async function createApprovedSeriesWithTwoEpisodes(
    title: string,
    episode1Url: string,
    episode2Url: string,
  ): Promise<{ seriesId: string; seasonId: string; episode1Id: string; episode2Id: string }> {
    const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
    const { data: series, error: seriesError } = await filmmaker.client
      .from("series")
      .insert({
        owner_id: filmmaker.id,
        title,
        tagline: "Website-only publication test series.",
        synopsis: "A complete series synopsis used to verify website-only series publication rules.",
        release_year: 2026,
        primary_genre_id: dramaId,
        country: "Testland",
        language: "English",
        production_company: "Website Only Test Collective",
        official_website_url: "https://series.example/website-only",
        poster_path: `${filmmaker.id}/wo-${stamp}/series-poster.png`,
      })
      .select("id")
      .single();
    expectNoError(seriesError, "series insert");
    if (!series?.id) throw new Error("series insert returned no id");
    const seriesId = series.id as string;
    expectNoError((await filmmaker.client.from("series_genres").insert({ series_id: seriesId, genre_id: dramaId })).error, "series genre insert");
    expectNoError(
      (
        await filmmaker.client.from("series_credits").insert({
          series_id: seriesId,
          person_name: "Website Only Series Creator",
          credit_type: "director",
          display_order: 0,
          profile_id: filmmaker.id,
        })
      ).error,
      "series credit insert",
    );
    const { data: season, error: seasonError } = await filmmaker.client
      .from("series_seasons")
      .insert({ series_id: seriesId, season_number: 1, title: "Season One" })
      .select("id")
      .single();
    expectNoError(seasonError, "season insert");
    if (!season?.id) throw new Error("season insert returned no id");
    const seasonId = season.id as string;

    const baseEpisode = {
      series_id: seriesId,
      season_id: seasonId,
      synopsis: "A complete episode synopsis long enough to satisfy episode submission validation rules.",
      runtime_minutes: 22,
      thumbnail_path: `${filmmaker.id}/wo-${stamp}/episode-thumb.png`,
      ai_visual_use: "none",
      rights_declarations: RIGHTS,
    };
    const { data: ep1, error: ep1Error } = await filmmaker.client
      .from("series_episodes")
      .insert({ ...baseEpisode, episode_number: 1, title: `${title} Episode One`, viewing_url: episode1Url })
      .select("id")
      .single();
    const { data: ep2, error: ep2Error } = await filmmaker.client
      .from("series_episodes")
      .insert({ ...baseEpisode, episode_number: 2, title: `${title} Episode Two`, viewing_url: episode2Url })
      .select("id")
      .single();
    expectNoError(ep1Error, "episode 1 insert");
    expectNoError(ep2Error, "episode 2 insert");
    if (!ep1?.id || !ep2?.id) throw new Error("episode insert returned no id");
    const episode1Id = ep1.id as string;
    const episode2Id = ep2.id as string;

    expectNoError(
      (
        await filmmaker.client.rpc("record_distribution_authorization", {
          p_work_type: "episode",
          p_film_id: null,
          p_episode_id: episode1Id,
          p_checkbox_1: true,
          p_checkbox_2: true,
          p_rights_declarations: RIGHTS,
          p_ip_address: null,
          p_user_agent: "website-only-db-test",
        })
      ).error,
      "episode 1 authorization",
    );
    expectNoError(
      (
        await filmmaker.client.rpc("submit_series_for_review", {
          p_series_id: seriesId,
          p_guidelines_confirmed: true,
        })
      ).error,
      "series submit",
    );
    expectNoError(
      (
        await moderator.client.rpc("moderate_series", {
          p_series_id: seriesId,
          p_decision: "approved",
          p_private_notes: "Approved for website-only series test.",
          p_filmmaker_feedback: "Approved.",
          p_reason: null,
          p_violation_category: null,
        })
      ).error,
      "series moderate",
    );
    expectNoError(
      (
        await moderator.client.rpc("moderate_episode", {
          p_episode_id: episode1Id,
          p_decision: "approved",
          p_private_notes: "Approved for website-only series test.",
          p_filmmaker_feedback: "Approved.",
          p_reason: null,
          p_violation_category: null,
        })
      ).error,
      "episode 1 moderate",
    );
    return { seriesId, seasonId, episode1Id, episode2Id };
  }

  it("restricts exception creation/update/removal to administrators, keeps notes private and audits all changes", async () => {
    const film = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Website-Only RLS Film",
    });

    // Standard authorized film starts eligible for YouTube upload.
    const { data: allowedBefore } = await moderator.client.rpc("work_youtube_upload_allowed", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
    });
    expect(allowedBefore).toBe(true);

    // Filmmakers, members and moderators cannot set or remove exceptions.
    for (const user of [filmmaker, filmmakerB, member, moderator]) {
      const denied = await setWebsiteOnlyAs(user.client, "film", film.id);
      expect(denied.error).not.toBeNull();
      expect(denied.error?.message ?? "").toMatch(/administrator access required/i);
      const deniedRemove = await removeWebsiteOnlyAs(user.client, "film", film.id, "Not allowed");
      expect(deniedRemove.error).not.toBeNull();
      expect(deniedRemove.error?.message ?? "").toMatch(/administrator access required/i);
    }
    const anonDenied = await setWebsiteOnlyAs(anon, "film", film.id);
    expect(anonDenied.error).not.toBeNull();

    // Validation: required internal note, explicit documented permission, documentation details and valid target.
    const shortNote = await setWebsiteOnly("film", film.id, { note: "x" });
    expect(shortNote.error?.message ?? "").toMatch(/internal note/i);
    const undocumented = await setWebsiteOnly("film", film.id, { documented: false });
    expect(undocumented.error?.message ?? "").toMatch(/documented website-feature permission/i);
    const missingDetails = await setWebsiteOnly("film", film.id, { details: " " });
    expect(missingDetails.error?.message ?? "").toMatch(/website-permission documentation/i);
    const invalidType = await adminUser.client.rpc("admin_set_website_only_exception", {
      p_work_type: "episode",
      p_film_id: film.id,
      p_series_id: null,
      p_internal_note: "Invalid target type",
      p_permission_reference: null,
      p_website_permission_documented: true,
      p_website_permission_details: "Trying to bypass series inheritance with an episode target.",
    });
    expect(invalidType.error).not.toBeNull();
    expect(invalidType.error?.message ?? "").toMatch(/film or series/i);
    const missingFilm = await setWebsiteOnly("film", "11111111-1111-4111-8111-111111111111");
    expect(missingFilm.error?.message ?? "").toMatch(/film not found/i);

    // Administrator creates the exception with all required evidence.
    const created = await setWebsiteOnly("film", film.id);
    expect(created.error).toBeNull();
    expect(created.data).toBeTruthy();
    const exceptionId = created.data as string;

    const { data: row } = await admin.from("website_only_exceptions").select("*").eq("id", exceptionId).single();
    expect(row).toMatchObject({
      id: exceptionId,
      work_type: "film",
      film_id: film.id,
      series_id: null,
      internal_note: "Internal note: creator only granted website feature permission.",
      permission_reference: "Ops mailbox thread 2026-12-26",
      website_permission_documented: true,
      created_by: adminUser.id,
      updated_by: adminUser.id,
      removed_by: null,
      removed_at: null,
    });
    expect(row?.website_permission_details).toMatch(/confirmed in writing/i);
    expect(row?.created_at).toBeTruthy();
    expect(row?.updated_at).toBeTruthy();

    // Staff can read the private exception; creators/members cannot; anon has no grant.
    const { data: adminRows } = await adminUser.client.from("website_only_exceptions").select("id").eq("id", exceptionId);
    expect(adminRows).toHaveLength(1);
    const { data: moderatorRows } = await moderator.client.from("website_only_exceptions").select("id").eq("id", exceptionId);
    expect(moderatorRows).toHaveLength(1);
    const { data: filmmakerRows } = await filmmaker.client.from("website_only_exceptions").select("id").eq("id", exceptionId);
    expect(filmmakerRows ?? []).toHaveLength(0);
    const { data: memberRows } = await member.client.from("website_only_exceptions").select("id").eq("id", exceptionId);
    expect(memberRows ?? []).toHaveLength(0);
    const { error: anonReadError } = await anon.from("website_only_exceptions").select("id").eq("id", exceptionId);
    expect(anonReadError).not.toBeNull();

    // Direct client writes are denied even for staff/admin accounts; only the admin RPC can mutate.
    const { error: filmmakerInsert } = await filmmaker.client.from("website_only_exceptions").insert({
      work_type: "film",
      film_id: film.id,
      internal_note: "Forged exception",
      website_permission_documented: true,
      website_permission_details: "Forged permission details",
    });
    expect(filmmakerInsert).not.toBeNull();
    const { error: moderatorUpdate } = await moderator.client
      .from("website_only_exceptions")
      .update({ internal_note: "Moderator tampering" })
      .eq("id", exceptionId);
    expect(moderatorUpdate).not.toBeNull();
    const { error: moderatorDelete } = await moderator.client.from("website_only_exceptions").delete().eq("id", exceptionId);
    expect(moderatorDelete).not.toBeNull();
    const { error: adminDirectUpdate } = await adminUser.client
      .from("website_only_exceptions")
      .update({ internal_note: "Direct admin table tampering" })
      .eq("id", exceptionId);
    expect(adminDirectUpdate).not.toBeNull();

    // Create audit entry captures target, actor and evidence.
    const { data: createAudit } = await admin
      .from("moderation_audit_logs")
      .select("action, previous_status, new_status, entity_type, actor_id, metadata")
      .eq("film_id", film.id)
      .eq("action", "website_only_exception_created")
      .single();
    expect(createAudit).toMatchObject({
      action: "website_only_exception_created",
      previous_status: "standard",
      new_status: "website_only",
      entity_type: "film",
      actor_id: adminUser.id,
    });
    expect(createAudit?.metadata).toMatchObject({
      exception_id: exceptionId,
      work_type: "film",
      internal_note: "Internal note: creator only granted website feature permission.",
      permission_reference: "Ops mailbox thread 2026-12-26",
      website_permission_documented: true,
    });

    // Exception blocks YouTube eligibility immediately.
    const { data: websiteOnlyFlag } = await moderator.client.rpc("work_is_website_only", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
    });
    expect(websiteOnlyFlag).toBe(true);
    const { data: allowedAfter } = await moderator.client.rpc("work_youtube_upload_allowed", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
    });
    expect(allowedAfter).toBe(false);

    // Update keeps one active row, preserves creator/created_at and records the updater/audit.
    const updated = await setWebsiteOnly("film", film.id, {
      note: "Updated internal note with follow-up details.",
      reference: "Support conversation #42",
      details: "Updated documentation: creator re-confirmed website-only permission; no YouTube channel upload permission granted.",
    });
    expect(updated.error).toBeNull();
    expect(updated.data).toBe(exceptionId);
    const { data: updatedRow } = await admin.from("website_only_exceptions").select("*").eq("id", exceptionId).single();
    expect(updatedRow).toMatchObject({
      id: exceptionId,
      created_by: adminUser.id,
      updated_by: adminUser.id,
      internal_note: "Updated internal note with follow-up details.",
      permission_reference: "Support conversation #42",
      removed_at: null,
    });
    expect(updatedRow?.created_at).toBe(row?.created_at);
    const { data: activeRows } = await admin
      .from("website_only_exceptions")
      .select("id")
      .eq("work_type", "film")
      .eq("film_id", film.id)
      .is("removed_at", null);
    expect(activeRows).toHaveLength(1);
    const { data: updateAudit } = await admin
      .from("moderation_audit_logs")
      .select("action, previous_status, new_status, metadata")
      .eq("film_id", film.id)
      .eq("action", "website_only_exception_updated")
      .single();
    expect(updateAudit).toMatchObject({
      action: "website_only_exception_updated",
      previous_status: "website_only",
      new_status: "website_only",
    });
    expect(updateAudit?.metadata).toMatchObject({
      internal_note: "Updated internal note with follow-up details.",
      previous_internal_note: "Internal note: creator only granted website feature permission.",
    });

    // Removal records who/when and audit reason; work becomes Standard and YouTube eligibility returns.
    const removed = await removeWebsiteOnly("film", film.id, "Creator confirmed standard YouTube permission.");
    expect(removed.error).toBeNull();
    const { data: removedRow } = await admin.from("website_only_exceptions").select("*").eq("id", exceptionId).single();
    expect(removedRow?.removed_at).toBeTruthy();
    expect(removedRow?.removed_by).toBe(adminUser.id);
    const { data: removedAudit } = await admin
      .from("moderation_audit_logs")
      .select("action, previous_status, new_status, reason, actor_id")
      .eq("film_id", film.id)
      .eq("action", "website_only_exception_removed")
      .single();
    expect(removedAudit).toMatchObject({
      action: "website_only_exception_removed",
      previous_status: "website_only",
      new_status: "standard",
      reason: "Creator confirmed standard YouTube permission.",
      actor_id: adminUser.id,
    });
    const { data: flagAfterRemove } = await moderator.client.rpc("work_is_website_only", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
    });
    expect(flagAfterRemove).toBe(false);
    const { data: allowedRestored } = await moderator.client.rpc("work_youtube_upload_allowed", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
    });
    expect(allowedRestored).toBe(true);

    // Re-creating after removal inserts a new active row while keeping removed history.
    const recreated = await setWebsiteOnly("film", film.id, { note: "Re-created exception after review." });
    expect(recreated.error).toBeNull();
    expect(recreated.data).not.toBe(exceptionId);
    const { data: allRows } = await admin
      .from("website_only_exceptions")
      .select("id, removed_at")
      .eq("work_type", "film")
      .eq("film_id", film.id);
    expect(allRows).toHaveLength(2);
    expect(allRows?.filter((item) => item.removed_at === null)).toHaveLength(1);
  });

  it("blocks films from YouTube queue/prepare paths and excludes the work until the exception is removed", async () => {
    const film = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Website-Only Queue Block Film",
    });
    expect((await setWebsiteOnly("film", film.id)).error).toBeNull();

    const { data: allowed } = await moderator.client.rpc("work_youtube_upload_allowed", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
    });
    expect(allowed).toBe(false);

    const autoQueue = await moderator.client.rpc("queue_youtube_upload", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
      p_title: "Blocked automatic upload",
      p_description: "Blocked description",
      p_source_url: "https://video.example/blocked-auto.mp4",
      p_rights_confirmed: true,
    });
    expect(autoQueue.error).not.toBeNull();
    expect(autoQueue.error?.message ?? "").toMatch(/website-only/i);

    const manualQueue = await moderator.client.rpc("queue_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
      p_title: "Blocked manual upload",
      p_description: "Blocked description",
      p_source_url: "https://video.example/blocked-manual.mp4",
      p_rights_confirmed: true,
    });
    expect(manualQueue.error).not.toBeNull();
    expect(manualQueue.error?.message ?? "").toMatch(/website-only/i);

    const prepare = await moderator.client.rpc("prepare_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
      p_title: "Blocked prepared upload",
      p_description: "Blocked description",
      p_source_url: "https://video.example/blocked-prepare.mp4",
    });
    expect(prepare.error).not.toBeNull();
    expect(prepare.error?.message ?? "").toMatch(/website-only/i);

    const { count } = await admin
      .from("youtube_uploads")
      .select("id", { count: "exact", head: true })
      .eq("film_id", film.id);
    expect(count ?? 0).toBe(0);

    // Removing the exception restores the standard workflow.
    expect((await removeWebsiteOnly("film", film.id)).error).toBeNull();
    const { error: prepareAfterRemove } = await moderator.client.rpc("prepare_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
      p_title: "Allowed prepared upload",
      p_description: "Allowed description",
      p_source_url: "https://video.example/allowed-prepare.mp4",
    });
    expect(prepareAfterRemove).toBeNull();
  });

  it("preserves existing manual queued/linked/published uploads while blocking confirm/link/verify/publish and allowing manual unpublish", async () => {
    // Prepared (rights pending) upload: confirmation is blocked after exception.
    const preparedFilm = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Website-Only Prepared Upload Film",
    });
    const { data: preparedId, error: preparedError } = await moderator.client.rpc("prepare_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: preparedFilm.id,
      p_episode_id: null,
      p_title: "Prepared Before Exception",
      p_description: "Prepared before website-only exception.",
      p_source_url: "https://video.example/prepared-before.mp4",
    });
    expect(preparedError).toBeNull();
    expect((await setWebsiteOnly("film", preparedFilm.id)).error).toBeNull();
    const confirmBlocked = await moderator.client.rpc("confirm_manual_youtube_rights", {
      p_upload_id: preparedId as string,
    });
    expect(confirmBlocked.error).not.toBeNull();
    expect(confirmBlocked.error?.message ?? "").toMatch(/website-only/i);
    const { data: preparedRow } = await admin
      .from("youtube_uploads")
      .select("status, rights_approved_by, rights_approved_at")
      .eq("id", preparedId as string)
      .single();
    expect(preparedRow).toMatchObject({ status: "queued", rights_approved_by: null, rights_approved_at: null });

    // Queued manual upload with rights confirmed: linking is blocked after exception.
    const linkFilm = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Website-Only Link Block Film",
    });
    const { data: linkUploadId, error: linkQueueError } = await moderator.client.rpc("queue_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: linkFilm.id,
      p_episode_id: null,
      p_title: "Queued Before Exception",
      p_description: "Queued before website-only exception.",
      p_source_url: "https://video.example/queued-before.mp4",
      p_rights_confirmed: true,
    });
    expect(linkQueueError).toBeNull();
    expect((await setWebsiteOnly("film", linkFilm.id)).error).toBeNull();
    const linkBlocked = await moderator.client.rpc("link_manual_youtube_upload", {
      p_upload_id: linkUploadId as string,
      p_video_id: "woLinkVid01",
      p_video_url: "https://www.youtube.com/watch?v=woLinkVid01",
      p_channel_id: TEST_CHANNEL_ID,
      p_privacy_status: "public",
    });
    expect(linkBlocked.error).not.toBeNull();
    expect(linkBlocked.error?.message ?? "").toMatch(/website-only/i);
    const { data: linkRow } = await admin
      .from("youtube_uploads")
      .select("status, video_id, channel_verified")
      .eq("id", linkUploadId as string)
      .single();
    expect(linkRow).toMatchObject({ status: "queued", video_id: null, channel_verified: false });

    // Linked ready upload: verification and publication are blocked after exception.
    const verifyFilm = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Website-Only Verify Block Film",
    });
    const { data: verifyUploadId, error: verifyQueueError } = await moderator.client.rpc("queue_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: verifyFilm.id,
      p_episode_id: null,
      p_title: "Linked Before Exception",
      p_description: "Linked before website-only exception.",
      p_source_url: "https://video.example/linked-before.mp4",
      p_rights_confirmed: true,
    });
    expect(verifyQueueError).toBeNull();
    expect(
      (
        await moderator.client.rpc("link_manual_youtube_upload", {
          p_upload_id: verifyUploadId as string,
          p_video_id: "woVerifyVid1",
          p_video_url: "https://www.youtube.com/watch?v=woVerifyVid1",
          p_channel_id: TEST_CHANNEL_ID,
          p_privacy_status: "public",
        })
      ).error,
    ).toBeNull();
    expect((await setWebsiteOnly("film", verifyFilm.id)).error).toBeNull();
    const verifyBlocked = await moderator.client.rpc("verify_manual_youtube_upload", {
      p_upload_id: verifyUploadId as string,
      p_channel_id: TEST_CHANNEL_ID,
      p_privacy_status: "public",
    });
    expect(verifyBlocked.error).not.toBeNull();
    expect(verifyBlocked.error?.message ?? "").toMatch(/website-only/i);
    const publishBlocked = await moderator.client.rpc("publish_manual_youtube_upload", {
      p_upload_id: verifyUploadId as string,
    });
    expect(publishBlocked.error).not.toBeNull();
    expect(publishBlocked.error?.message ?? "").toMatch(/website-only/i);
    const { data: verifyRow } = await admin
      .from("youtube_uploads")
      .select("status, video_id, youtube_privacy_status, published_at")
      .eq("id", verifyUploadId as string)
      .single();
    expect(verifyRow).toMatchObject({
      status: "ready_for_publication",
      video_id: "woVerifyVid1",
      youtube_privacy_status: "public",
      published_at: null,
    });
    const { data: verifyEvents } = await admin
      .from("youtube_publication_events")
      .select("event_type")
      .eq("upload_id", verifyUploadId as string);
    expect(verifyEvents?.map((event) => event.event_type)).toEqual(
      expect.arrayContaining(["queued", "manual_linked"]),
    );
    expect(verifyEvents?.some((event) => event.event_type === "published")).toBe(false);

    // Existing published manual embed: not automatically changed/unpublished by the exception; explicit unpublish works.
    const publishedFilm = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Website-Only Existing Published Film",
    });
    const { data: publishedUploadId, error: publishedQueueError } = await moderator.client.rpc(
      "queue_manual_youtube_upload",
      {
        p_work_type: "film",
        p_film_id: publishedFilm.id,
        p_episode_id: null,
        p_title: "Published Before Exception",
        p_description: "Published before website-only exception.",
        p_source_url: "https://video.example/published-before.mp4",
        p_rights_confirmed: true,
      },
    );
    expect(publishedQueueError).toBeNull();
    expect(
      (
        await moderator.client.rpc("link_manual_youtube_upload", {
          p_upload_id: publishedUploadId as string,
          p_video_id: "woPubVid0001",
          p_video_url: "https://www.youtube.com/watch?v=woPubVid0001",
          p_channel_id: TEST_CHANNEL_ID,
          p_privacy_status: "public",
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await moderator.client.rpc("record_youtube_upload_quality", {
          p_upload_id: publishedUploadId as string,
          p_source_resolution: "1920x1080 @ 30fps",
          p_uploaded_resolution: "1920x1080 @ 30fps",
          p_verified_playback_resolution: "1920x1080 @ 30fps",
          p_quality_metadata: { source: "website-only-test" },
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await moderator.client.rpc("publish_manual_youtube_upload", {
          p_upload_id: publishedUploadId as string,
        })
      ).error,
    ).toBeNull();
    expect((await setWebsiteOnly("film", publishedFilm.id)).error).toBeNull();
    const { data: publishedRowAfterException } = await admin
      .from("youtube_uploads")
      .select("status, visibility, video_id")
      .eq("id", publishedUploadId as string)
      .single();
    expect(publishedRowAfterException).toMatchObject({
      status: "published",
      visibility: "public",
      video_id: "woPubVid0001",
    });
    const { data: publicEmbedAfterException } = await anon
      .from("published_youtube_uploads")
      .select("video_id, film_id")
      .eq("video_id", "woPubVid0001")
      .maybeSingle();
    expect(publicEmbedAfterException).toMatchObject({
      video_id: "woPubVid0001",
      film_id: publishedFilm.id,
    });
    const { error: manualUnpublish } = await moderator.client.rpc("mark_youtube_upload_state", {
      p_upload_id: publishedUploadId as string,
      p_expected_status: "published",
      p_new_status: "unpublished",
    });
    expect(manualUnpublish).toBeNull();
    const { data: afterUnpublish } = await admin
      .from("youtube_uploads")
      .select("status, visibility")
      .eq("id", publishedUploadId as string)
      .single();
    expect(afterUnpublish).toMatchObject({ status: "unpublished", visibility: "private" });
  }, 60000);

  it("blocks automatic upload state progression and preserves existing ready upload history", async () => {
    const film = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Website-Only Automatic Block Film",
    });
    const { data: uploadId, error: queueError } = await moderator.client.rpc("queue_youtube_upload", {
      p_work_type: "film",
      p_film_id: film.id,
      p_episode_id: null,
      p_title: "Automatic Upload Before Exception",
      p_description: "Automatic upload created before website-only exception.",
      p_source_url: "https://video.example/automatic-before.mp4",
      p_rights_confirmed: true,
    });
    expect(queueError).toBeNull();
    expect(
      (
        await moderator.client.rpc("mark_youtube_upload_state", {
          p_upload_id: uploadId as string,
          p_expected_status: "queued",
          p_new_status: "uploading",
          p_video_id: null,
          p_video_url: null,
          p_error: null,
          p_channel_id: TEST_CHANNEL_ID,
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await moderator.client.rpc("mark_youtube_upload_state", {
          p_upload_id: uploadId as string,
          p_expected_status: "uploading",
          p_new_status: "private_uploaded",
          p_video_id: "woAutoVid001",
          p_video_url: null,
          p_error: null,
          p_channel_id: null,
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await moderator.client.rpc("mark_youtube_upload_state", {
          p_upload_id: uploadId as string,
          p_expected_status: "private_uploaded",
          p_new_status: "ready_for_publication",
          p_video_id: null,
          p_video_url: null,
          p_error: null,
          p_channel_id: null,
        })
      ).error,
    ).toBeNull();

    expect((await setWebsiteOnly("film", film.id)).error).toBeNull();
    const startPublishing = await moderator.client.rpc("mark_youtube_upload_state", {
      p_upload_id: uploadId as string,
      p_expected_status: "ready_for_publication",
      p_new_status: "publishing",
      p_video_id: null,
      p_video_url: null,
      p_error: null,
      p_channel_id: null,
    });
    expect(startPublishing.error).not.toBeNull();
    expect(startPublishing.error?.message ?? "").toMatch(/website-only/i);
    const markPublished = await moderator.client.rpc("mark_youtube_upload_state", {
      p_upload_id: uploadId as string,
      p_expected_status: "ready_for_publication",
      p_new_status: "published",
      p_video_id: null,
      p_video_url: null,
      p_error: null,
      p_channel_id: null,
    });
    expect(markPublished.error).not.toBeNull();

    const { data: row } = await admin
      .from("youtube_uploads")
      .select("status, video_id, upload_method")
      .eq("id", uploadId as string)
      .single();
    expect(row).toMatchObject({
      status: "ready_for_publication",
      video_id: "woAutoVid001",
      upload_method: "automatic",
    });
    const { data: events } = await admin
      .from("youtube_publication_events")
      .select("event_type")
      .eq("upload_id", uploadId as string);
    expect(events?.map((event) => event.event_type)).toEqual(
      expect.arrayContaining(["queued", "upload_started", "uploaded_private", "ready_for_publication"]),
    );

    // A queued upload cannot start uploading after the exception either.
    const queuedFilm = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Website-Only Queued Automatic Film",
    });
    const { data: queuedUploadId, error: queuedError } = await moderator.client.rpc("queue_youtube_upload", {
      p_work_type: "film",
      p_film_id: queuedFilm.id,
      p_episode_id: null,
      p_title: "Queued Automatic Upload",
      p_description: "Queued before exception.",
      p_source_url: "https://video.example/queued-auto.mp4",
      p_rights_confirmed: true,
    });
    expect(queuedError).toBeNull();
    expect((await setWebsiteOnly("film", queuedFilm.id)).error).toBeNull();
    const blockedStart = await moderator.client.rpc("mark_youtube_upload_state", {
      p_upload_id: queuedUploadId as string,
      p_expected_status: "queued",
      p_new_status: "uploading",
      p_video_id: null,
      p_video_url: null,
      p_error: null,
      p_channel_id: TEST_CHANNEL_ID,
    });
    expect(blockedStart.error).not.toBeNull();
    expect(blockedStart.error?.message ?? "").toMatch(/website-only/i);
  }, 60000);

  it("inherits series website-only restriction to episodes and blocks episode YouTube paths without bypass", async () => {
    const publishedSeries = await createPublishedSeriesForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Website-Only Inherited Series",
    });
    // Episode starts authorized and YouTube-allowed before the series exception.
    const { data: allowedBefore } = await moderator.client.rpc("work_youtube_upload_allowed", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: publishedSeries.episodeId,
    });
    expect(allowedBefore).toBe(true);

    // Prepare an episode upload before the exception to verify existing history is preserved.
    const { data: preparedUploadId, error: preparedError } = await moderator.client.rpc("prepare_manual_youtube_upload", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: publishedSeries.episodeId,
      p_title: "Prepared Episode Before Exception",
      p_description: "Prepared episode before series website-only exception.",
      p_source_url: "https://video.example/episode-before.mp4",
    });
    expect(preparedError).toBeNull();

    expect((await setWebsiteOnly("series", publishedSeries.id)).error).toBeNull();
    const { data: seriesFlag } = await moderator.client.rpc("series_is_website_only", {
      p_series_id: publishedSeries.id,
    });
    expect(seriesFlag).toBe(true);
    const { data: episodeFlag } = await moderator.client.rpc("work_is_website_only", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: publishedSeries.episodeId,
    });
    expect(episodeFlag).toBe(true);
    const { data: allowedAfter } = await moderator.client.rpc("work_youtube_upload_allowed", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: publishedSeries.episodeId,
    });
    expect(allowedAfter).toBe(false);

    for (const rpcName of ["queue_youtube_upload", "queue_manual_youtube_upload"] as const) {
      const result = await moderator.client.rpc(rpcName, {
        p_work_type: "episode",
        p_film_id: null,
        p_episode_id: publishedSeries.episodeId,
        p_title: "Blocked episode upload",
        p_description: "Blocked episode upload description",
        p_source_url: "https://video.example/blocked-episode.mp4",
        p_rights_confirmed: true,
      });
      expect(result.error).not.toBeNull();
      expect(result.error?.message ?? "").toMatch(/website-only/i);
    }
    const prepareBlocked = await moderator.client.rpc("prepare_manual_youtube_upload", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: publishedSeries.episodeId,
      p_title: "Blocked episode prepare",
      p_description: "Blocked episode prepare description",
      p_source_url: "https://video.example/blocked-episode.mp4",
    });
    expect(prepareBlocked.error).not.toBeNull();
    expect(prepareBlocked.error?.message ?? "").toMatch(/website-only/i);

    // The episode inherits the series restriction: confirm rights on its existing prepared record is blocked.
    const confirmBlocked = await moderator.client.rpc("confirm_manual_youtube_rights", {
      p_upload_id: preparedUploadId as string,
    });
    expect(confirmBlocked.error).not.toBeNull();
    expect(confirmBlocked.error?.message ?? "").toMatch(/website-only/i);
    const { data: preparedRow } = await admin
      .from("youtube_uploads")
      .select("status, rights_approved_by, episode_id")
      .eq("id", preparedUploadId as string)
      .single();
    expect(preparedRow).toMatchObject({
      status: "queued",
      rights_approved_by: null,
      episode_id: publishedSeries.episodeId,
    });

    // An episode-level exception cannot be created to bypass the inherited series restriction.
    const episodeTarget = await setWebsiteOnly("series", publishedSeries.episodeId);
    expect(episodeTarget.error).not.toBeNull();
    // Cleaning up series exception restores episode YouTube eligibility.
    expect((await removeWebsiteOnly("series", publishedSeries.id)).error).toBeNull();
    const { data: allowedRestored } = await moderator.client.rpc("work_youtube_upload_allowed", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: publishedSeries.episodeId,
    });
    expect(allowedRestored).toBe(true);
  }, 60000);

  it("validates viewing URL rules identically to parseViewingVideo and preserves standard publication", async () => {
    const sampleUrls = [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ?start=5",
      "https://www.youtube.com/live/dQw4w9WgXcQ?feature=share",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=10",
      "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
      "https://www.youtube.com/watch?foo=1&v=dQw4w9WgXcQ",
      "https://youtube.com/watch?v=dQw4w9WgXcQ&list=abc",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQextra",
      "https://www.youtube.com/watch?v=short",
      "https://youtu.be/dQw4w9WgXc",
      "https://www.youtube.com/channel/UCabcdefghijk",
      "https://vimeo.com/123456789",
      "https://www.vimeo.com/channels/staffpicks/123456789",
      "https://player.vimeo.com/video/123456789",
      "https://vimeo.com/123456789/abc",
      "https://vimeo.com/12345",
      "https://video.example/film.mp4?token=abc",
      "https://video.example/film.MP4",
      "https://video.example/film.m3u8",
      "https://example.com/watch",
      "http://video.example/film.mp4",
      "https://localhost/film.mp4",
      "https://192.168.1.5/film.mp4",
      "https://10.0.0.5/film.mp4",
      "https://172.16.0.5/film.mp4",
      "https://user:pass@video.example/film.mp4",
    ];
    for (const url of sampleUrls) {
      const { data, error } = await moderator.client.rpc("viewing_video_url_allowed", { p_url: url });
      expectNoError(error, `viewing_video_url_allowed ${url}`);
      expect(Boolean(data), `parity mismatch for ${url}`).toBe(Boolean(parseViewingVideo(url)));
    }

    // Standard publishing behavior is unchanged: a non-embeddable https link still publishes on Standard works.
    const standardFilmId = await createApprovedUnpublishedFilm(
      "Standard Non-Embeddable Link Film",
      "https://example.com/watch-standard",
    );
    const standardPublish = await moderator.client.rpc("set_film_publication", {
      p_film_id: standardFilmId,
      p_publish: true,
      p_poster_public_path: `${standardFilmId}/poster.png`,
      p_media_public: {},
    });
    expect(standardPublish.error).toBeNull();
    const { data: standardPublic } = await anon.from("published_films").select("id").eq("id", standardFilmId);
    expect(standardPublic).toHaveLength(1);
  });

  it("requires documented permission and a valid existing external source for website-only film and series/episode publishing", async () => {
    // Website-only film: invalid external page is blocked; valid embed source publishes.
    const filmId = await createApprovedUnpublishedFilm(
      "Website-Only Publication Film",
      "https://example.com/not-an-embed-page",
    );
    expect((await setWebsiteOnly("film", filmId)).error).toBeNull();
    const blockedFilmPublish = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: true,
      p_poster_public_path: `${filmId}/poster.png`,
      p_media_public: {},
    });
    expect(blockedFilmPublish.error).not.toBeNull();
    expect(blockedFilmPublish.error?.message ?? "").toMatch(/website-only publishing requires a valid https external video/i);
    const { data: stillUnpublished } = await admin
      .from("films")
      .select("publication_status")
      .eq("id", filmId)
      .single();
    expect(stillUnpublished?.publication_status).toBe("unpublished");

    expectNoError(
      (
        await admin
          .from("films")
          .update({ viewing_url: "https://www.youtube.com/watch?v=woFilmEmb01" })
          .eq("id", filmId)
      ).error,
      "update film viewing source",
    );
    const filmPublish = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: true,
      p_poster_public_path: `${filmId}/poster.png`,
      p_media_public: {},
    });
    expect(filmPublish.error).toBeNull();
    const { data: filmPublic } = await anon.from("published_films").select("id").eq("id", filmId);
    expect(filmPublic).toHaveLength(1);

    // Website-only series: each approved episode needs a valid external source; moderation checks still apply.
    const series = await createApprovedSeriesWithTwoEpisodes(
      "Website-Only Publication Series",
      "https://example.com/not-an-episode-embed",
      "https://example.com/episode-two-not-embed",
    );
    expect((await setWebsiteOnly("series", series.seriesId)).error).toBeNull();

    const blockedSeriesPublish = await moderator.client.rpc("set_series_publication", {
      p_series_id: series.seriesId,
      p_publish: true,
      p_poster_public_path: `${series.seriesId}/poster.png`,
      p_backdrop_public_path: null,
      p_episode_thumbs: { [series.episode1Id]: `${series.episode1Id}/thumb.png` },
    });
    expect(blockedSeriesPublish.error).not.toBeNull();
    expect(blockedSeriesPublish.error?.message ?? "").toMatch(/website-only publishing requires a valid https external video/i);

    expectNoError(
      (
        await admin
          .from("series_episodes")
          .update({ viewing_url: "https://vimeo.com/123456789" })
          .eq("id", series.episode1Id)
      ).error,
      "update episode 1 viewing source",
    );
    const seriesPublish = await moderator.client.rpc("set_series_publication", {
      p_series_id: series.seriesId,
      p_publish: true,
      p_poster_public_path: `${series.seriesId}/poster.png`,
      p_backdrop_public_path: null,
      p_episode_thumbs: { [series.episode1Id]: `${series.episode1Id}/thumb.png` },
    });
    expect(seriesPublish.error).toBeNull();
    const { data: publicSeries } = await anon.from("published_series").select("id").eq("id", series.seriesId);
    expect(publicSeries).toHaveLength(1);
    const { data: publicEpisodes } = await anon
      .from("published_episodes")
      .select("id")
      .eq("series_id", series.seriesId);
    expect(publicEpisodes?.map((episode) => episode.id)).toEqual([series.episode1Id]);

    // Unapproved episode cannot be published even under a website-only series (moderation check preserved).
    const unapprovedPublish = await moderator.client.rpc("set_episode_publication", {
      p_episode_id: series.episode2Id,
      p_publish: true,
      p_thumbnail_public_path: `${series.episode2Id}/thumb.png`,
    });
    expect(unapprovedPublish.error).not.toBeNull();
    expect(unapprovedPublish.error?.message ?? "").toMatch(/only approved episodes/i);

    // Authorize, submit and approve episode 2; website-only source validation still applies per episode.
    expectNoError(
      (
        await filmmaker.client.rpc("record_distribution_authorization", {
          p_work_type: "episode",
          p_film_id: null,
          p_episode_id: series.episode2Id,
          p_checkbox_1: true,
          p_checkbox_2: true,
          p_rights_declarations: RIGHTS,
          p_ip_address: null,
          p_user_agent: "website-only-db-test",
        })
      ).error,
      "episode 2 authorization",
    );
    expectNoError(
      (
        await filmmaker.client.rpc("submit_episode_for_review", {
          p_episode_id: series.episode2Id,
          p_guidelines_confirmed: true,
        })
      ).error,
      "episode 2 submit",
    );
    expectNoError(
      (
        await moderator.client.rpc("moderate_episode", {
          p_episode_id: series.episode2Id,
          p_decision: "approved",
          p_private_notes: "Approved episode 2 for website-only publication test.",
          p_filmmaker_feedback: "Approved.",
          p_reason: null,
          p_violation_category: null,
        })
      ).error,
      "episode 2 moderate",
    );
    const blockedEpisodePublish = await moderator.client.rpc("set_episode_publication", {
      p_episode_id: series.episode2Id,
      p_publish: true,
      p_thumbnail_public_path: `${series.episode2Id}/thumb.png`,
    });
    expect(blockedEpisodePublish.error).not.toBeNull();
    expect(blockedEpisodePublish.error?.message ?? "").toMatch(/website-only publishing requires a valid https external video/i);

    expectNoError(
      (
        await admin
          .from("series_episodes")
          .update({ viewing_url: "https://www.youtube.com/watch?v=woEpTwoEmbd" })
          .eq("id", series.episode2Id)
      ).error,
      "update episode 2 viewing source",
    );
    const episodePublish = await moderator.client.rpc("set_episode_publication", {
      p_episode_id: series.episode2Id,
      p_publish: true,
      p_thumbnail_public_path: `${series.episode2Id}/thumb.png`,
    });
    expect(episodePublish.error).toBeNull();
    const { data: episode2Public } = await anon.from("published_episodes").select("id").eq("id", series.episode2Id);
    expect(episode2Public).toHaveLength(1);
  }, 60000);
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupTestUsers,
  createAdminClient,
  createAnonClient,
  createTestUser,
  type TestUser,
} from "../helpers/supabase";
import { createPublishedFilmForTest } from "../helpers/published-works";

const OWNER_PROFILE_ID = "86d7c35e-1272-4749-8a33-1daf345569a7";
const TEST_CHANNEL_ID = "UCyoutubePrepareTest";

describe("Manual YouTube preparation without false rights approval", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let filmmaker: TestUser;
  let moderator: TestUser;
  let member: TestUser;
  let channelSettingBefore: unknown = null;
  let ownerEmailBefore: boolean | null = null;
  const createdUserIds: string[] = [];
  let filmId = "";
  let authorizationId = "";
  let uploadId = "";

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

    filmmaker = await createTestUser(admin, "ytprep_filmmaker", "filmmaker");
    moderator = await createTestUser(admin, "ytprep_moderator", "moderator");
    member = await createTestUser(admin, "ytprep_member", "member");
    createdUserIds.push(filmmaker.id, moderator.id, member.id);

    const { data: genre, error: genreError } = await admin.from("genres").select("id").eq("slug", "drama").single();
    if (genreError || !genre) throw new Error(`genre lookup failed: ${genreError?.message}`);
    const film = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: genre.id as string,
      title: "YouTube Prepare Test Film",
      viewingUrl: "https://video.example/youtube-prepare-test.mp4",
    });
    filmId = film.id;
    const { data: authRow } = await admin
      .from("distribution_authorizations")
      .select("id")
      .eq("film_id", filmId)
      .eq("status", "active")
      .single();
    if (!authRow?.id) throw new Error("active authorization missing for prepare test film");
    authorizationId = authRow.id as string;

    const { error: settingError } = await admin.from("site_settings").upsert(
      {
        key: "youtube_channel",
        value: {
          channel_id: TEST_CHANNEL_ID,
          channel_title: "Indie Society Prepare Test",
          channel_handle: "@indiesocietyonline",
          channel_url: "https://www.youtube.com/@indiesocietyonline",
          status: "active",
        },
      },
      { onConflict: "key" },
    );
    if (settingError) throw new Error(`channel setting setup failed: ${settingError.message}`);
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

  it("prepares an upload without rights approval, blocks linking until confirmed, and supports ownership/publish checks", async () => {
    const description = "Prepared YouTube Studio description with creator attribution and credits.";

    // RLS/RPC server authorization: non-staff and anonymous clients cannot prepare.
    const { error: anonPrepare } = await anon.rpc("prepare_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_title: "YouTube Prepare Test Film",
      p_description: description,
      p_source_url: "https://video.example/youtube-prepare-test.mp4",
    });
    expect(anonPrepare).not.toBeNull();
    const { error: memberPrepare } = await member.client.rpc("prepare_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_title: "YouTube Prepare Test Film",
      p_description: description,
      p_source_url: "https://video.example/youtube-prepare-test.mp4",
    });
    expect(memberPrepare).not.toBeNull();
    expect(memberPrepare?.message ?? "").toMatch(/staff access/i);

    const { data: preparedId, error: prepareError } = await moderator.client.rpc("prepare_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_title: "YouTube Prepare Test Film",
      p_description: description,
      p_source_url: "https://video.example/youtube-prepare-test.mp4",
    });
    expect(prepareError).toBeNull();
    uploadId = String(preparedId);

    const { data: preparedRow, error: rowError } = await admin
      .from("youtube_uploads")
      .select(
        "id, upload_method, status, visibility, title, description, description_generated_at, source_url, authorization_id, rights_approved_by, rights_approved_at, queued_by, channel_verified, video_id, published_at",
      )
      .eq("id", uploadId)
      .single();
    expect(rowError).toBeNull();
    expect(preparedRow).toMatchObject({
      id: uploadId,
      upload_method: "manual",
      status: "queued",
      visibility: "private",
      title: "YouTube Prepare Test Film",
      description,
      source_url: "https://video.example/youtube-prepare-test.mp4",
      authorization_id: authorizationId,
      rights_approved_by: null,
      rights_approved_at: null,
      queued_by: moderator.id,
      channel_verified: false,
      video_id: null,
      published_at: null,
    });
    expect(preparedRow?.description_generated_at).toBeTruthy();

    // Prepared event/audit explicitly record that rights confirmation is still pending.
    const { data: preparedEvents } = await admin
      .from("youtube_publication_events")
      .select("event_type, metadata")
      .eq("upload_id", uploadId);
    const preparedEvent = (preparedEvents ?? []).find((event) => event.event_type === "prepared");
    expect(preparedEvent).toBeTruthy();
    expect(preparedEvent?.metadata).toMatchObject({ rights_confirmed: false, upload_method: "manual" });
    const { data: preparedAudit } = await admin
      .from("moderation_audit_logs")
      .select("action, metadata")
      .eq("film_id", filmId)
      .eq("action", "youtube_prepared");
    expect(preparedAudit).toHaveLength(1);

    // Not exposed as a published official embed yet.
    const { data: notPublic } = await anon.from("published_youtube_uploads").select("id").eq("film_id", filmId);
    expect(notPublic ?? []).toHaveLength(0);

    // Duplicate preparation for the same work is refused.
    const { error: duplicatePrepare } = await moderator.client.rpc("prepare_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_title: "YouTube Prepare Test Film",
      p_description: description,
      p_source_url: "https://video.example/youtube-prepare-test.mp4",
    });
    expect(duplicatePrepare).not.toBeNull();

    // Prepared record cannot be linked before staff rights confirmation.
    const { error: linkBeforeRights } = await moderator.client.rpc("link_manual_youtube_upload", {
      p_upload_id: uploadId,
      p_video_id: "ytPrepare001",
      p_video_url: "https://www.youtube.com/watch?v=ytPrepare001",
      p_channel_id: TEST_CHANNEL_ID,
      p_privacy_status: "public",
    });
    expect(linkBeforeRights).not.toBeNull();
    expect(linkBeforeRights?.message ?? "").toMatch(/rights approval/i);

    // Non-staff/anonymous cannot confirm rights.
    const { error: memberConfirm } = await member.client.rpc("confirm_manual_youtube_rights", { p_upload_id: uploadId });
    expect(memberConfirm).not.toBeNull();
    const { error: anonConfirm } = await anon.rpc("confirm_manual_youtube_rights", { p_upload_id: uploadId });
    expect(anonConfirm).not.toBeNull();

    // An open removal/dispute request blocks rights confirmation until resolved.
    const { data: removalId, error: removalError } = await filmmaker.client.rpc("create_distribution_removal_request", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_scope: "youtube_only",
      p_reason: "withdrawal",
      p_details: "Temporary dispute for prepared rights-review test.",
    });
    expect(removalError).toBeNull();
    const { error: confirmWhileDisputed } = await moderator.client.rpc("confirm_manual_youtube_rights", {
      p_upload_id: uploadId,
    });
    expect(confirmWhileDisputed).not.toBeNull();
    const { error: denyRemoval } = await moderator.client.rpc("admin_resolve_distribution_removal_request", {
      p_request_id: removalId,
      p_status: "denied",
      p_notes: "Rights review test dispute denied.",
    });
    expect(denyRemoval).toBeNull();

    // Explicit rights confirmation succeeds and records actor/timestamp.
    const { error: confirmError } = await moderator.client.rpc("confirm_manual_youtube_rights", { p_upload_id: uploadId });
    expect(confirmError).toBeNull();
    const { data: confirmedRow } = await admin
      .from("youtube_uploads")
      .select("rights_approved_by, rights_approved_at, status")
      .eq("id", uploadId)
      .single();
    expect(confirmedRow).toMatchObject({ rights_approved_by: moderator.id, status: "queued" });
    expect(confirmedRow?.rights_approved_at).toBeTruthy();
    const { error: confirmAgain } = await moderator.client.rpc("confirm_manual_youtube_rights", { p_upload_id: uploadId });
    expect(confirmAgain).not.toBeNull();
    const { data: rightsEvents } = await admin
      .from("youtube_publication_events")
      .select("event_type")
      .eq("upload_id", uploadId);
    expect(rightsEvents?.map((event) => event.event_type)).toEqual(expect.arrayContaining(["prepared", "rights_confirmed"]));
    const { data: rightsAudit } = await admin
      .from("moderation_audit_logs")
      .select("action")
      .eq("film_id", filmId)
      .eq("action", "youtube_rights_confirmed");
    expect(rightsAudit).toHaveLength(1);

    // Manual URL recording/ownership checks reject invalid URLs and wrong channels.
    const { error: badVideo } = await moderator.client.rpc("link_manual_youtube_upload", {
      p_upload_id: uploadId,
      p_video_id: "bad id!",
      p_video_url: "https://www.youtube.com/watch?v=bad id!",
      p_channel_id: TEST_CHANNEL_ID,
      p_privacy_status: "public",
    });
    expect(badVideo).not.toBeNull();
    const { error: wrongChannel } = await moderator.client.rpc("link_manual_youtube_upload", {
      p_upload_id: uploadId,
      p_video_id: "ytPrepare001",
      p_video_url: "https://www.youtube.com/watch?v=ytPrepare001",
      p_channel_id: "UCsomeotherchannel",
      p_privacy_status: "public",
    });
    expect(wrongChannel).not.toBeNull();
    expect(wrongChannel?.message ?? "").toMatch(/official/i);

    // Failed attempts leave the prepared record recoverable in the same status.
    const { data: afterFailedLink } = await admin
      .from("youtube_uploads")
      .select("status, video_id, channel_verified")
      .eq("id", uploadId)
      .single();
    expect(afterFailedLink).toMatchObject({ status: "queued", video_id: null, channel_verified: false });

    // Correct official channel link works for private upload; public publish gate enforced.
    const { error: linkError } = await moderator.client.rpc("link_manual_youtube_upload", {
      p_upload_id: uploadId,
      p_video_id: "ytPrepare001",
      p_video_url: "https://www.youtube.com/watch?v=ytPrepare001",
      p_channel_id: TEST_CHANNEL_ID,
      p_privacy_status: "private",
    });
    expect(linkError).toBeNull();
    const { data: linkedRow } = await admin
      .from("youtube_uploads")
      .select("status, video_id, channel_id, channel_verified, youtube_privacy_status, visibility")
      .eq("id", uploadId)
      .single();
    expect(linkedRow).toMatchObject({
      status: "ready_for_publication",
      video_id: "ytPrepare001",
      channel_id: TEST_CHANNEL_ID,
      channel_verified: true,
      youtube_privacy_status: "private",
      visibility: "private",
    });
    const { error: publishPrivate } = await moderator.client.rpc("publish_manual_youtube_upload", { p_upload_id: uploadId });
    expect(publishPrivate).not.toBeNull();
    expect(publishPrivate?.message ?? "").toMatch(/Public/i);

    const { error: verifyPublic } = await moderator.client.rpc("verify_manual_youtube_upload", {
      p_upload_id: uploadId,
      p_channel_id: TEST_CHANNEL_ID,
      p_privacy_status: "public",
    });
    expect(verifyPublic).toBeNull();

    // Publication is blocked until staff record source/uploaded/YouTube playback quality.
    const { error: publishWithoutQuality } = await moderator.client.rpc("publish_manual_youtube_upload", { p_upload_id: uploadId });
    expect(publishWithoutQuality).not.toBeNull();
    expect(publishWithoutQuality?.message ?? "").toMatch(/quality/i);
    const { error: memberQuality } = await member.client.rpc("record_youtube_upload_quality", {
      p_upload_id: uploadId,
      p_source_resolution: "1920x1080 @ 30fps",
      p_uploaded_resolution: "1920x1080 @ 30fps",
      p_verified_playback_resolution: "1920x1080 @ 30fps",
      p_quality_metadata: {},
    });
    expect(memberQuality).not.toBeNull();
    const { error: anonQuality } = await anon.rpc("record_youtube_upload_quality", {
      p_upload_id: uploadId,
      p_source_resolution: "1920x1080 @ 30fps",
      p_uploaded_resolution: "1920x1080 @ 30fps",
      p_verified_playback_resolution: "1920x1080 @ 30fps",
      p_quality_metadata: {},
    });
    expect(anonQuality).not.toBeNull();
    const { error: badQuality } = await moderator.client.rpc("record_youtube_upload_quality", {
      p_upload_id: uploadId,
      p_source_resolution: "",
      p_uploaded_resolution: "1920x1080 @ 30fps",
      p_verified_playback_resolution: "1920x1080 @ 30fps",
      p_quality_metadata: {},
    });
    expect(badQuality).not.toBeNull();
    const { error: qualityError } = await moderator.client.rpc("record_youtube_upload_quality", {
      p_upload_id: uploadId,
      p_source_resolution: "1920x1080 @ 30fps",
      p_uploaded_resolution: "1920x1080 @ 30fps",
      p_verified_playback_resolution: "1920x1080 @ 30fps",
      p_quality_metadata: { source: "test" },
    });
    expect(qualityError).toBeNull();
    const { data: qualityRow } = await admin
      .from("youtube_uploads")
      .select("source_resolution, uploaded_resolution, verified_playback_resolution, quality_metadata, quality_recorded_by, quality_recorded_at")
      .eq("id", uploadId)
      .single();
    expect(qualityRow).toMatchObject({
      source_resolution: "1920x1080 @ 30fps",
      uploaded_resolution: "1920x1080 @ 30fps",
      verified_playback_resolution: "1920x1080 @ 30fps",
      quality_metadata: { source: "test" },
      quality_recorded_by: moderator.id,
    });
    expect(qualityRow?.quality_recorded_at).toBeTruthy();
    const { data: qualityAudit } = await admin
      .from("moderation_audit_logs")
      .select("action")
      .eq("film_id", filmId)
      .eq("action", "youtube_quality_recorded");
    expect(qualityAudit).toHaveLength(1);

    const { error: publishPublic } = await moderator.client.rpc("publish_manual_youtube_upload", { p_upload_id: uploadId });
    expect(publishPublic).toBeNull();

    // Public view used by the film page now resolves the official video.
    const { data: published } = await anon
      .from("published_youtube_uploads")
      .select("video_id, film_id, work_type, title")
      .eq("film_id", filmId)
      .maybeSingle();
    expect(published).toMatchObject({
      video_id: "ytPrepare001",
      film_id: filmId,
      work_type: "film",
      title: "YouTube Prepare Test Film",
    });

    // Staff can read the manual upload record; regular members cannot.
    const { data: staffView } = await moderator.client.from("youtube_uploads").select("id").eq("id", uploadId);
    expect(staffView).toHaveLength(1);
    const { data: memberView } = await member.client.from("youtube_uploads").select("id").eq("id", uploadId);
    expect(memberView ?? []).toHaveLength(0);
  });
});

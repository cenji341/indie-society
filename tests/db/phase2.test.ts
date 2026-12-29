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
import {
  YOUTUBE_AGREEMENT_SHA256,
  YOUTUBE_AGREEMENT_TEXT,
  YOUTUBE_AGREEMENT_VERSION,
} from "../../lib/policy/youtube-distribution";

const RIGHTS = {
  music: true,
  footage: true,
  artwork: true,
  performances: true,
  other_third_party: true,
  notes: "Phase 2 database test authorization evidence.",
};

const OWNER_PROFILE_ID = "86d7c35e-1272-4749-8a33-1daf345569a7";

describe("Phase 2.0 series, mandatory authorization and YouTube workflow", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let filmmaker: TestUser;
  let filmmakerB: TestUser;
  let member: TestUser;
  let moderator: TestUser;
  let adminUser: TestUser;
  let dramaId: string;
  const createdUserIds: string[] = [];
  let ownerEmailBefore: boolean | null = null;

  let filmId = "";
  let firstFilmAuthId = "";
  let filmAuthId = "";

  let seriesId = "";
  let seasonId = "";
  let episode1Id = "";
  let episode2Id = "";
  let episode1AuthId = "";
  let youtubeChannelSettingBefore: Record<string, unknown> | null = null;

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
    filmmaker = await createTestUser(admin, "phase2film", "filmmaker");
    filmmakerB = await createTestUser(admin, "phase2film2", "filmmaker");
    member = await createTestUser(admin, "phase2member", "member");
    moderator = await createTestUser(admin, "phase2mod", "moderator");
    adminUser = await createTestUser(admin, "phase2admin", "admin");
    createdUserIds.push(filmmaker.id, filmmakerB.id, member.id, moderator.id, adminUser.id);

    const { data: genres, error } = await admin.from("genres").select("id, slug").eq("slug", "drama").single();
    if (error || !genres) throw new Error(`genre lookup failed: ${error?.message}`);
    dramaId = genres.id as string;
    const { data: channelSetting } = await admin.from("site_settings").select("value").eq("key", "youtube_channel").maybeSingle();
    youtubeChannelSettingBefore = (channelSetting?.value as Record<string, unknown> | undefined) ?? null;
  });

  afterAll(async () => {
    if (admin && youtubeChannelSettingBefore !== null) {
      await admin.from("site_settings").upsert({ key: "youtube_channel", value: youtubeChannelSettingBefore }, { onConflict: "key" });
    } else if (admin) {
      await admin.from("site_settings").delete().eq("key", "youtube_channel");
    }
    if (admin) await cleanupTestUsers(admin, createdUserIds);
    if (admin && ownerEmailBefore !== null) {
      await admin.from("profiles").update({ email_notifications_enabled: ownerEmailBefore }).eq("id", OWNER_PROFILE_ID);
    }
  });

  it("agreement seed matches the canonical application text, version and SHA-256", async () => {
    const { data: row, error } = await admin
      .from("distribution_agreement_versions")
      .select("version, title, body_text, sha256, requires_legal_review, is_current")
      .eq("is_current", true)
      .single();
    expect(error).toBeNull();
    expect(row?.version).toBe(YOUTUBE_AGREEMENT_VERSION);
    expect(row?.body_text).toBe(YOUTUBE_AGREEMENT_TEXT);
    expect(row?.sha256).toBe(YOUTUBE_AGREEMENT_SHA256);
    expect(row?.requires_legal_review).toBe(true);

    // Public read is allowed; only the current version is current.
    const { data: publicRows, error: publicError } = await anon
      .from("distribution_agreement_versions")
      .select("version")
      .eq("is_current", true);
    expect(publicError).toBeNull();
    expect(publicRows).toHaveLength(1);
    const { data: currentVersion } = await anon.rpc("current_distribution_agreement_version");
    expect(currentVersion).toBe(YOUTUBE_AGREEMENT_VERSION);

    // Existing pre-Phase-2 published films (e.g. the 8 curated films) are grandfathered.
    const { data: legacy } = await admin
      .from("films")
      .select("id")
      .eq("publication_status", "published")
      .eq("youtube_authorization_required", false)
      .limit(1);
    expect((legacy ?? []).length).toBeGreaterThan(0);
  });

  it("new creator films require mandatory YouTube authorization before submission", async () => {
    const { data: film, error } = await filmmaker.client
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title: "Phase 2 Authorized Film",
        synopsis: "A complete synopsis for the Phase 2 mandatory authorization test film.",
        release_year: 2025,
        runtime_minutes: 9,
        country: "Testland",
        language: "English",
        primary_genre_id: dramaId,
        poster_path: `${filmmaker.id}/phase2/film-poster.png`,
        is_original_work: true,
        has_artwork_permission: true,
        ai_visual_use: "none",
        viewing_url: "https://video.example/phase2-film.mp4",
      })
      .select("id, youtube_authorization_required, moderation_status")
      .single();
    expect(error).toBeNull();
    expect(film).toMatchObject({ youtube_authorization_required: true, moderation_status: "draft" });
    filmId = film!.id as string;

    await filmmaker.client.from("film_genres").insert({ film_id: filmId, genre_id: dramaId });
    await filmmaker.client
      .from("credits")
      .insert({ film_id: filmId, person_name: "Phase Two Director", credit_type: "director", display_order: 0 });

    const { error: blocked } = await filmmaker.client.rpc("submit_film_for_review", {
      p_film_id: filmId,
      p_guidelines_confirmed: true,
    });
    expect(blocked).not.toBeNull();
    expect(blocked?.message ?? "").toMatch(/YouTube distribution agreement/i);
    const { data: stillDraft } = await admin.from("films").select("moderation_status").eq("id", filmId).single();
    expect(stillDraft?.moderation_status).toBe("draft");
  });

  it("records immutable acceptance evidence and rejects incomplete or spoofed acceptance", async () => {
    // Missing either checkbox or any rights declaration is rejected server-side.
    const { error: noCheckbox } = await filmmaker.client.rpc("record_distribution_authorization", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_checkbox_1: false,
      p_checkbox_2: true,
      p_rights_declarations: RIGHTS,
      p_ip_address: "203.0.113.10",
      p_user_agent: "phase2-db-test",
    });
    expect(noCheckbox).not.toBeNull();

    const { error: partialRights } = await filmmaker.client.rpc("record_distribution_authorization", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_checkbox_1: true,
      p_checkbox_2: true,
      p_rights_declarations: { ...RIGHTS, music: false },
      p_ip_address: "203.0.113.10",
      p_user_agent: "phase2-db-test",
    });
    expect(partialRights).not.toBeNull();

    // Another filmmaker cannot accept for someone else's film.
    const { error: notOwner } = await filmmakerB.client.rpc("record_distribution_authorization", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_checkbox_1: true,
      p_checkbox_2: true,
      p_rights_declarations: RIGHTS,
      p_ip_address: "203.0.113.99",
      p_user_agent: "other-user",
    });
    expect(notOwner).not.toBeNull();

    const { data: authId, error: acceptError } = await filmmaker.client.rpc("record_distribution_authorization", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_checkbox_1: true,
      p_checkbox_2: true,
      p_rights_declarations: RIGHTS,
      p_ip_address: "203.0.113.10",
      p_user_agent: "phase2-db-test",
    });
    expect(acceptError).toBeNull();
    firstFilmAuthId = String(authId);

    const { data: evidence } = await admin
      .from("distribution_authorizations")
      .select("*")
      .eq("id", firstFilmAuthId)
      .single();
    expect(evidence).toMatchObject({
      user_id: filmmaker.id,
      accepted_email: filmmaker.email.toLowerCase(),
      work_type: "film",
      film_id: filmId,
      work_title: "Phase 2 Authorized Film",
      agreement_version: YOUTUBE_AGREEMENT_VERSION,
      agreement_sha256: YOUTUBE_AGREEMENT_SHA256,
      agreement_text: YOUTUBE_AGREEMENT_TEXT,
      checkbox_1_accepted: true,
      checkbox_2_accepted: true,
      ip_address: "203.0.113.10",
      user_agent: "phase2-db-test",
      status: "active",
    });
    expect(evidence?.accepted_at).toBeTruthy();
    expect(evidence?.rights_declarations).toMatchObject(RIGHTS);

    const { data: events } = await admin
      .from("distribution_authorization_events")
      .select("event_type, actor_id, actor_role, metadata")
      .eq("authorization_id", firstFilmAuthId);
    expect(events?.some((event) => event.event_type === "accepted" && event.actor_id === filmmaker.id)).toBe(true);

    // Evidence visibility: owner and staff can read; other users cannot; anon has no access.
    const { data: ownAuth } = await filmmaker.client.from("distribution_authorizations").select("id").eq("id", firstFilmAuthId);
    expect(ownAuth).toHaveLength(1);
    const { data: otherAuth } = await filmmakerB.client.from("distribution_authorizations").select("id").eq("id", firstFilmAuthId);
    expect(otherAuth ?? []).toHaveLength(0);
    const { data: memberAuth } = await member.client.from("distribution_authorizations").select("id").eq("id", firstFilmAuthId);
    expect(memberAuth ?? []).toHaveLength(0);
    const { data: staffAuth } = await moderator.client.from("distribution_authorizations").select("id").eq("id", firstFilmAuthId);
    expect(staffAuth).toHaveLength(1);
    const { error: anonAuthError } = await anon.from("distribution_authorizations").select("id").eq("id", firstFilmAuthId);
    expect(anonAuthError).not.toBeNull();

    // Original acceptance fields are immutable and evidence cannot be deleted or spoofed by clients.
    const { error: editError } = await filmmaker.client
      .from("distribution_authorizations")
      .update({ work_title: "Tampered title" })
      .eq("id", firstFilmAuthId);
    expect(editError).not.toBeNull();
    const { error: staffEditError } = await moderator.client
      .from("distribution_authorizations")
      .update({ work_title: "Staff tampered" })
      .eq("id", firstFilmAuthId);
    expect(staffEditError).not.toBeNull();
    const { error: deleteError } = await filmmaker.client
      .from("distribution_authorizations")
      .delete()
      .eq("id", firstFilmAuthId);
    expect(deleteError).not.toBeNull();
    const { error: eventInsertError } = await filmmaker.client
      .from("distribution_authorization_events")
      .insert({ authorization_id: firstFilmAuthId, event_type: "note", notes: "forged" });
    expect(eventInsertError).not.toBeNull();
    const { data: unchanged } = await admin
      .from("distribution_authorizations")
      .select("work_title, status")
      .eq("id", firstFilmAuthId)
      .single();
    expect(unchanged).toMatchObject({ work_title: "Phase 2 Authorized Film", status: "active" });

    // A new acceptance supersedes the previous one; history is kept intact.
    const { data: newAuthId, error: newAcceptError } = await filmmaker.client.rpc("record_distribution_authorization", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_checkbox_1: true,
      p_checkbox_2: true,
      p_rights_declarations: RIGHTS,
      p_ip_address: "203.0.113.11",
      p_user_agent: "phase2-db-test-v2",
    });
    expect(newAcceptError).toBeNull();
    filmAuthId = String(newAuthId);
    expect(filmAuthId).not.toBe(firstFilmAuthId);

    const { data: pair } = await admin
      .from("distribution_authorizations")
      .select("id, status, work_title, ip_address")
      .in("id", [firstFilmAuthId, filmAuthId]);
    const oldRow = pair?.find((row) => row.id === firstFilmAuthId);
    const newRow = pair?.find((row) => row.id === filmAuthId);
    expect(oldRow).toMatchObject({ status: "superseded", work_title: "Phase 2 Authorized Film", ip_address: "203.0.113.10" });
    expect(newRow).toMatchObject({ status: "active", ip_address: "203.0.113.11" });

    const { data: oldEvents } = await admin
      .from("distribution_authorization_events")
      .select("event_type")
      .eq("authorization_id", firstFilmAuthId);
    expect(oldEvents?.map((event) => event.event_type)).toEqual(expect.arrayContaining(["accepted", "superseded"]));

    // Now the film can be submitted for review.
    const { error: submitError } = await filmmaker.client.rpc("submit_film_for_review", {
      p_film_id: filmId,
      p_guidelines_confirmed: true,
    });
    expect(submitError).toBeNull();
  });

  it("creates series drafts with seasons/episodes and enforces visibility and RLS boundaries", async () => {
    const { data: created, error: createError } = await filmmaker.client
      .from("series")
      .insert({
        owner_id: filmmaker.id,
        title: "Phase 2 Test Series",
        tagline: "A test series for authorization and publication checks.",
        synopsis: "A complete series synopsis that is long enough for review submission.",
        release_year: 2025,
        primary_genre_id: dramaId,
        country: "Testland",
        language: "English",
        production_company: "Phase 2 Collective",
        official_website_url: "https://series.example",
        poster_path: `${filmmaker.id}/phase2/series-poster.png`,
      })
      .select("id, moderation_status, publication_status, slug")
      .single();
    expect(createError).toBeNull();
    expect(created).toMatchObject({ moderation_status: "draft", publication_status: "unpublished", slug: null });
    seriesId = created!.id as string;

    expect((await filmmaker.client.from("series_genres").insert({ series_id: seriesId, genre_id: dramaId })).error).toBeNull();
    expect(
      (
        await filmmaker.client.from("series_credits").insert({
          series_id: seriesId,
          person_name: "Phase Two Series Creator",
          credit_type: "director",
          display_order: 0,
          profile_id: filmmaker.id,
        })
      ).error,
    ).toBeNull();

    const { data: season, error: seasonError } = await filmmaker.client
      .from("series_seasons")
      .insert({ series_id: seriesId, season_number: 1, title: "Season One" })
      .select("id")
      .single();
    expect(seasonError).toBeNull();
    seasonId = season!.id as string;

    const episodeFields = {
      series_id: seriesId,
      season_id: seasonId,
      synopsis: "A complete episode synopsis that is long enough for review submission.",
      runtime_minutes: 24,
      viewing_url: "https://video.example/phase2-episode.mp4",
      thumbnail_path: `${filmmaker.id}/phase2/episode-thumb.png`,
      ai_visual_use: "none",
      rights_declarations: RIGHTS,
    };
    const { data: ep1, error: ep1Error } = await filmmaker.client
      .from("series_episodes")
      .insert({ ...episodeFields, episode_number: 1, title: "Phase 2 Pilot" })
      .select("id, moderation_status, ai_policy_version, ai_confirmed_at")
      .single();
    const { data: ep2, error: ep2Error } = await filmmaker.client
      .from("series_episodes")
      .insert({ ...episodeFields, episode_number: 2, title: "Phase 2 Second Episode" })
      .select("id, moderation_status")
      .single();
    expect(ep1Error).toBeNull();
    expect(ep2Error).toBeNull();
    expect(ep1?.moderation_status).toBe("draft");
    expect(ep1?.ai_policy_version).toBeTruthy();
    expect(ep1?.ai_confirmed_at).toBeTruthy();
    episode1Id = ep1!.id as string;
    episode2Id = ep2!.id as string;

    // The wizard must update only editable fields for a saved episode.
    const { data: edited, error: editError } = await filmmaker.client
      .from("series_episodes")
      .update({ synopsis: episodeFields.synopsis + " Updated draft." })
      .eq("id", episode1Id)
      .select("id, season_id")
      .single();
    expect(editError).toBeNull();
    expect(edited).toMatchObject({ id: episode1Id, season_id: seasonId });
    const { error: protectedColumnError } = await filmmaker.client
      .from("series_episodes")
      .update({ season_id: seasonId })
      .eq("id", episode1Id);
    expect(protectedColumnError?.code).toBe("42501");

    // Drafts are private to their owner (and staff); other users/anon see nothing.
    for (const client of [anon, filmmakerB.client, member.client]) {
      const { data } = await client.from("series").select("id").eq("id", seriesId);
      expect(data ?? []).toHaveLength(0);
      const { data: eps } = await client.from("series_episodes").select("id").eq("id", episode1Id);
      expect(eps ?? []).toHaveLength(0);
    }
    const { data: own } = await filmmaker.client.from("series").select("id").eq("id", seriesId);
    expect(own).toHaveLength(1);

    // Other users cannot edit or append to another filmmaker's series.
    const { data: otherUpdate } = await filmmakerB.client
      .from("series")
      .update({ title: "Hijacked" })
      .eq("id", seriesId)
      .select("id");
    expect(otherUpdate ?? []).toHaveLength(0);
    const { error: otherSeason } = await filmmakerB.client
      .from("series_seasons")
      .insert({ series_id: seriesId, season_number: 2 });
    expect(otherSeason).not.toBeNull();

    // Drafts cannot be favorited or tracked before publication.
    const { error: earlyFavorite } = await member.client
      .from("user_series_favorites")
      .insert({ user_id: member.id, series_id: seriesId });
    expect(earlyFavorite).not.toBeNull();
  });

  it("requires a separate current authorization per episode and submits only complete authorized episodes", async () => {
    // Series submission requires at least one complete episode with its own acceptance.
    const { error: missingEpisodeAuth } = await filmmaker.client.rpc("submit_series_for_review", {
      p_series_id: seriesId,
      p_guidelines_confirmed: true,
    });
    expect(missingEpisodeAuth).not.toBeNull();
    expect(missingEpisodeAuth?.message ?? "").toMatch(/YouTube distribution agreement/i);

    // Another user cannot accept the episode agreement for the owner.
    const { error: otherEpisodeAuth } = await filmmakerB.client.rpc("record_distribution_authorization", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: episode1Id,
      p_checkbox_1: true,
      p_checkbox_2: true,
      p_rights_declarations: RIGHTS,
      p_ip_address: "203.0.113.50",
      p_user_agent: "other-filmmaker",
    });
    expect(otherEpisodeAuth).not.toBeNull();

    const { data: ep1Auth, error: ep1AuthError } = await filmmaker.client.rpc("record_distribution_authorization", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: episode1Id,
      p_checkbox_1: true,
      p_checkbox_2: true,
      p_rights_declarations: RIGHTS,
      p_ip_address: "203.0.113.20",
      p_user_agent: "phase2-db-test",
    });
    expect(ep1AuthError).toBeNull();
    episode1AuthId = String(ep1Auth);

    const { data: epEvidence } = await admin
      .from("distribution_authorizations")
      .select("work_type, episode_id, series_id, work_title, accepted_email, status")
      .eq("id", episode1AuthId)
      .single();
    expect(epEvidence).toMatchObject({
      work_type: "episode",
      episode_id: episode1Id,
      series_id: seriesId,
      work_title: "Phase 2 Pilot",
      accepted_email: filmmaker.email.toLowerCase(),
      status: "active",
    });

    // Submitting the series moves the authorized complete episode to review but
    // leaves the unauthorized second episode in draft.
    const { error: submitSeries } = await filmmaker.client.rpc("submit_series_for_review", {
      p_series_id: seriesId,
      p_guidelines_confirmed: true,
    });
    expect(submitSeries).toBeNull();

    const { data: afterSubmit } = await admin
      .from("series")
      .select("moderation_status, slug, submitted_at, guidelines_accepted_at")
      .eq("id", seriesId)
      .single();
    expect(afterSubmit?.moderation_status).toBe("pending_review");
    expect(afterSubmit?.slug).toBeTruthy();
    expect(afterSubmit?.submitted_at).toBeTruthy();
    expect(afterSubmit?.guidelines_accepted_at).toBeTruthy();

    const { data: episodesAfter } = await admin
      .from("series_episodes")
      .select("id, moderation_status")
      .in("id", [episode1Id, episode2Id]);
    expect(episodesAfter?.find((episode) => episode.id === episode1Id)?.moderation_status).toBe("pending_review");
    expect(episodesAfter?.find((episode) => episode.id === episode2Id)?.moderation_status).toBe("draft");

    // Second episode still needs its own separate acceptance before individual submission.
    const { error: ep2Blocked } = await filmmaker.client.rpc("submit_episode_for_review", {
      p_episode_id: episode2Id,
      p_guidelines_confirmed: true,
    });
    expect(ep2Blocked).not.toBeNull();
    expect(ep2Blocked?.message ?? "").toMatch(/YouTube distribution agreement/i);

    const { error: ep2AuthError } = await filmmaker.client.rpc("record_distribution_authorization", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: episode2Id,
      p_checkbox_1: true,
      p_checkbox_2: true,
      p_rights_declarations: RIGHTS,
      p_ip_address: "203.0.113.21",
      p_user_agent: "phase2-db-test",
    });
    expect(ep2AuthError).toBeNull();
    const { error: ep2Submit } = await filmmaker.client.rpc("submit_episode_for_review", {
      p_episode_id: episode2Id,
      p_guidelines_confirmed: true,
    });
    expect(ep2Submit).toBeNull();
    const { data: ep2Row } = await admin.from("series_episodes").select("moderation_status").eq("id", episode2Id).single();
    expect(ep2Row?.moderation_status).toBe("pending_review");
  });

  it("staff moderate and publish series/episodes while private review notes stay private", async () => {
    // Non-staff cannot moderate.
    const { error: selfModerate } = await filmmaker.client.rpc("moderate_series", {
      p_series_id: seriesId,
      p_decision: "approved",
      p_private_notes: null,
      p_filmmaker_feedback: null,
      p_reason: null,
      p_violation_category: null,
    });
    expect(selfModerate).not.toBeNull();

    const { error: approveSeries } = await moderator.client.rpc("moderate_series", {
      p_series_id: seriesId,
      p_decision: "approved",
      p_private_notes: "PRIVATE STAFF NOTE: verify chain of title later",
      p_filmmaker_feedback: "Series approved with public-facing feedback.",
      p_reason: null,
      p_violation_category: null,
    });
    expect(approveSeries).toBeNull();
    const { error: approveEp1 } = await moderator.client.rpc("moderate_episode", {
      p_episode_id: episode1Id,
      p_decision: "approved",
      p_private_notes: "PRIVATE EPISODE NOTE: not for creator",
      p_filmmaker_feedback: "Episode approved with feedback.",
      p_reason: null,
      p_violation_category: null,
    });
    expect(approveEp1).toBeNull();

    // Review table is staff-only; owners get feedback via a restricted view with no private_notes column.
    const { data: staffReviewTable } = await moderator.client
      .from("series_moderation_reviews")
      .select("id, private_notes, decision")
      .eq("series_id", seriesId);
    expect(staffReviewTable?.some((row) => String(row.private_notes ?? "").includes("PRIVATE STAFF NOTE"))).toBe(true);
    const { data: ownerTableAttempt } = await filmmaker.client
      .from("series_moderation_reviews")
      .select("id")
      .eq("series_id", seriesId);
    expect(ownerTableAttempt ?? []).toHaveLength(0);
    const { data: ownerFeedback, error: ownerFeedbackError } = await filmmaker.client
      .from("my_series_feedback")
      .select("*")
      .eq("series_id", seriesId);
    expect(ownerFeedbackError).toBeNull();
    expect(ownerFeedback).toHaveLength(2);
    const seriesFeedback = ownerFeedback?.find((row) => row.episode_id === null);
    expect(seriesFeedback?.filmmaker_feedback).toBe("Series approved with public-facing feedback.");
    expect(Object.keys(seriesFeedback ?? {})).not.toContain("private_notes");
    expect(ownerFeedback?.some((row) => row.episode_id === episode1Id && row.filmmaker_feedback === "Episode approved with feedback.")).toBe(true);
    const { data: otherFeedback } = await member.client.from("my_series_feedback").select("id").eq("series_id", seriesId);
    expect(otherFeedback ?? []).toHaveLength(0);

    // Publishing requires a public poster copy and public thumbnails for every approved episode.
    const { error: noPoster } = await moderator.client.rpc("set_series_publication", {
      p_series_id: seriesId,
      p_publish: true,
      p_poster_public_path: null,
      p_backdrop_public_path: null,
      p_episode_thumbs: {},
    });
    expect(noPoster).not.toBeNull();

    const { error: publishSeries } = await moderator.client.rpc("set_series_publication", {
      p_series_id: seriesId,
      p_publish: true,
      p_poster_public_path: `${seriesId}/poster.png`,
      p_backdrop_public_path: null,
      p_episode_thumbs: { [episode1Id]: `${episode1Id}/thumb.png` },
    });
    expect(publishSeries).toBeNull();

    // Anonymous visitors can read the published series and its approved published episode only.
    const { data: publicSeries } = await anon.from("published_series").select("id, title, episode_count").eq("id", seriesId).single();
    expect(publicSeries).toMatchObject({ id: seriesId, title: "Phase 2 Test Series", episode_count: 1 });
    const { data: publicEpisodes } = await anon.from("published_episodes").select("id").eq("series_id", seriesId);
    expect(publicEpisodes?.map((episode) => episode.id)).toEqual([episode1Id]);
    const { data: publicSeasons } = await anon.from("series_seasons").select("id").eq("series_id", seriesId);
    expect(publicSeasons?.map((s) => s.id)).toContain(seasonId);

    // Spoiled second episode remains hidden even though its series is published.
    const { data: ep2Public } = await anon.from("published_episodes").select("id").eq("id", episode2Id);
    expect(ep2Public ?? []).toHaveLength(0);

    // Watchlist and episode progress only accept published series/episodes and are private to their user.
    const { error: favorite } = await member.client.from("user_series_favorites").insert({ user_id: member.id, series_id: seriesId });
    expect(favorite).toBeNull();
    const { error: progress } = await member.client.from("user_episode_progress").insert({
      user_id: member.id,
      episode_id: episode1Id,
      position_seconds: 42,
      duration_seconds: 1440,
      completed: false,
    });
    expect(progress).toBeNull();
    const { error: hiddenProgress } = await member.client.from("user_episode_progress").insert({
      user_id: member.id,
      episode_id: episode2Id,
      position_seconds: 10,
      duration_seconds: 100,
      completed: false,
    });
    expect(hiddenProgress).not.toBeNull();
    const { data: otherFavorites } = await filmmakerB.client.from("user_series_favorites").select("series_id").eq("series_id", seriesId);
    expect(otherFavorites ?? []).toHaveLength(0);
    const { data: otherProgress } = await filmmakerB.client.from("user_episode_progress").select("episode_id").eq("episode_id", episode1Id);
    expect(otherProgress ?? []).toHaveLength(0);
  });

  it("removal requests block new uploads and staff approval withdraws authorization and unpublishes", async () => {
    // Film is approved so it is otherwise queueable; put it into review state first.
    const { error: approveFilm } = await moderator.client.rpc("moderate_film", {
      p_film_id: filmId,
      p_decision: "approved",
      p_private_notes: "Approved for Phase 2 workflow test",
      p_filmmaker_feedback: "Approved.",
      p_reason: null,
    });
    expect(approveFilm).toBeNull();

    // Staff-only queue; filmmaker cannot queue.
    const { error: nonStaffQueue } = await filmmaker.client.rpc("queue_youtube_upload", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_title: "Phase 2 Authorized Film",
      p_description: "Description",
      p_source_url: null,
      p_rights_confirmed: true,
    });
    expect(nonStaffQueue).not.toBeNull();

    // Open YouTube-scope removal request disputes authorization and blocks uploads.
    const { data: removal1, error: removal1Error } = await filmmaker.client.rpc("create_distribution_removal_request", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_scope: "youtube_only",
      p_reason: "withdrawal",
      p_details: "Please pause YouTube distribution while I consider changes.",
    });
    expect(removal1Error).toBeNull();
    const { data: disputedAuth } = await admin.from("distribution_authorizations").select("status").eq("id", filmAuthId).single();
    expect(disputedAuth?.status).toBe("disputed");
    const { data: allowedWhileDisputed } = await moderator.client.rpc("work_youtube_upload_allowed", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
    });
    expect(allowedWhileDisputed).toBe(false);
    const { error: queueWhileDisputed } = await moderator.client.rpc("queue_youtube_upload", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_title: "Phase 2 Authorized Film",
      p_description: "Description",
      p_source_url: null,
      p_rights_confirmed: true,
    });
    expect(queueWhileDisputed).not.toBeNull();
    const { error: duplicateRemoval } = await filmmaker.client.rpc("create_distribution_removal_request", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_scope: "youtube_only",
      p_reason: "withdrawal",
      p_details: "Duplicate request should fail.",
    });
    expect(duplicateRemoval).not.toBeNull();

    // Other users cannot create a request for this work, and removal requests have creator/staff RLS.
    const { error: otherRemoval } = await filmmakerB.client.rpc("create_distribution_removal_request", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_scope: "youtube_only",
      p_reason: "dispute",
      p_details: "Not my work.",
    });
    expect(otherRemoval).not.toBeNull();
    const { data: ownRemoval } = await filmmaker.client.from("distribution_removal_requests").select("id").eq("id", removal1 as string);
    expect(ownRemoval).toHaveLength(1);
    const { data: otherRemovalRows } = await filmmakerB.client.from("distribution_removal_requests").select("id").eq("id", removal1 as string);
    expect(otherRemovalRows ?? []).toHaveLength(0);
    const { data: staffRemovalRows } = await moderator.client.from("distribution_removal_requests").select("id").eq("id", removal1 as string);
    expect(staffRemovalRows).toHaveLength(1);

    // Denying the request restores the disputed authorization to active.
    const { error: denyRemoval } = await moderator.client.rpc("admin_resolve_distribution_removal_request", {
      p_request_id: removal1,
      p_status: "denied",
      p_notes: "Request reviewed and denied in Phase 2 test.",
    });
    expect(denyRemoval).toBeNull();
    const { data: restoredAuth } = await admin.from("distribution_authorizations").select("status").eq("id", filmAuthId).single();
    expect(restoredAuth?.status).toBe("active");
    const { data: allowedAgain } = await moderator.client.rpc("work_youtube_upload_allowed", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
    });
    expect(allowedAgain).toBe(true);
  });

  it("runs the staff YouTube upload state machine with private-first publication and safe rollback", async () => {
    const { error: noRightsConfirm } = await moderator.client.rpc("queue_youtube_upload", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_title: "Phase 2 Authorized Film",
      p_description: "Initial generated description",
      p_source_url: null,
      p_rights_confirmed: false,
    });
    expect(noRightsConfirm).not.toBeNull();
    expect(noRightsConfirm?.message ?? "").toMatch(/rights review/i);

    const { data: uploadId, error: queueError } = await moderator.client.rpc("queue_youtube_upload", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_title: "Phase 2 Authorized Film",
      p_description: "Initial generated description",
      p_source_url: null,
      p_rights_confirmed: true,
    });
    expect(queueError).toBeNull();
    const upload = String(uploadId);

    const { data: queued } = await admin
      .from("youtube_uploads")
      .select("status, visibility, authorization_id, source_url, description_generated_at, title")
      .eq("id", upload)
      .single();
    expect(queued).toMatchObject({
      status: "queued",
      visibility: "private",
      authorization_id: filmAuthId,
      source_url: "https://video.example/phase2-film.mp4",
      title: "Phase 2 Authorized Film",
    });
    expect(queued?.description_generated_at).toBeTruthy();

    // Duplicate active uploads are rejected by the unique active index/RPC.
    const { error: duplicateQueue } = await moderator.client.rpc("queue_youtube_upload", {
      p_work_type: "film",
      p_film_id: filmId,
      p_episode_id: null,
      p_title: "Duplicate",
      p_description: "Duplicate",
      p_source_url: null,
      p_rights_confirmed: true,
    });
    expect(duplicateQueue).not.toBeNull();

    // Creator cannot read internal upload records; staff can; anon has no grant.
    const { data: creatorUploads } = await filmmaker.client.from("youtube_uploads").select("id").eq("id", upload);
    expect(creatorUploads ?? []).toHaveLength(0);
    const { data: staffUploads } = await moderator.client.from("youtube_uploads").select("id").eq("id", upload);
    expect(staffUploads).toHaveLength(1);
    const { error: anonUploadsError } = await anon.from("youtube_uploads").select("id").eq("id", upload);
    expect(anonUploadsError).not.toBeNull();

    // OAuth credentials are service-role only and unreadable through browser clients.
    const { error: anonCredsError } = await anon.from("youtube_oauth_credentials").select("channel_id").limit(1);
    expect(anonCredsError).not.toBeNull();
    const { error: staffCredsError } = await moderator.client.from("youtube_oauth_credentials").select("channel_id").limit(1);
    expect(staffCredsError).not.toBeNull();
    const { data: serviceCreds, error: serviceCredsError } = await admin.from("youtube_oauth_credentials").select("channel_id").limit(1);
    expect(serviceCredsError).toBeNull();
    expect(Array.isArray(serviceCreds)).toBe(true);

    // Metadata edits are staff-only and recorded.
    const { error: creatorMeta } = await filmmaker.client.rpc("update_youtube_upload_metadata", {
      p_upload_id: upload,
      p_title: "Hijacked",
      p_description: "Hijacked",
    });
    expect(creatorMeta).not.toBeNull();
    const { error: metaError } = await moderator.client.rpc("update_youtube_upload_metadata", {
      p_upload_id: upload,
      p_title: "Phase 2 Authorized Film — Official Upload",
      p_description: "Edited description with filmmaker attribution and profile link.",
    });
    expect(metaError).toBeNull();
    const { data: metadataEvent } = await admin
      .from("youtube_publication_events")
      .select("event_type, metadata")
      .eq("upload_id", upload)
      .eq("event_type", "description_updated")
      .single();
    expect(metadataEvent?.metadata).toMatchObject({ title: "Phase 2 Authorized Film — Official Upload" });

    // State transitions are staff-only, validated, and cannot skip to published.
    const { error: invalidSkip } = await moderator.client.rpc("mark_youtube_upload_state", {
      p_upload_id: upload,
      p_expected_status: "queued",
      p_new_status: "published",
      p_video_id: null,
      p_video_url: null,
      p_error: null,
      p_channel_id: null,
    });
    expect(invalidSkip).not.toBeNull();
    const { error: creatorState } = await filmmaker.client.rpc("mark_youtube_upload_state", {
      p_upload_id: upload,
      p_expected_status: "queued",
      p_new_status: "uploading",
      p_video_id: null,
      p_video_url: null,
      p_error: null,
      p_channel_id: "UCphase2test",
    });
    expect(creatorState).not.toBeNull();

    expect(
      (
        await moderator.client.rpc("mark_youtube_upload_state", {
          p_upload_id: upload,
          p_expected_status: "queued",
          p_new_status: "uploading",
          p_video_id: null,
          p_video_url: null,
          p_error: null,
          p_channel_id: "UCphase2test",
        })
      ).error,
    ).toBeNull();

    const { error: badVideoId } = await moderator.client.rpc("mark_youtube_upload_state", {
      p_upload_id: upload,
      p_expected_status: "uploading",
      p_new_status: "private_uploaded",
      p_video_id: "bad id!",
      p_video_url: null,
      p_error: null,
      p_channel_id: null,
    });
    expect(badVideoId).not.toBeNull();

    expect(
      (
        await moderator.client.rpc("mark_youtube_upload_state", {
          p_upload_id: upload,
          p_expected_status: "uploading",
          p_new_status: "private_uploaded",
          p_video_id: "ph2TestVid01",
          p_video_url: null,
          p_error: null,
          p_channel_id: null,
        })
      ).error,
    ).toBeNull();
    const { data: privateRow } = await admin
      .from("youtube_uploads")
      .select("status, visibility, video_id, video_url, uploaded_at")
      .eq("id", upload)
      .single();
    expect(privateRow).toMatchObject({
      status: "private_uploaded",
      visibility: "private",
      video_id: "ph2TestVid01",
      video_url: "https://www.youtube.com/watch?v=ph2TestVid01",
    });
    expect(privateRow?.uploaded_at).toBeTruthy();

    // Private uploads are not exposed by the public official-video view.
    const { data: beforePublish } = await anon.from("published_youtube_uploads").select("video_id").eq("video_id", "ph2TestVid01");
    expect(beforePublish ?? []).toHaveLength(0);

    expect(
      (
        await moderator.client.rpc("mark_youtube_upload_state", {
          p_upload_id: upload,
          p_expected_status: "private_uploaded",
          p_new_status: "ready_for_publication",
          p_video_id: null,
          p_video_url: null,
          p_error: null,
          p_channel_id: null,
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await moderator.client.rpc("mark_youtube_upload_state", {
          p_upload_id: upload,
          p_expected_status: "ready_for_publication",
          p_new_status: "publishing",
          p_video_id: null,
          p_video_url: null,
          p_error: null,
          p_channel_id: null,
        })
      ).error,
    ).toBeNull();

    // Failed publication rollback returns to ready_for_publication without losing the private upload.
    const { error: rollbackError } = await moderator.client.rpc("revert_youtube_publication_error", {
      p_upload_id: upload,
      p_error: "Simulated YouTube publication restriction",
    });
    expect(rollbackError).toBeNull();
    const { data: rolledBack } = await admin
      .from("youtube_uploads")
      .select("status, visibility, upload_error, video_id")
      .eq("id", upload)
      .single();
    expect(rolledBack).toMatchObject({
      status: "ready_for_publication",
      visibility: "private",
      upload_error: "Simulated YouTube publication restriction",
      video_id: "ph2TestVid01",
    });

    expect(
      (
        await moderator.client.rpc("mark_youtube_upload_state", {
          p_upload_id: upload,
          p_expected_status: "ready_for_publication",
          p_new_status: "publishing",
          p_video_id: null,
          p_video_url: null,
          p_error: null,
          p_channel_id: null,
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await moderator.client.rpc("mark_youtube_upload_state", {
          p_upload_id: upload,
          p_expected_status: "publishing",
          p_new_status: "published",
          p_video_id: null,
          p_video_url: null,
          p_error: null,
          p_channel_id: null,
        })
      ).error,
    ).toBeNull();

    const { data: publishedRow } = await admin
      .from("youtube_uploads")
      .select("status, visibility, published_at, video_id")
      .eq("id", upload)
      .single();
    expect(publishedRow).toMatchObject({ status: "published", visibility: "public", video_id: "ph2TestVid01" });
    expect(publishedRow?.published_at).toBeTruthy();
    const { data: publicUpload } = await anon
      .from("published_youtube_uploads")
      .select("video_id, title, work_type, film_id")
      .eq("video_id", "ph2TestVid01")
      .single();
    expect(publicUpload).toMatchObject({
      video_id: "ph2TestVid01",
      title: "Phase 2 Authorized Film — Official Upload",
      work_type: "film",
      film_id: filmId,
    });

    const { data: events } = await admin
      .from("youtube_publication_events")
      .select("event_type")
      .eq("upload_id", upload)
      .order("created_at", { ascending: true });
    expect(events?.map((event) => event.event_type)).toEqual(
      expect.arrayContaining(["queued", "description_updated", "upload_started", "uploaded_private", "ready_for_publication", "publishing", "failed", "published"]),
    );
  });

  it("episode uploads follow separate authorization and a both-scope removal withdrawal unpublishes the episode", async () => {
    // Approve the series is already done; authorize/upload uses current active episode authorization.
    const { data: epUploadId, error: epQueueError } = await moderator.client.rpc("queue_youtube_upload", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: episode1Id,
      p_title: "Phase 2 Pilot — Official Upload",
      p_description: "Description with attribution.",
      p_source_url: null,
      p_rights_confirmed: true,
    });
    expect(epQueueError).toBeNull();
    const upload = String(epUploadId);
    const { data: epUploadRow } = await admin
      .from("youtube_uploads")
      .select("work_type, episode_id, series_id, authorization_id, source_url, status")
      .eq("id", upload)
      .single();
    expect(epUploadRow).toMatchObject({
      work_type: "episode",
      episode_id: episode1Id,
      series_id: seriesId,
      authorization_id: episode1AuthId,
      source_url: "https://video.example/phase2-episode.mp4",
      status: "queued",
    });

    for (const [expected, next, videoId] of [
      ["queued", "uploading", null],
      ["uploading", "private_uploaded", "ph2EpVid001"],
      ["private_uploaded", "ready_for_publication", null],
      ["ready_for_publication", "publishing", null],
      ["publishing", "published", null],
    ] as Array<[string, string, string | null]>) {
      const { error } = await moderator.client.rpc("mark_youtube_upload_state", {
        p_upload_id: upload,
        p_expected_status: expected,
        p_new_status: next,
        p_video_id: videoId,
        p_video_url: null,
        p_error: null,
        p_channel_id: next === "uploading" ? "UCphase2test" : null,
      });
      expect(error).toBeNull();
    }

    // Removal request scoped to both YouTube and website, approved by staff.
    const { data: removalId, error: removalError } = await filmmaker.client.rpc("create_distribution_removal_request", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: episode1Id,
      p_scope: "both",
      p_reason: "rights_claim",
      p_details: "Withdraw this episode from YouTube and the website for testing.",
    });
    expect(removalError).toBeNull();
    const { data: disputed } = await admin.from("distribution_authorizations").select("status").eq("id", episode1AuthId).single();
    expect(disputed?.status).toBe("disputed");

    const { error: resolveError } = await moderator.client.rpc("admin_resolve_distribution_removal_request", {
      p_request_id: removalId,
      p_status: "approved",
      p_notes: "Approved withdrawal during Phase 2 test.",
    });
    expect(resolveError).toBeNull();

    const { data: withdrawn } = await admin.from("distribution_authorizations").select("status").eq("id", episode1AuthId).single();
    expect(withdrawn?.status).toBe("withdrawn");
    const { data: removalRequested } = await admin
      .from("youtube_uploads")
      .select("status, upload_error")
      .eq("id", upload)
      .single();
    expect(removalRequested?.status).toBe("removal_requested");
    expect(removalRequested?.upload_error ?? "").toMatch(/removal/i);
    const { data: episodeHidden } = await anon.from("published_episodes").select("id").eq("id", episode1Id);
    expect(episodeHidden ?? []).toHaveLength(0);
    const { data: publicSeriesGone } = await anon.from("published_series").select("id").eq("id", seriesId);
    expect(publicSeriesGone ?? []).toHaveLength(0);
    // Once staff mark the upload removal_requested, the official public embed is
    // withdrawn immediately (before YouTube deletion is confirmed).
    const { data: stillPublicUpload } = await anon
      .from("published_youtube_uploads")
      .select("video_id")
      .eq("video_id", "ph2EpVid001");
    expect(stillPublicUpload ?? []).toHaveLength(0);

    // Blocked from restarting uploads while withdrawn.
    const { data: allowedAfterWithdraw } = await moderator.client.rpc("work_youtube_upload_allowed", {
      p_work_type: "episode",
      p_film_id: null,
      p_episode_id: episode1Id,
    });
    expect(allowedAfterWithdraw).toBe(false);

    // Staff confirm YouTube deletion/removal.
    const { error: removeStateError } = await moderator.client.rpc("mark_youtube_upload_state", {
      p_upload_id: upload,
      p_expected_status: "removal_requested",
      p_new_status: "removed",
      p_video_id: null,
      p_video_url: null,
      p_error: null,
      p_channel_id: null,
    });
    expect(removeStateError).toBeNull();
    const { data: removedRow } = await admin
      .from("youtube_uploads")
      .select("status, visibility, unpublished_at")
      .eq("id", upload)
      .single();
    expect(removedRow?.status).toBe("removed");
    expect(removedRow?.unpublished_at).toBeTruthy();
    const { data: goneUpload } = await anon
      .from("published_youtube_uploads")
      .select("video_id")
      .eq("video_id", "ph2EpVid001");
    expect(goneUpload ?? []).toHaveLength(0);
  });

  it("supports the manual-first YouTube Studio workflow with rights approval, channel verification and playback", async () => {
    // Create a separate complete, authorized, approved film for the manual workflow.
    const { data: manualFilm, error: filmError } = await filmmaker.client
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title: "Phase 2 Manual Upload Film",
        synopsis: "A complete synopsis for the manual YouTube Studio upload workflow test.",
        release_year: 2025,
        runtime_minutes: 8,
        country: "Testland",
        language: "English",
        primary_genre_id: dramaId,
        poster_path: `${filmmaker.id}/phase2/manual-poster.png`,
        is_original_work: true,
        has_artwork_permission: true,
        ai_visual_use: "none",
        viewing_url: "https://video.example/manual-film.mp4",
      })
      .select("id")
      .single();
    expect(filmError).toBeNull();
    const manualFilmId = manualFilm!.id as string;
    expect((await filmmaker.client.from("film_genres").insert({ film_id: manualFilmId, genre_id: dramaId })).error).toBeNull();
    expect(
      (
        await filmmaker.client
          .from("credits")
          .insert({ film_id: manualFilmId, person_name: "Manual Director", credit_type: "director", display_order: 0 })
      ).error,
    ).toBeNull();
    await authorizeFilmForTest(filmmaker.client, manualFilmId);
    expect(
      (await filmmaker.client.rpc("submit_film_for_review", { p_film_id: manualFilmId, p_guidelines_confirmed: true })).error,
    ).toBeNull();
    expect(
      (
        await moderator.client.rpc("moderate_film", {
          p_film_id: manualFilmId,
          p_decision: "approved",
          p_private_notes: null,
          p_filmmaker_feedback: "Approved for manual YouTube workflow test.",
          p_reason: null,
        })
      ).error,
    ).toBeNull();

    // Official channel setting used for database-level channel-id validation.
    const { error: channelSettingError } = await admin.from("site_settings").upsert(
      {
        key: "youtube_channel",
        value: { channel_id: "UCphase2official", channel_title: "Indie Society Test Channel", status: "active" },
      },
      { onConflict: "key" },
    );
    expect(channelSettingError).toBeNull();

    // Non-staff cannot queue manual uploads; staff rights confirmation is enforced.
    const { error: nonStaffManual } = await filmmaker.client.rpc("queue_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: manualFilmId,
      p_episode_id: null,
      p_title: "Phase 2 Manual Upload Film",
      p_description: "Description",
      p_source_url: "https://video.example/manual-film.mp4",
      p_rights_confirmed: true,
    });
    expect(nonStaffManual).not.toBeNull();
    const { error: noRightsManual } = await moderator.client.rpc("queue_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: manualFilmId,
      p_episode_id: null,
      p_title: "Phase 2 Manual Upload Film",
      p_description: "Description",
      p_source_url: "https://video.example/manual-film.mp4",
      p_rights_confirmed: false,
    });
    expect(noRightsManual).not.toBeNull();
    expect(noRightsManual?.message ?? "").toMatch(/rights review/i);

    const { data: manualUploadId, error: manualQueueError } = await moderator.client.rpc("queue_manual_youtube_upload", {
      p_work_type: "film",
      p_film_id: manualFilmId,
      p_episode_id: null,
      p_title: "Phase 2 Manual Upload Film",
      p_description: "Generated manual upload description",
      p_source_url: "https://video.example/manual-film.mp4",
      p_rights_confirmed: true,
    });
    expect(manualQueueError).toBeNull();
    const uploadId = String(manualUploadId);
    const { data: manualRow } = await admin
      .from("youtube_uploads")
      .select("upload_method, status, visibility, source_url, rights_approved_by, rights_approved_at, channel_verified")
      .eq("id", uploadId)
      .single();
    expect(manualRow).toMatchObject({
      upload_method: "manual",
      status: "queued",
      visibility: "private",
      source_url: "https://video.example/manual-film.mp4",
      rights_approved_by: moderator.id,
      channel_verified: false,
    });
    expect(manualRow?.rights_approved_at).toBeTruthy();

    // Video id/URL and channel ownership validation before linking.
    const { error: badVideoId } = await moderator.client.rpc("link_manual_youtube_upload", {
      p_upload_id: uploadId,
      p_video_id: "bad id!",
      p_video_url: "https://www.youtube.com/watch?v=bad id!",
      p_channel_id: "UCphase2official",
      p_privacy_status: "public",
    });
    expect(badVideoId).not.toBeNull();
    const { error: wrongChannel } = await moderator.client.rpc("link_manual_youtube_upload", {
      p_upload_id: uploadId,
      p_video_id: "ph2ManualVid",
      p_video_url: "https://www.youtube.com/watch?v=ph2ManualVid",
      p_channel_id: "UCsomeotherchannel",
      p_privacy_status: "public",
    });
    expect(wrongChannel).not.toBeNull();
    expect(wrongChannel?.message ?? "").toMatch(/official/i);

    const { error: linkError } = await moderator.client.rpc("link_manual_youtube_upload", {
      p_upload_id: uploadId,
      p_video_id: "ph2ManualVid",
      p_video_url: "https://www.youtube.com/watch?v=ph2ManualVid",
      p_channel_id: "UCphase2official",
      p_privacy_status: "private",
    });
    expect(linkError).toBeNull();
    const { data: linkedRow } = await admin
      .from("youtube_uploads")
      .select("status, visibility, video_id, video_url, channel_id, channel_verified, youtube_privacy_status")
      .eq("id", uploadId)
      .single();
    expect(linkedRow).toMatchObject({
      status: "ready_for_publication",
      visibility: "private",
      video_id: "ph2ManualVid",
      video_url: "https://www.youtube.com/watch?v=ph2ManualVid",
      channel_id: "UCphase2official",
      channel_verified: true,
      youtube_privacy_status: "private",
    });

    // Private/unlisted YouTube video cannot be published as the official embed yet.
    const { error: publishPrivate } = await moderator.client.rpc("publish_manual_youtube_upload", { p_upload_id: uploadId });
    expect(publishPrivate).not.toBeNull();
    expect(publishPrivate?.message ?? "").toMatch(/Public/i);

    // Re-verification stores public privacy, then explicit publication exposes the embed.
    const { error: verifyPublic } = await moderator.client.rpc("verify_manual_youtube_upload", {
      p_upload_id: uploadId,
      p_channel_id: "UCphase2official",
      p_privacy_status: "public",
    });
    expect(verifyPublic).toBeNull();
    const { error: qualityError } = await moderator.client.rpc("record_youtube_upload_quality", {
      p_upload_id: uploadId,
      p_source_resolution: "1920x1080 @ 30fps",
      p_uploaded_resolution: "1920x1080 @ 30fps",
      p_verified_playback_resolution: "1920x1080 @ 30fps",
      p_quality_metadata: { source: "phase2-test" },
    });
    expect(qualityError).toBeNull();
    const { error: publishPublic } = await moderator.client.rpc("publish_manual_youtube_upload", { p_upload_id: uploadId });
    expect(publishPublic).toBeNull();
    const { data: publishedManual } = await admin
      .from("youtube_uploads")
      .select("status, visibility, published_at, upload_method, channel_verified")
      .eq("id", uploadId)
      .single();
    expect(publishedManual).toMatchObject({
      status: "published",
      visibility: "public",
      upload_method: "manual",
      channel_verified: true,
    });
    expect(publishedManual?.published_at).toBeTruthy();
    const { data: publicManual } = await anon
      .from("published_youtube_uploads")
      .select("video_id, film_id, work_type, title")
      .eq("video_id", "ph2ManualVid")
      .single();
    expect(publicManual).toMatchObject({
      video_id: "ph2ManualVid",
      film_id: manualFilmId,
      work_type: "film",
      title: "Phase 2 Manual Upload Film",
    });

    // Manual events and staff audit logs are recorded.
    const { data: manualEvents } = await admin
      .from("youtube_publication_events")
      .select("event_type")
      .eq("upload_id", uploadId);
    expect(manualEvents?.map((event) => event.event_type)).toEqual(
      expect.arrayContaining(["queued", "manual_linked", "published"]),
    );
    const { data: manualAudit } = await admin
      .from("moderation_audit_logs")
      .select("action")
      .eq("film_id", manualFilmId)
      .in("action", ["youtube_queued", "youtube_manual_linked", "youtube_manual_verified", "youtube_manual_published"]);
    expect(manualAudit?.map((row) => row.action)).toEqual(
      expect.arrayContaining(["youtube_queued", "youtube_manual_linked", "youtube_manual_verified", "youtube_manual_published"]),
    );

    // Manual removal workflow shares authorization/dispute enforcement and hides playback.
    const { data: manualRemovalId, error: manualRemovalError } = await filmmaker.client.rpc("create_distribution_removal_request", {
      p_work_type: "film",
      p_film_id: manualFilmId,
      p_episode_id: null,
      p_scope: "youtube_only",
      p_reason: "withdrawal",
      p_details: "Withdraw manual upload authorization in Phase 2 test.",
    });
    expect(manualRemovalError).toBeNull();
    const { data: manualAuthId } = await admin
      .from("distribution_authorizations")
      .select("id")
      .eq("film_id", manualFilmId)
      .eq("status", "disputed")
      .single();
    expect(manualAuthId?.id).toBeTruthy();
    const { error: publishWhileDisputed } = await moderator.client.rpc("publish_manual_youtube_upload", { p_upload_id: uploadId });
    expect(publishWhileDisputed).not.toBeNull();

    const { error: resolveManualRemoval } = await moderator.client.rpc("admin_resolve_distribution_removal_request", {
      p_request_id: manualRemovalId,
      p_status: "approved",
      p_notes: "Approved manual workflow removal.",
    });
    expect(resolveManualRemoval).toBeNull();
    const { data: removalRow } = await admin
      .from("youtube_uploads")
      .select("status")
      .eq("id", uploadId)
      .single();
    expect(removalRow?.status).toBe("removal_requested");
    const { data: hiddenManual } = await anon
      .from("published_youtube_uploads")
      .select("video_id")
      .eq("video_id", "ph2ManualVid");
    expect(hiddenManual ?? []).toHaveLength(0);

    const { error: markRemoved } = await moderator.client.rpc("mark_youtube_upload_state", {
      p_upload_id: uploadId,
      p_expected_status: "removal_requested",
      p_new_status: "removed",
    });
    expect(markRemoved).toBeNull();
  });
});

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeFilmForTest, type TestUser } from "./supabase";

const RIGHTS = {
  music: true,
  footage: true,
  artwork: true,
  performances: true,
  other_third_party: true,
  notes: "Ratings test helper authorization evidence.",
};

function expectNoError(error: { message?: string } | null, context: string): void {
  if (error) throw new Error(`${context}: ${error.message ?? "unknown error"}`);
}

/** Creates a complete approved + published film for tests, with real evidence/audit flow. */
export async function createPublishedFilmForTest(args: {
  admin: SupabaseClient;
  filmmaker: TestUser;
  moderator: TestUser;
  genreId: string;
  title: string;
  viewingUrl?: string;
}): Promise<{ id: string; slug: string }> {
  const { admin, filmmaker, moderator, genreId, title } = args;
  const stamp = randomUUID().slice(0, 8);
  const { data: film, error: insertError } = await filmmaker.client
    .from("films")
    .insert({
      owner_id: filmmaker.id,
      title,
      synopsis: "A complete synopsis used to verify the five-star ratings system with real published content.",
      release_year: 2026,
      runtime_minutes: 12,
      country: "Testland",
      language: "English",
      primary_genre_id: genreId,
      poster_path: `${filmmaker.id}/ratings-${stamp}/poster.png`,
      is_original_work: true,
      has_artwork_permission: true,
      ai_visual_use: "none",
      viewing_url: args.viewingUrl ?? "https://video.example/ratings-test.mp4",
    })
    .select("id")
    .single();
  expectNoError(insertError, "film insert");
  if (!film?.id) throw new Error("film insert returned no id");
  const filmId = film.id as string;

  expectNoError((await filmmaker.client.from("film_genres").insert({ film_id: filmId, genre_id: genreId })).error, "film genre insert");
  expectNoError(
    (
      await filmmaker.client.from("credits").insert({
        film_id: filmId,
        person_name: "Ratings Test Director",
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
        p_private_notes: "Ratings test film approval.",
        p_filmmaker_feedback: "Approved for ratings testing.",
        p_reason: null,
      })
    ).error,
    "film moderate",
  );
  expectNoError(
    (
      await moderator.client.rpc("set_film_publication", {
        p_film_id: filmId,
        p_publish: true,
        p_poster_public_path: `${filmId}/poster.png`,
        p_media_public: {},
      })
    ).error,
    "film publish",
  );

  const { data: published, error: slugError } = await admin
    .from("films")
    .select("slug")
    .eq("id", filmId)
    .single();
  expectNoError(slugError, "film slug lookup");
  if (!published?.slug) throw new Error("published film has no slug");
  return { id: filmId, slug: published.slug as string };
}

/** Creates a complete approved + published series (with one published episode) for tests. */
export async function createPublishedSeriesForTest(args: {
  admin: SupabaseClient;
  filmmaker: TestUser;
  moderator: TestUser;
  genreId: string;
  title: string;
}): Promise<{ id: string; slug: string; seasonId: string; episodeId: string }> {
  const { admin, filmmaker, moderator, genreId, title } = args;
  const stamp = randomUUID().slice(0, 8);
  const { data: series, error: insertError } = await filmmaker.client
    .from("series")
    .insert({
      owner_id: filmmaker.id,
      title,
      tagline: "A test series for five-star ratings.",
      synopsis: "A complete series synopsis used to verify five-star ratings for published series as a whole.",
      release_year: 2026,
      primary_genre_id: genreId,
      country: "Testland",
      language: "English",
      production_company: "Ratings Test Collective",
      official_website_url: "https://series.example",
      poster_path: `${filmmaker.id}/ratings-${stamp}/series-poster.png`,
    })
    .select("id")
    .single();
  expectNoError(insertError, "series insert");
  if (!series?.id) throw new Error("series insert returned no id");
  const seriesId = series.id as string;

  expectNoError((await filmmaker.client.from("series_genres").insert({ series_id: seriesId, genre_id: genreId })).error, "series genre insert");
  expectNoError(
    (
      await filmmaker.client.from("series_credits").insert({
        series_id: seriesId,
        person_name: "Ratings Test Series Creator",
        credit_type: "director",
        display_order: 0,
        profile_id: filmmaker.id,
      })
    ).error,
    "series credit insert",
  );
  const { data: season, error: seasonError } = await filmmaker.client
    .from("series_seasons")
    .insert({ series_id: seriesId, season_number: 1, title: "Ratings Season" })
    .select("id")
    .single();
  expectNoError(seasonError, "season insert");
  if (!season?.id) throw new Error("season insert returned no id");
  const seasonId = season.id as string;

  const { data: episode, error: episodeError } = await filmmaker.client
    .from("series_episodes")
    .insert({
      series_id: seriesId,
      season_id: seasonId,
      episode_number: 1,
      title: "Ratings Pilot",
      synopsis: "A complete pilot synopsis used for ratings verification.",
      runtime_minutes: 24,
      viewing_url: "https://video.example/ratings-series-pilot.mp4",
      thumbnail_path: `${filmmaker.id}/ratings-${stamp}/episode-thumb.png`,
      ai_visual_use: "none",
      rights_declarations: RIGHTS,
    })
    .select("id")
    .single();
  expectNoError(episodeError, "episode insert");
  if (!episode?.id) throw new Error("episode insert returned no id");
  const episodeId = episode.id as string;

  expectNoError(
    (
      await filmmaker.client.rpc("record_distribution_authorization", {
        p_work_type: "episode",
        p_film_id: null,
        p_episode_id: episodeId,
        p_checkbox_1: true,
        p_checkbox_2: true,
        p_rights_declarations: RIGHTS,
        p_ip_address: null,
        p_user_agent: "ratings-test-helper",
      })
    ).error,
    "episode authorization",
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
        p_private_notes: "Ratings test series approval.",
        p_filmmaker_feedback: "Approved for ratings testing.",
        p_reason: null,
        p_violation_category: null,
      })
    ).error,
    "series moderate",
  );
  expectNoError(
    (
      await moderator.client.rpc("moderate_episode", {
        p_episode_id: episodeId,
        p_decision: "approved",
        p_private_notes: "Ratings test episode approval.",
        p_filmmaker_feedback: "Approved for ratings testing.",
        p_reason: null,
        p_violation_category: null,
      })
    ).error,
    "episode moderate",
  );
  expectNoError(
    (
      await moderator.client.rpc("set_series_publication", {
        p_series_id: seriesId,
        p_publish: true,
        p_poster_public_path: `${seriesId}/poster.png`,
        p_backdrop_public_path: null,
        p_episode_thumbs: { [episodeId]: `${episodeId}/thumb.png` },
      })
    ).error,
    "series publish",
  );

  const { data: published, error: slugError } = await admin
    .from("series")
    .select("slug")
    .eq("id", seriesId)
    .single();
  expectNoError(slugError, "series slug lookup");
  if (!published?.slug) throw new Error("published series has no slug");
  return { id: seriesId, slug: published.slug as string, seasonId, episodeId };
}

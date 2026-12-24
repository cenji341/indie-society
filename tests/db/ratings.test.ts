import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanupTestUsers,
  createAdminClient,
  createAnonClient,
  createTestUser,
  type TestUser,
} from "../helpers/supabase";
import {
  createPublishedFilmForTest,
  createPublishedSeriesForTest,
} from "../helpers/published-works";

const OWNER_PROFILE_ID = "86d7c35e-1272-4749-8a33-1daf345569a7";

function numeric(value: unknown): number {
  return Number(value);
}

describe("Five-star ratings for published films and series", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let memberA: TestUser;
  let memberB: TestUser;
  let memberC: TestUser;
  let deleter: TestUser;
  let filmmaker: TestUser;
  let moderator: TestUser;
  let dramaId: string;
  let ownerEmailBefore: boolean | null = null;
  const createdUserIds: string[] = [];

  let filmId = "";
  let seriesId = "";
  let seriesEpisodeId = "";
  let draftFilmId = "";

  async function filmSummary(client: SupabaseClient, id = filmId) {
    const { data, error } = await client
      .from("published_films")
      .select("rating_average, rating_count")
      .eq("id", id)
      .maybeSingle();
    expect(error).toBeNull();
    return data as { rating_average: number | null; rating_count: number } | null;
  }

  async function seriesSummary(client: SupabaseClient, id = seriesId) {
    const { data, error } = await client
      .from("published_series")
      .select("rating_average, rating_count")
      .eq("id", id)
      .maybeSingle();
    expect(error).toBeNull();
    return data as { rating_average: number | null; rating_count: number } | null;
  }

  async function summaryRpc(client: SupabaseClient, type: "film" | "series", id: string) {
    const { data, error } = await client.rpc("published_work_rating_summary", {
      p_target_type: type,
      p_target_id: id,
    });
    expect(error).toBeNull();
    return (data ?? []) as Array<{ rating_average: number | null; rating_count: number }>;
  }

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

    memberA = await createTestUser(admin, "rate_membera", "member");
    memberB = await createTestUser(admin, "rate_memberb", "member");
    memberC = await createTestUser(admin, "rate_memberc", "member");
    deleter = await createTestUser(admin, "rate_deleter", "member");
    filmmaker = await createTestUser(admin, "rate_filmmaker", "filmmaker");
    moderator = await createTestUser(admin, "rate_moderator", "moderator");
    createdUserIds.push(memberA.id, memberB.id, memberC.id, deleter.id, filmmaker.id, moderator.id);

    const { data: genre, error: genreError } = await admin.from("genres").select("id").eq("slug", "drama").single();
    if (genreError || !genre) throw new Error(`genre lookup failed: ${genreError?.message}`);
    dramaId = genre.id as string;

    const film = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Ratings DB Test Film",
    });
    filmId = film.id;

    const series = await createPublishedSeriesForTest({
      admin,
      filmmaker,
      moderator,
      genreId: dramaId,
      title: "Ratings DB Test Series",
    });
    seriesId = series.id;
    seriesEpisodeId = series.episodeId;

    const { data: draft, error: draftError } = await filmmaker.client
      .from("films")
      .insert({
        owner_id: filmmaker.id,
        title: "Ratings DB Draft Film",
        synopsis: "A private draft film that must never be rateable or exposed through rating summaries.",
        release_year: 2026,
        runtime_minutes: 8,
        primary_genre_id: dramaId,
      })
      .select("id")
      .single();
    if (draftError || !draft) throw new Error(`draft film setup failed: ${draftError?.message}`);
    draftFilmId = draft.id as string;
  });

  afterAll(async () => {
    if (admin) {
      await cleanupTestUsers(admin, createdUserIds);
    }
    if (admin && ownerEmailBefore !== null) {
      await admin
        .from("profiles")
        .update({ email_notifications_enabled: ownerEmailBefore })
        .eq("id", OWNER_PROFILE_ID);
    }
  });

  it("published works start unrated and draft/unpublished titles expose no summary", async () => {
    for (const client of [anon, memberA.client]) {
      expect(await filmSummary(client)).toMatchObject({ rating_average: null, rating_count: 0 });
      expect(await seriesSummary(client)).toMatchObject({ rating_average: null, rating_count: 0 });
      expect(await summaryRpc(client, "film", filmId)).toHaveLength(0);
      expect(await summaryRpc(client, "series", seriesId)).toHaveLength(0);
    }

    // A draft film is not in published_films and cannot be rated.
    const { data: draftView } = await anon.from("published_films").select("id").eq("id", draftFilmId);
    expect(draftView ?? []).toHaveLength(0);
    expect(await summaryRpc(anon, "film", draftFilmId)).toHaveLength(0);
    const { error: draftRating } = await memberA.client
      .from("ratings")
      .insert({ film_id: draftFilmId, user_id: memberA.id, score: 4 });
    expect(draftRating).not.toBeNull();
  });

  it("film ratings enforce 0–5 half-star values, uniqueness, ownership and privacy", async () => {
    const { error: insertError } = await memberA.client
      .from("ratings")
      .insert({ film_id: filmId, user_id: memberA.id, score: 4.5 });
    expect(insertError).toBeNull();

    const { error: duplicate } = await memberA.client
      .from("ratings")
      .insert({ film_id: filmId, user_id: memberA.id, score: 5 });
    expect(duplicate).not.toBeNull();

    const { error: spoofedUser } = await memberB.client
      .from("ratings")
      .insert({ film_id: filmId, user_id: memberA.id, score: 3 });
    expect(spoofedUser).not.toBeNull();

    const { error: anonInsert } = await anon
      .from("ratings")
      .insert({ film_id: filmId, user_id: memberA.id, score: 3 });
    expect(anonInsert).not.toBeNull();

    // Invalid ranges, increments, both-target and no-target rows are refused.
    for (const badScore of [-0.5, 5.5, 4.3, 2.25, 99]) {
      const { error } = await memberB.client
        .from("ratings")
        .insert({ film_id: filmId, user_id: memberB.id, score: badScore });
      expect(error, `score ${badScore} should be rejected`).not.toBeNull();
    }
    const { error: bothTargets } = await memberB.client
      .from("ratings")
      .insert({ film_id: filmId, series_id: seriesId, user_id: memberB.id, score: 4 });
    expect(bothTargets).not.toBeNull();
    const { error: noTarget } = await memberB.client
      .from("ratings")
      .insert({ user_id: memberB.id, score: 4 });
    expect(noTarget).not.toBeNull();

    // Raw rows stay private to the rater/owner; other members and anon see none.
    const { data: otherView } = await memberB.client.from("ratings").select("id, score").eq("film_id", filmId);
    expect(otherView ?? []).toHaveLength(0);
    const { data: anonView } = await anon.from("ratings").select("id").eq("film_id", filmId);
    expect(anonView ?? []).toHaveLength(0);
    const { data: ownView } = await memberA.client.from("ratings").select("score").eq("film_id", filmId);
    expect(ownView).toHaveLength(1);
    expect(numeric(ownView?.[0]?.score)).toBe(4.5);

    const { data: otherUpdate } = await memberB.client
      .from("ratings")
      .update({ score: 1 })
      .eq("film_id", filmId)
      .select("id");
    expect(otherUpdate ?? []).toHaveLength(0);
    const { data: otherDelete } = await memberB.client.from("ratings").delete().eq("film_id", filmId).select("id");
    expect(otherDelete ?? []).toHaveLength(0);

    // Members cannot move a rating to another work or another user.
    const { error: retarget } = await memberA.client
      .from("ratings")
      .update({ film_id: draftFilmId })
      .eq("film_id", filmId)
      .eq("user_id", memberA.id);
    expect(retarget).not.toBeNull();
    const { error: impersonate } = await memberA.client
      .from("ratings")
      .update({ user_id: memberB.id })
      .eq("film_id", filmId)
      .eq("user_id", memberA.id);
    expect(impersonate).not.toBeNull();

    // Zero is an explicit valid rating and can be changed to another half-star.
    const { data: zeroUpdate, error: zeroError } = await memberA.client
      .from("ratings")
      .update({ score: 0 })
      .eq("film_id", filmId)
      .eq("user_id", memberA.id)
      .select("score");
    expect(zeroError).toBeNull();
    expect(numeric(zeroUpdate?.[0]?.score)).toBe(0);
    const { data: halfUpdate, error: halfError } = await memberA.client
      .from("ratings")
      .update({ score: 4.5 })
      .eq("film_id", filmId)
      .eq("user_id", memberA.id)
      .select("score");
    expect(halfError).toBeNull();
    expect(numeric(halfUpdate?.[0]?.score)).toBe(4.5);

    const { error: badUpdate } = await memberA.client
      .from("ratings")
      .update({ score: 4.3 })
      .eq("film_id", filmId)
      .eq("user_id", memberA.id);
    expect(badUpdate).not.toBeNull();
  });

  it("series ratings use explicit zero, enforce uniqueness and hide unpublished series", async () => {
    const { error: zeroInsert } = await memberA.client
      .from("ratings")
      .insert({ series_id: seriesId, user_id: memberA.id, score: 0 });
    expect(zeroInsert).toBeNull();

    // Count > 0 with a zero average is rated zero, not "Not yet rated".
    expect(await seriesSummary(anon)).toMatchObject({ rating_average: 0, rating_count: 1 });
    const zeroRpc = await summaryRpc(anon, "series", seriesId);
    expect(zeroRpc).toHaveLength(1);
    expect(zeroRpc[0]).toMatchObject({ rating_count: 1 });
    expect(numeric(zeroRpc[0].rating_average)).toBe(0);

    const { error: duplicate } = await memberA.client
      .from("ratings")
      .insert({ series_id: seriesId, user_id: memberA.id, score: 4 });
    expect(duplicate).not.toBeNull();
    const { error: spoof } = await memberB.client
      .from("ratings")
      .insert({ series_id: seriesId, user_id: memberA.id, score: 4 });
    expect(spoof).not.toBeNull();
    const { error: invalidIncrement } = await memberB.client
      .from("ratings")
      .insert({ series_id: seriesId, user_id: memberB.id, score: 3.3 });
    expect(invalidIncrement).not.toBeNull();

    const { error: secondRating } = await memberB.client
      .from("ratings")
      .insert({ series_id: seriesId, user_id: memberB.id, score: 4.5 });
    expect(secondRating).toBeNull();
    const { data: otherView } = await memberB.client.from("ratings").select("series_id, score").eq("series_id", seriesId);
    expect(otherView).toHaveLength(1);
    expect(numeric(otherView?.[0]?.score)).toBe(4.5);
    const { data: anonRaw } = await anon.from("ratings").select("id").eq("series_id", seriesId);
    expect(anonRaw ?? []).toHaveLength(0);

    // Average is computed and rounded to one decimal server-side: (0 + 4.5) / 2 = 2.25 -> 2.3.
    expect(await seriesSummary(memberB.client)).toMatchObject({ rating_average: 2.3, rating_count: 2 });
    const rpc = await summaryRpc(memberB.client, "series", seriesId);
    expect(numeric(rpc[0]?.rating_average)).toBe(2.3);

    // Unpublishing the series hides it and blocks new ratings/updates while keeping raw rows intact.
    const { error: unpublishError } = await moderator.client.rpc("set_series_publication", {
      p_series_id: seriesId,
      p_publish: false,
      p_poster_public_path: null,
      p_backdrop_public_path: null,
      p_episode_thumbs: {},
    });
    expect(unpublishError).toBeNull();
    expect(await seriesSummary(anon)).toBeNull();
    expect(await summaryRpc(anon, "series", seriesId)).toHaveLength(0);

    const { error: unpublishedInsert } = await memberC.client
      .from("ratings")
      .insert({ series_id: seriesId, user_id: memberC.id, score: 3 });
    expect(unpublishedInsert).not.toBeNull();
    const { error: unpublishedUpdate } = await memberA.client
      .from("ratings")
      .update({ score: 1 })
      .eq("series_id", seriesId)
      .eq("user_id", memberA.id);
    expect(unpublishedUpdate).not.toBeNull();
    const { data: rawAfterUnpublish } = await admin
      .from("ratings")
      .select("user_id, score")
      .eq("series_id", seriesId);
    expect(rawAfterUnpublish).toHaveLength(2);
    expect(numeric(rawAfterUnpublish?.find((row) => row.user_id === memberA.id)?.score)).toBe(0);

    // Republishing restores the summary from the preserved ratings.
    const { error: republishError } = await moderator.client.rpc("set_series_publication", {
      p_series_id: seriesId,
      p_publish: true,
      p_poster_public_path: `${seriesId}/poster.png`,
      p_backdrop_public_path: null,
      p_episode_thumbs: { [seriesEpisodeId]: `${seriesEpisodeId}/thumb.png` },
    });
    expect(republishError).toBeNull();
    const restored = await seriesSummary(anon);
    expect(restored, "series should be visible again after republish").not.toBeNull();
    expect(restored).toMatchObject({ rating_average: 2.3, rating_count: 2 });
  });

  it("film aggregates are computed server-side and exposed without individual ratings", async () => {
    const { error: ratingB } = await memberB.client
      .from("ratings")
      .insert({ film_id: filmId, user_id: memberB.id, score: 5 });
    expect(ratingB).toBeNull();
    const { error: ratingMod } = await moderator.client
      .from("ratings")
      .insert({ film_id: filmId, user_id: moderator.id, score: 4.5 });
    expect(ratingMod).toBeNull();

    // (4.5 + 5 + 4.5) / 3 = 4.666... -> rounded to 4.7 server-side.
    for (const client of [anon, memberA.client, memberC.client]) {
      expect(await filmSummary(client)).toMatchObject({ rating_average: 4.7, rating_count: 3 });
      const rows = await summaryRpc(client, "film", filmId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ rating_count: 3 });
      expect(numeric(rows[0].rating_average)).toBe(4.7);
      expect(Object.keys(rows[0]).sort()).toEqual(["rating_average", "rating_count"]);
    }

    // Public view rows contain only aggregate columns, never raw rater identity.
    const { data: publicRow } = await anon
      .from("published_films")
      .select("*")
      .eq("id", filmId)
      .single();
    expect(publicRow).toBeTruthy();
    expect(Object.keys(publicRow ?? {})).not.toContain("user_id");
    expect(Object.keys(publicRow ?? {})).not.toContain("rating_user_id");

    // Individual rows remain owner/staff only.
    const { data: memberCRaw } = await memberC.client.from("ratings").select("id").eq("film_id", filmId);
    expect(memberCRaw ?? []).toHaveLength(0);
    const { data: anonRaw } = await anon.from("ratings").select("id").eq("film_id", filmId);
    expect(anonRaw ?? []).toHaveLength(0);
    const { data: staffRaw } = await moderator.client.from("ratings").select("id").eq("film_id", filmId);
    expect(staffRaw).toHaveLength(3);
  });

  it("concurrent duplicate submissions stay unique and updates/removals keep aggregates accurate", async () => {
    const [first, second] = await Promise.all([
      memberC.client.from("ratings").insert({ film_id: filmId, user_id: memberC.id, score: 3.5 }),
      memberC.client.from("ratings").insert({ film_id: filmId, user_id: memberC.id, score: 4.5 }),
    ]);
    const successes = [first, second].filter((result) => !result.error);
    const duplicates = [first, second].filter((result) => result.error?.code === "23505");
    expect(successes).toHaveLength(1);
    expect(duplicates).toHaveLength(1);

    const { data: rowsForC } = await admin
      .from("ratings")
      .select("score")
      .eq("film_id", filmId)
      .eq("user_id", memberC.id);
    expect(rowsForC).toHaveLength(1);
    const cScore = numeric(rowsForC?.[0]?.score);

    const { data: allFilmRows } = await admin.from("ratings").select("score").eq("film_id", filmId);
    const expectedCount = (allFilmRows ?? []).length;
    expect(expectedCount).toBe(4);
    const sum = (allFilmRows ?? []).reduce((total, row) => total + numeric(row.score), 0);
    const expectedAverage = Number((Math.round((sum / expectedCount) * 10) / 10).toFixed(1));
    expect(await filmSummary(anon)).toMatchObject({
      rating_average: expectedAverage,
      rating_count: expectedCount,
    });

    // Change to explicit zero and confirm aggregate updates; then remove the rating.
    const { error: updateZero } = await memberC.client
      .from("ratings")
      .update({ score: 0 })
      .eq("film_id", filmId)
      .eq("user_id", memberC.id);
    expect(updateZero).toBeNull();
    const rowsAfterZero = await admin.from("ratings").select("score").eq("film_id", filmId);
    const sumAfterZero = (rowsAfterZero.data ?? []).reduce((total, row) => total + numeric(row.score), 0);
    const expectedZeroAverage = Number((Math.round((sumAfterZero / expectedCount) * 10) / 10).toFixed(1));
    expect(await filmSummary(anon)).toMatchObject({
      rating_average: expectedZeroAverage,
      rating_count: expectedCount,
    });
    expect(cScore).toBeGreaterThan(0);

    const { error: removeError } = await memberC.client
      .from("ratings")
      .delete()
      .eq("film_id", filmId)
      .eq("user_id", memberC.id);
    expect(removeError).toBeNull();
    expect(await filmSummary(anon)).toMatchObject({ rating_average: 4.7, rating_count: 3 });
  });

  it("unpublishing a film hides its rating summary and blocks new or changed ratings until republished", async () => {
    const { error: unpublishError } = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: false,
      p_poster_public_path: null,
      p_media_public: {},
    });
    expect(unpublishError).toBeNull();

    expect(await filmSummary(anon)).toBeNull();
    expect(await summaryRpc(anon, "film", filmId)).toHaveLength(0);
    const { error: insertWhileHidden } = await memberC.client
      .from("ratings")
      .insert({ film_id: filmId, user_id: memberC.id, score: 2 });
    expect(insertWhileHidden).not.toBeNull();
    const { error: updateWhileHidden } = await memberA.client
      .from("ratings")
      .update({ score: 1 })
      .eq("film_id", filmId)
      .eq("user_id", memberA.id);
    expect(updateWhileHidden).not.toBeNull();
    const { data: keptRows } = await admin.from("ratings").select("id").eq("film_id", filmId);
    expect(keptRows).toHaveLength(3);

    const { error: republishError } = await moderator.client.rpc("set_film_publication", {
      p_film_id: filmId,
      p_publish: true,
      p_poster_public_path: `${filmId}/poster.png`,
      p_media_public: {},
    });
    expect(republishError).toBeNull();
    expect(await filmSummary(anon)).toMatchObject({ rating_average: 4.7, rating_count: 3 });

    // Owner removal updates the aggregate and leaves other members' ratings intact.
    const { error: deleteOwn } = await memberA.client
      .from("ratings")
      .delete()
      .eq("film_id", filmId)
      .eq("user_id", memberA.id);
    expect(deleteOwn).toBeNull();
    // Remaining: 5 and 4.5 -> 4.75, rounded to one decimal = 4.8.
    expect(await filmSummary(anon)).toMatchObject({ rating_average: 4.8, rating_count: 2 });
  });

  it("deleting an account, film or series cascades ratings without leaving orphan aggregate rows", async () => {
    const { error: deleterRating } = await deleter.client
      .from("ratings")
      .insert({ film_id: filmId, user_id: deleter.id, score: 2 });
    expect(deleterRating).toBeNull();
    expect(await filmSummary(anon)).toMatchObject({ rating_count: 3 });

    const { error: deleteUserError } = await admin.auth.admin.deleteUser(deleter.id);
    expect(deleteUserError).toBeNull();
    const { data: afterUserDelete } = await admin.from("ratings").select("id").eq("user_id", deleter.id);
    expect(afterUserDelete ?? []).toHaveLength(0);
    expect(await filmSummary(anon)).toMatchObject({ rating_average: 4.8, rating_count: 2 });

    // Film deletion cascades its ratings and removes the public view row.
    const { error: deleteFilmError } = await admin.from("films").delete().eq("id", filmId);
    expect(deleteFilmError).toBeNull();
    const { data: filmRatingsLeft } = await admin.from("ratings").select("id").eq("film_id", filmId);
    expect(filmRatingsLeft ?? []).toHaveLength(0);
    expect(await filmSummary(anon)).toBeNull();

    // Series deletion cascades its ratings too.
    const { error: deleteSeriesError } = await admin.from("series").delete().eq("id", seriesId);
    expect(deleteSeriesError).toBeNull();
    const { data: seriesRatingsLeft } = await admin.from("ratings").select("id").eq("series_id", seriesId);
    expect(seriesRatingsLeft ?? []).toHaveLength(0);
    expect(await seriesSummary(anon)).toBeNull();
    expect(await summaryRpc(anon, "series", seriesId)).toHaveLength(0);

    const deleterIndex = createdUserIds.indexOf(deleter.id);
    if (deleterIndex >= 0) createdUserIds.splice(deleterIndex, 1);
  });
});

import { randomUUID } from "node:crypto";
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

function numeric(value: unknown): number {
  return Number(value);
}

function dateMs(value: unknown): number {
  return new Date(String(value)).getTime();
}

async function createPublishedFilmForTest(args: {
  admin: SupabaseClient;
  filmmaker: TestUser;
  moderator: TestUser;
  genreId: string;
  title: string;
}): Promise<{ id: string; slug: string }> {
  const { admin, filmmaker, moderator, genreId, title } = args;
  const stamp = randomUUID().slice(0, 8);
  const { data: film, error: insertError } = await filmmaker.client
    .from("films")
    .insert({
      owner_id: filmmaker.id,
      title,
      synopsis: "A complete synopsis used to verify administrator viewer management with real published content.",
      release_year: 2026,
      runtime_minutes: 12,
      country: "Testland",
      language: "English",
      primary_genre_id: genreId,
      poster_path: `${filmmaker.id}/viewers-${stamp}/poster.png`,
      is_original_work: true,
      has_artwork_permission: true,
      ai_visual_use: "none",
      viewing_url: "https://video.example/viewers-test.mp4",
    })
    .select("id")
    .single();
  if (insertError || !film?.id) throw new Error(`film insert failed: ${insertError?.message}`);
  const filmId = film.id as string;

  const genreInsert = await filmmaker.client
    .from("film_genres")
    .insert({ film_id: filmId, genre_id: genreId });
  if (genreInsert.error) throw new Error(`film genre insert failed: ${genreInsert.error.message}`);
  const creditInsert = await filmmaker.client.from("credits").insert({
    film_id: filmId,
    person_name: "Viewer Test Director",
    credit_type: "director",
    display_order: 0,
  });
  if (creditInsert.error) throw new Error(`film credit insert failed: ${creditInsert.error.message}`);

  await authorizeFilmForTest(filmmaker.client, filmId);
  const submit = await filmmaker.client.rpc("submit_film_for_review", {
    p_film_id: filmId,
    p_guidelines_confirmed: true,
  });
  if (submit.error) throw new Error(`film submit failed: ${submit.error.message}`);
  const moderate = await moderator.client.rpc("moderate_film", {
    p_film_id: filmId,
    p_decision: "approved",
    p_private_notes: "Viewer test film approval.",
    p_filmmaker_feedback: "Approved for viewer admin testing.",
    p_reason: null,
  });
  if (moderate.error) throw new Error(`film approval failed: ${moderate.error.message}`);
  const publish = await moderator.client.rpc("set_film_publication", {
    p_film_id: filmId,
    p_publish: true,
    p_poster_public_path: `${filmId}/poster.png`,
    p_media_public: {},
  });
  if (publish.error) throw new Error(`film publish failed: ${publish.error.message}`);

  const { data: published, error: slugError } = await admin
    .from("films")
    .select("slug")
    .eq("id", filmId)
    .single();
  if (slugError || !published?.slug) throw new Error(`film slug lookup failed: ${slugError?.message}`);
  return { id: filmId, slug: published.slug as string };
}

interface DirectoryItem {
  id: string;
  username: string;
  display_name: string;
  email: string | null;
  created_at: string;
  account_status: "active" | "unverified" | "suspended";
  last_sign_in_at: string | null;
}

interface DirectoryPayload {
  items: DirectoryItem[];
  total: number;
  page: number;
  page_size: number;
}

describe("Admin viewers RPCs, classification and security", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let adminUser: TestUser;
  let moderator: TestUser;
  let filmmaker: TestUser;
  let viewerA: TestUser;
  let viewerB: TestUser;
  let viewerSuspended: TestUser;
  let viewerUnverified: { id: string; email: string };
  let multiRoleMember: TestUser;
  const createdUserIds: string[] = [];
  const prefix = `vw${Date.now().toString(36)}`;
  let filmId = "";
  let filmSlug = "";

  async function directViewerStats() {
    const [profilesRes, filmmakerRes] = await Promise.all([
      admin.from("profiles").select("id, role, created_at"),
      admin.from("filmmaker_profiles").select("user_id"),
    ]);
    expect(profilesRes.error).toBeNull();
    expect(filmmakerRes.error).toBeNull();
    const filmmakerIds = new Set(
      ((filmmakerRes.data ?? []) as Array<{ user_id: string }>).map((row) => row.user_id),
    );
    const viewers = (
      (profilesRes.data ?? []) as Array<{ id: string; role: string; created_at: string }>
    ).filter((row) => row.role === "member" && !filmmakerIds.has(row.id));
    const now = Date.now();
    return {
      total: viewers.length,
      new7d: viewers.filter((row) => now - new Date(row.created_at).getTime() <= 7 * 86400000).length,
      new30d: viewers.filter((row) => now - new Date(row.created_at).getTime() <= 30 * 86400000).length,
    };
  }

  async function measuredStats() {
    // Compare against the live table count, retrying once if another test
    // process created/removed an account between the two reads.
    let expected = await directViewerStats();
    let actual = await stats(adminUser.client);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (
        actual.total === expected.total &&
        actual.new7d === expected.new7d &&
        actual.new30d === expected.new30d
      ) {
        return { actual, expected };
      }
      expected = await directViewerStats();
      actual = await stats(adminUser.client);
    }
    return { actual, expected };
  }

  async function stats(client: SupabaseClient) {
    const { data, error } = await client.rpc("admin_viewer_stats");
    expect(error).toBeNull();
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
    return {
      total: numeric(row?.total_viewers),
      new7d: numeric(row?.new_viewers_7d),
      new30d: numeric(row?.new_viewers_30d),
    };
  }

  async function list(client: SupabaseClient, args: {
    search?: string | null;
    status?: string;
    sort?: string;
    page?: number;
    pageSize?: number;
  }) {
    const { data, error } = await client.rpc("admin_list_viewers", {
      p_search: args.search ?? null,
      p_status: args.status ?? "all",
      p_sort: args.sort ?? "newest",
      p_page: args.page ?? 1,
      p_page_size: args.pageSize ?? 25,
    });
    expect(error).toBeNull();
    return data as DirectoryPayload;
  }

  async function detail(client: SupabaseClient, id: string) {
    const { data, error } = await client.rpc("admin_get_viewer", { p_user_id: id });
    expect(error).toBeNull();
    return data as Record<string, unknown> | null;
  }

  async function profileUsername(userId: string) {
    const { data, error } = await admin.from("profiles").select("username").eq("id", userId).single();
    expect(error).toBeNull();
    return data?.username as string;
  }

  beforeAll(async () => {
    admin = createAdminClient();
    anon = createAnonClient();

    adminUser = await createTestUser(admin, `${prefix}admin`, "admin");
    createdUserIds.push(adminUser.id);

    moderator = await createTestUser(admin, `${prefix}mod`, "moderator");
    filmmaker = await createTestUser(admin, `${prefix}film`, "filmmaker");
    viewerA = await createTestUser(admin, `${prefix}viewa`, "member");
    viewerB = await createTestUser(admin, `${prefix}viewb`, "member");
    viewerSuspended = await createTestUser(admin, `${prefix}views`, "member");
    multiRoleMember = await createTestUser(admin, `${prefix}multirole`, "member");
    createdUserIds.push(
      moderator.id,
      filmmaker.id,
      viewerA.id,
      viewerB.id,
      viewerSuspended.id,
      multiRoleMember.id,
    );

    // Active filmmaker status is also stored in filmmaker_profiles; cover both
    // the filmmaker role and the separate profile row.
    const filmmakerProfile = await admin.from("filmmaker_profiles").insert({
      user_id: filmmaker.id,
      professional_name: "Test Viewer Filmmaker",
      biography: "Active filmmaker profile used for viewer classification tests.",
    });
    expect(filmmakerProfile.error).toBeNull();

    // Multi-role edge case: member role still has a filmmaker profile row.
    // The insert trigger promotes to filmmaker, so set the role back to member
    // directly (service role) to reproduce the mixed-privilege state.
    const multiProfile = await admin.from("filmmaker_profiles").insert({
      user_id: multiRoleMember.id,
      professional_name: "Test Multi Role Member",
      biography: "Has a filmmaker profile even though the role was reset to member.",
    });
    expect(multiProfile.error).toBeNull();
    const resetRole = await admin.from("profiles").update({ role: "member" }).eq("id", multiRoleMember.id);
    expect(resetRole.error).toBeNull();

    // Suspended Auth account.
    const ban = await admin.auth.admin.updateUserById(viewerSuspended.id, { ban_duration: "1h" });
    expect(ban.error).toBeNull();

    // Unverified email account (profile row is created by the auth trigger).
    const unverifiedEmail = `test_${prefix}unverified@indiesociety.test`;
    const unverified = await admin.auth.admin.createUser({
      email: unverifiedEmail,
      password: "Test-passw0rd!",
      email_confirm: false,
      user_metadata: { display_name: `Test ${prefix}unverified` },
    });
    expect(unverified.error).toBeNull();
    if (!unverified.data.user) throw new Error("unverified viewer setup failed");
    viewerUnverified = { id: unverified.data.user.id, email: unverifiedEmail };
    createdUserIds.push(viewerUnverified.id);
    await admin
      .from("profiles")
      .update({ email_notifications_enabled: false })
      .eq("id", viewerUnverified.id);
  });

  afterAll(async () => {
    if (admin) {
      await cleanupTestUsers(admin, createdUserIds);
    }
  });

  it("returns viewer overview statistics that exclude staff, filmmakers and multi-role accounts", async () => {
    const { actual, expected } = await measuredStats();
    expect(actual).toEqual(expected);
    expect(actual.total).toBeGreaterThanOrEqual(4);

    // The four newly created ordinary viewers are all included in the count.
    const created = await list(adminUser.client, { search: prefix, pageSize: 100 });
    expect(created.total).toBe(4);
    expect(actual.total).toBeGreaterThanOrEqual(created.total);

    // None of the privileged/mixed accounts count as viewers.
    for (const account of [adminUser, moderator, filmmaker, multiRoleMember]) {
      const row = await list(adminUser.client, { search: account.email });
      expect(row.total, `${account.email} must not be classified as a viewer`).toBe(0);
    }
    const unverified = await list(adminUser.client, { search: viewerUnverified.email });
    expect(unverified.total).toBe(1);
    expect(unverified.items[0]?.account_status).toBe("unverified");
  });

  it("restricts every viewer RPC to administrators only", async () => {
    for (const client of [anon, viewerA.client, moderator.client, filmmaker.client]) {
      const statsRes = await client.rpc("admin_viewer_stats");
      expect(statsRes.error).not.toBeNull();

      const listRes = await client.rpc("admin_list_viewers", {
        p_search: null,
        p_status: "all",
        p_sort: "newest",
        p_page: 1,
        p_page_size: 25,
      });
      expect(listRes.error).not.toBeNull();
      expect(listRes.data).toBeNull();

      const detailRes = await client.rpc("admin_get_viewer", { p_user_id: viewerA.id });
      expect(detailRes.error).not.toBeNull();
      expect(detailRes.data).toBeNull();
    }
  });

  it("supports search by username, display name and email plus status filters", async () => {
    const username = await profileUsername(viewerA.id);

    const byEmail = await list(adminUser.client, { search: viewerA.email });
    expect(byEmail.total).toBe(1);
    expect(byEmail.items[0]).toMatchObject({
      id: viewerA.id,
      email: viewerA.email,
      username,
      account_status: "active",
    });
    expect(byEmail.items[0]?.last_sign_in_at).toBeTruthy();

    const byUsername = await list(adminUser.client, { search: `@${username}` });
    expect(byUsername.items.map((item) => item.id)).toContain(viewerA.id);
    expect(byUsername.items.every((item) => item.id === viewerA.id)).toBe(true);

    const displayName = `Test ${prefix}viewb`;
    const byDisplayName = await list(adminUser.client, { search: displayName });
    expect(byDisplayName.items.map((item) => item.id)).toContain(viewerB.id);

    const allMatching = await list(adminUser.client, { search: prefix, pageSize: 100 });
    expect(allMatching.total).toBe(4);
    const ids = new Set(allMatching.items.map((item) => item.id));
    expect(ids).toEqual(new Set([viewerA.id, viewerB.id, viewerSuspended.id, viewerUnverified.id]));

    const active = await list(adminUser.client, { search: prefix, status: "active" });
    expect(new Set(active.items.map((item) => item.id))).toEqual(new Set([viewerA.id, viewerB.id]));

    const unverified = await list(adminUser.client, { search: prefix, status: "unverified" });
    expect(unverified.items.map((item) => item.id)).toEqual([viewerUnverified.id]);

    const suspended = await list(adminUser.client, { search: prefix, status: "suspended" });
    expect(suspended.items.map((item) => item.id)).toEqual([viewerSuspended.id]);

    expect((await list(adminUser.client, { search: `${prefix}-no-match` })).total).toBe(0);
  });

  it("sorts newest/oldest and paginates server-side", async () => {
    const newest = await list(adminUser.client, { search: prefix, sort: "newest", pageSize: 100 });
    const oldest = await list(adminUser.client, { search: prefix, sort: "oldest", pageSize: 100 });

    expect(newest.total).toBe(4);
    expect(oldest.total).toBe(4);
    const newestTimes = newest.items.map((item) => dateMs(item.created_at));
    const oldestTimes = oldest.items.map((item) => dateMs(item.created_at));
    expect(newestTimes).toEqual([...newestTimes].sort((a, b) => b - a));
    expect(oldestTimes).toEqual([...oldestTimes].sort((a, b) => a - b));
    expect(new Set(newest.items.map((item) => item.id))).toEqual(new Set(oldest.items.map((item) => item.id)));

    const page1 = await list(adminUser.client, { search: prefix, sort: "newest", page: 1, pageSize: 2 });
    const page2 = await list(adminUser.client, { search: prefix, sort: "newest", page: 2, pageSize: 2 });
    expect(page1.total).toBe(4);
    expect(page2.total).toBe(4);
    expect(page1.items).toHaveLength(2);
    expect(page2.items).toHaveLength(2);
    const combined = [...page1.items, ...page2.items].map((item) => item.id);
    expect(combined).toEqual(newest.items.map((item) => item.id));
    expect(new Set(combined).size).toBe(4);

    // Unknown filters fall back safely rather than erroring.
    const fallback = await list(adminUser.client, { search: prefix, status: "bogus", sort: "bogus" });
    expect(fallback.total).toBe(4);
  });

  it("returns accurate detail metrics and recent activity without sensitive fields", async () => {
    const genre = await admin.from("genres").select("id").eq("slug", "drama").single();
    expect(genre.error).toBeNull();
    const createdFilm = await createPublishedFilmForTest({
      admin,
      filmmaker,
      moderator,
      genreId: genre.data!.id as string,
      title: `Viewer Admin Test Film ${prefix}`,
    });
    filmId = createdFilm.id;
    filmSlug = createdFilm.slug;

    const rating = await viewerA.client
      .from("ratings")
      .insert({ film_id: filmId, user_id: viewerA.id, score: 4.5 });
    expect(rating.error).toBeNull();
    const favorite = await viewerA.client
      .from("user_favorites")
      .insert({ film_id: filmId, user_id: viewerA.id });
    expect(favorite.error).toBeNull();
    const report = await viewerA.client.from("reports").insert({
      target_type: "film",
      target_id: filmId,
      reporter_id: viewerA.id,
      reason: "misleading",
      details: "Reported details for the administrator viewer detail test.",
    });
    expect(report.error).toBeNull();

    const empty = await detail(adminUser.client, viewerB.id);
    expect(empty).not.toBeNull();
    expect(empty).toMatchObject({
      id: viewerB.id,
      email: viewerB.email,
      account_status: "active",
      counts: { films_rated: 0, watchlist_films: 0, reports_submitted: 0 },
      recent_ratings: [],
      recent_watchlist: [],
      recent_reports: [],
    });

    const populated = await detail(adminUser.client, viewerA.id);
    expect(populated).not.toBeNull();
    expect(populated).toMatchObject({
      id: viewerA.id,
      email: viewerA.email,
      account_status: "active",
      counts: { films_rated: 1, watchlist_films: 1, reports_submitted: 1 },
    });
    const ratings = populated!.recent_ratings as Array<Record<string, unknown>>;
    expect(ratings).toHaveLength(1);
    expect(ratings[0]).toMatchObject({
      film_id: filmId,
      title: `Viewer Admin Test Film ${prefix}`,
      slug: filmSlug,
      is_public: true,
    });
    expect(Number(ratings[0]?.score)).toBe(4.5);
    const watchlist = populated!.recent_watchlist as Array<Record<string, unknown>>;
    expect(watchlist[0]).toMatchObject({ film_id: filmId, slug: filmSlug, is_public: true });
    const reports = populated!.recent_reports as Array<Record<string, unknown>>;
    expect(reports[0]).toMatchObject({
      target_type: "film",
      target_id: filmId,
      target_label: `Viewer Admin Test Film ${prefix}`,
      reason: "misleading",
      status: "open",
    });

    const serialized = JSON.stringify(populated);
    expect(serialized).not.toContain("password");
    expect(serialized).not.toContain("encrypted");
    expect(serialized).not.toContain("service_role");

    // Non-viewers (staff, filmmakers, mixed-role members) are not exposed.
    for (const nonViewerId of [adminUser.id, moderator.id, filmmaker.id, multiRoleMember.id]) {
      expect(await detail(adminUser.client, nonViewerId)).toBeNull();
    }
  });

  it("updates classification when a viewer becomes a filmmaker and back again", async () => {
    const promote = await admin.from("filmmaker_profiles").insert({
      user_id: viewerB.id,
      professional_name: "Test Promoted Viewer",
      biography: "Promoted from viewer to filmmaker during classification test.",
    });
    expect(promote.error).toBeNull();

    const roleAfterPromote = await admin.from("profiles").select("role").eq("id", viewerB.id).single();
    expect(roleAfterPromote.data?.role).toBe("filmmaker");
    expect((await list(adminUser.client, { search: viewerB.email })).total).toBe(0);
    expect(await detail(adminUser.client, viewerB.id)).toBeNull();
    const promoted = await measuredStats();
    expect(promoted.actual).toEqual(promoted.expected);

    // Demoting/removing the filmmaker profile returns the same account (same id,
    // no duplicate account) to the viewer directory.
    const demote = await admin.from("filmmaker_profiles").delete().eq("user_id", viewerB.id);
    expect(demote.error).toBeNull();
    const roleAfterDemote = await admin.from("profiles").select("role").eq("id", viewerB.id).single();
    expect(roleAfterDemote.data?.role).toBe("member");
    const restored = await list(adminUser.client, { search: viewerB.email });
    expect(restored.total).toBe(1);
    expect(restored.items[0]?.id).toBe(viewerB.id);
    expect(await detail(adminUser.client, viewerB.id)).not.toBeNull();
    const restoredStats = await measuredStats();
    expect(restoredStats.actual).toEqual(restoredStats.expected);
  });
});

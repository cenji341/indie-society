import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  DEV_SUPABASE_PROJECT_REF,
  PRODUCTION_SITE_HOSTS,
  PRODUCTION_SUPABASE_PROJECT_REF,
  extractSupabaseProjectRef,
} from "../../lib/config/environment";

const TEST_ENV_FILE = ".env.test.local";

function readTestEnvFile(): Record<string, string> {
  const file = path.resolve(process.cwd(), TEST_ENV_FILE);
  if (!fs.existsSync(file)) {
    throw new Error(`Missing ${TEST_ENV_FILE}. Tests require the isolated test environment (see docs/DEVELOPMENT_WORKFLOW.md).`);
  }
  const fromFile: Record<string, string> = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const idx = line.indexOf("=");
    fromFile[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return fromFile;
}

function assertSafeTestEnv(env: Record<string, string | undefined>): void {
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const ref = extractSupabaseProjectRef(env.SUPABASE_PROJECT_REF) ?? extractSupabaseProjectRef(url);
  const declaredRef = (env.SUPABASE_PROJECT_REF ?? "").trim();
  if (ref === PRODUCTION_SUPABASE_PROJECT_REF || declaredRef === PRODUCTION_SUPABASE_PROJECT_REF) {
    throw new Error(`SAFETY: tests refused to run with the production Supabase project (${PRODUCTION_SUPABASE_PROJECT_REF}).`);
  }
  if (env.RESEND_API_KEY?.trim()) {
    throw new Error("SAFETY: RESEND_API_KEY must not be present in the test environment.");
  }
  let siteHost = "";
  try {
    siteHost = new URL(env.NEXT_PUBLIC_SITE_URL ?? "").hostname.toLowerCase();
  } catch {
    siteHost = "";
  }
  if (siteHost && PRODUCTION_SITE_HOSTS.includes(siteHost)) {
    throw new Error(`SAFETY: tests refused to run with the production site URL (${siteHost}).`);
  }
  if (url) {
    let host = "";
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      throw new Error("SAFETY: NEXT_PUBLIC_SUPABASE_URL in the test environment is not a valid URL.");
    }
    const isLocal = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
    if (!isLocal && ref !== DEV_SUPABASE_PROJECT_REF) {
      throw new Error(`SAFETY: tests may only use the isolated dev Supabase project (${DEV_SUPABASE_PROJECT_REF}) or a local instance; got ${url}.`);
    }
  }
}

/** Loads .env.test.local authoritatively (never .env.local) and verifies it is isolated. */
export function loadEnv(): Record<string, string> {
  const fromFile = readTestEnvFile();
  // Only allow process env values when explicitly running in the test env
  // (run-with-env test). The env file wins over stray shell variables.
  const fromProcess = process.env.APP_ENV === "test" ? (process.env as Record<string, string>) : {};
  const env = { ...fromProcess, ...fromFile, APP_ENV: "test" };
  assertSafeTestEnv(env);
  return env;
}

export function getTestConfig() {
  const env = loadEnv();
  assertSafeTestEnv(env);
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
  if (!url || !publishableKey || !serviceKey) {
    throw new Error(
      "Integration tests require NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in .env.test.local",
    );
  }
  return { url, publishableKey, serviceKey };
}

/** Verifies a Supabase client used for destructive test operations points at the isolated test project. */
export function assertSafeAdminClient(admin: SupabaseClient): void {
  const candidate = admin as unknown as {
    supabaseUrl?: string;
    rest?: { url?: string };
  };
  const rawUrl = candidate.supabaseUrl ?? candidate.rest?.url ?? "";
  const ref = extractSupabaseProjectRef(rawUrl);
  if (!rawUrl || ref === PRODUCTION_SUPABASE_PROJECT_REF) {
    throw new Error("SAFETY: destructive test helper refused a non-test or production Supabase client.");
  }
  if (ref && ref !== DEV_SUPABASE_PROJECT_REF) {
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/i.test(rawUrl);
    if (!isLocal) {
      throw new Error(`SAFETY: destructive test helper refused Supabase project ${ref}.`);
    }
  }
}

export function loadPat(): string | null {
  const env = loadEnv();
  return env.SUPABASE_ACCESS_TOKEN ? env.SUPABASE_ACCESS_TOKEN : null;
}

/**
 * Toggles Supabase Auth email autoconfirm through the Management API.
 * Used only by the E2E harness: the hosted project's built-in email sender is
 * rate limited to 2 messages/hour and cannot deliver to arbitrary test inboxes.
 * The original value (false — email verification required) is always restored.
 */
export async function setAuthAutoconfirm(value: boolean): Promise<void> {
  const env = loadEnv();
  assertSafeTestEnv(env);
  const ref = extractSupabaseProjectRef(env.SUPABASE_PROJECT_REF) ?? extractSupabaseProjectRef(env.NEXT_PUBLIC_SUPABASE_URL);
  if (ref !== DEV_SUPABASE_PROJECT_REF || ref === PRODUCTION_SUPABASE_PROJECT_REF) {
    throw new Error("SAFETY: auth configuration toggling is only permitted for the isolated dev Supabase project.");
  }
  const pat = loadPat();
  if (!pat) throw new Error("SUPABASE_ACCESS_TOKEN is required to toggle auth config for E2E tests.");
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${pat}`, "Content-Type": "application/json" },
    body: JSON.stringify({ mailer_autoconfirm: value }),
  });
  if (!res.ok) throw new Error(`Failed to set mailer_autoconfirm=${value}: ${res.status} ${await res.text()}`);
}

export function createAdminClient(): SupabaseClient {
  const { url, serviceKey } = getTestConfig();
  const client = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  assertSafeAdminClient(client);
  return client;
}

export function createAnonClient(): SupabaseClient {
  const { url, publishableKey } = getTestConfig();
  return createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  username: string;
  client: SupabaseClient;
}

/** Creates a confirmed auth user, sets its role, signs in and returns a user-scoped client. */
export async function createTestUser(
  admin: SupabaseClient,
  label: string,
  role: "member" | "filmmaker" | "moderator" | "admin" = "member",
  options: { emailDomain?: string } = {},
): Promise<TestUser> {
  assertSafeAdminClient(admin);
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e5).toString(36)}`;
  // Default `.test` addresses are blocked from outbox enqueueing by the DB
  // trigger. Outbox-specific DB tests opt into a non-reserved synthetic domain
  // so they can verify queueing without letting production send to test users.
  const emailDomain = options.emailDomain ?? "indiesociety.test";
  const email = `test_${label}_${stamp}@${emailDomain}`;
  const password = "Test-passw0rd!";
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: `Test ${label}` },
  });
  if (error || !data.user) throw new Error(`createUser failed for ${label}: ${error?.message}`);

  const userId = data.user.id;
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("username, role")
    .eq("id", userId)
    .single();
  if (profileError || !profile) throw new Error(`profile lookup failed for ${label}: ${profileError?.message}`);
  if (profile.role !== "member") throw new Error(`new user ${label} should start as member, got ${profile.role}`);

  // Keep test accounts from queueing real outbound email through the production
  // worker/scheduler; tests that exercise the outbox enable it explicitly for
  // the target user. Role-change notifications still appear in-app.
  const { error: prefError } = await admin
    .from("profiles")
    .update({ email_notifications_enabled: false })
    .eq("id", userId);
  if (prefError) throw new Error(`email preference setup failed for ${label}: ${prefError.message}`);

  if (role !== "member") {
    const { error: roleError } = await admin.from("profiles").update({ role }).eq("id", userId);
    if (roleError) throw new Error(`role update failed for ${label}: ${roleError.message}`);
  }

  const client = createAnonClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`sign in failed for ${label}: ${signInError.message}`);

  return { id: userId, email, password, username: profile.username as string, client };
}

/** Removes test users and any storage objects created under their folders / film folders. */
export async function cleanupTestUsers(admin: SupabaseClient, userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  // Hard safety gate: destructive test cleanup may never touch production.
  assertSafeAdminClient(admin);

  const { data: films } = await admin.from("films").select("id").in("owner_id", userIds);
  const filmIds = ((films ?? []) as Array<{ id: string }>).map((film) => film.id);
  const { data: seriesRows } = await admin.from("series").select("id").in("owner_id", userIds);
  const seriesIds = ((seriesRows ?? []) as Array<{ id: string }>).map((series) => series.id);
  const { data: episodeRows } = seriesIds.length > 0
    ? await admin.from("series_episodes").select("id").in("series_id", seriesIds)
    : { data: [] as Array<{ id: string }> };
  const episodeIds = ((episodeRows ?? []) as Array<{ id: string }>).map((episode) => episode.id);

  // Audit rows are append-only/immutable even for service_role; deleting test
  // works/actors nulls their FK references via allowed FK maintenance. Any
  // orphan test audit rows are purged by the documented owner maintenance purge.

  // Phase 2 tables include immutable evidence rows and records without cascade
  // to profiles; remove test-owned distribution, removal and YouTube records.
  if (filmIds.length > 0 || episodeIds.length > 0 || seriesIds.length > 0) {
    const uploadIds = new Set<string>();
    const uploadLookups: Array<[string, string[]]> = [
      ["owner_id", userIds],
      ["film_id", filmIds],
      ["episode_id", episodeIds],
      ["series_id", seriesIds],
    ];
    for (const [column, ids] of uploadLookups) {
      if (ids.length === 0) continue;
      const { data } = await admin.from("youtube_uploads").select("id").in(column, ids);
      for (const row of (data ?? []) as Array<{ id: string }>) uploadIds.add(row.id);
    }
    if (uploadIds.size > 0) {
      const ids = [...uploadIds];
      await admin.from("youtube_publication_events").delete().in("upload_id", ids);
      await admin.from("youtube_uploads").delete().in("id", ids);
    }
    const removalLookups: Array<[string, string[]]> = [
      ["requester_id", userIds],
      ["film_id", filmIds],
      ["episode_id", episodeIds],
      ["series_id", seriesIds],
    ];
    for (const [column, ids] of removalLookups) {
      if (ids.length === 0) continue;
      await admin.from("distribution_removal_requests").delete().in(column, ids);
    }
    const authLookups: Array<[string, string[]]> = [
      ["user_id", userIds],
      ["film_id", filmIds],
      ["episode_id", episodeIds],
      ["series_id", seriesIds],
    ];
    for (const [column, ids] of authLookups) {
      if (ids.length === 0) continue;
      await admin.from("distribution_authorizations").delete().in(column, ids);
    }
  }
  for (const seriesId of seriesIds) {
    const seriesPath = `/admin/series/${seriesId}`;
    const { data: seriesNotifRows } = await admin
      .from("notifications")
      .select("id")
      .contains("metadata", { series_id: seriesId });
    const seriesNotificationIds = ((seriesNotifRows ?? []) as Array<{ id: string }>).map((row) => row.id);
    if (seriesNotificationIds.length > 0) {
      await admin.from("email_outbox").delete().in("notification_id", seriesNotificationIds);
      await admin.from("notifications").delete().in("id", seriesNotificationIds);
    }
    await admin.from("email_outbox").delete().eq("link_path", seriesPath);
    await admin.from("notifications").delete().eq("link_path", seriesPath);
  }
  for (const seriesId of seriesIds) {
    const { data: listed } = await admin.storage.from("series-media").list(seriesId, { limit: 100 });
    const paths = (listed ?? []).map((item) => `${seriesId}/${item.name}`);
    if (paths.length > 0) await admin.storage.from("series-media").remove(paths);
  }
  if (seriesIds.length > 0) {
    await admin.from("series").delete().in("id", seriesIds);
  }

  for (const userId of userIds) {
    for (const bucket of ["avatars", "submission-media"] as const) {
      const { data: listed } = await admin.storage.from(bucket).list(userId, { limit: 100 });
      const paths: string[] = [];
      for (const folder of listed ?? []) {
        if (folder.id === null) {
          const { data: inner } = await admin.storage.from(bucket).list(`${userId}/${folder.name}`, { limit: 100 });
          for (const item of inner ?? []) paths.push(`${userId}/${folder.name}/${item.name}`);
        } else {
          paths.push(`${userId}/${folder.name}`);
        }
      }
      if (paths.length > 0) await admin.storage.from(bucket).remove(paths);
    }
  }

  for (const filmId of filmIds) {
    for (const bucket of ["film-posters", "film-stills"] as const) {
      const { data: listed } = await admin.storage.from(bucket).list(filmId, { limit: 100 });
      const paths = (listed ?? []).map((item) => `${filmId}/${item.name}`);
      if (paths.length > 0) await admin.storage.from(bucket).remove(paths);
    }
  }

  // Clean notifications/outbox rows caused by test films. Staff alerts go to
  // real moderator/admin accounts (including the owner), and notifications are
  // not tied to the film by a foreign key, so remove them explicitly before the
  // film disappears.
  for (const filmId of filmIds) {
    const submissionPath = `/admin/submissions/${filmId}`;
    const { data: notifRows } = await admin
      .from("notifications")
      .select("id")
      .contains("metadata", { film_id: filmId });
    const notificationIds = ((notifRows ?? []) as Array<{ id: string }>).map((row) => row.id);
    if (notificationIds.length > 0) {
      await admin.from("email_outbox").delete().in("notification_id", notificationIds);
      await admin.from("notifications").delete().in("id", notificationIds);
    }
    await admin.from("email_outbox").delete().eq("link_path", submissionPath);
    await admin.from("notifications").delete().eq("link_path", submissionPath);
  }

  if (userIds.length > 0) {
    await admin.from("email_outbox").delete().in("user_id", userIds);
    await admin.from("notifications").delete().in("user_id", userIds);
  }

  // Remove test films first (cascades credits, genres, media, revisions and
  // moderation reviews that otherwise restrict deleting moderator accounts).
  if (filmIds.length > 0) {
    await admin.from("films").delete().in("id", filmIds);
  }
  // Reports without a foreign key to films are removed explicitly.
  await admin.from("reports").delete().in("reporter_id", userIds);
  if (filmIds.length > 0) {
    await admin.from("reports").delete().in("target_id", filmIds);
  }

  for (const userId of userIds) {
    await admin.auth.admin.deleteUser(userId);
  }
}

/** Records the mandatory YouTube distribution acceptance needed for new film submissions. */
export async function authorizeFilmForTest(client: SupabaseClient, filmId: string): Promise<void> {
  const { error } = await client.rpc("record_distribution_authorization", {
    p_work_type: "film",
    p_film_id: filmId,
    p_episode_id: null,
    p_checkbox_1: true,
    p_checkbox_2: true,
    p_rights_declarations: {
      music: true,
      footage: true,
      artwork: true,
      performances: true,
      other_third_party: true,
      notes: "Test authorization evidence only.",
    },
    p_ip_address: null,
    p_user_agent: "vitest",
  });
  if (error) throw new Error(`film authorization setup failed: ${error.message}`);
}

/** Finds and removes any leftover test accounts (emails prefixed e2e_/test_/probe_). */
export async function cleanupOrphanTestUsers(admin: SupabaseClient): Promise<void> {
  assertSafeAdminClient(admin);
  const ids: string[] = [];
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    for (const user of data.users) {
      if (user.email && /^(e2e_|test_|probe_)/i.test(user.email)) ids.push(user.id);
    }
    if (data.users.length < 200) break;
  }
  if (ids.length > 0) await cleanupTestUsers(admin, ids);
}

export const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

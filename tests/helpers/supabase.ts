import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Loads .env.local (used by integration tests and scripts). */
export function loadEnv(): Record<string, string> {
  const file = path.resolve(process.cwd(), ".env.local");
  const fromFile: Record<string, string> = {};
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      if (!line || line.startsWith("#") || !line.includes("=")) continue;
      const idx = line.indexOf("=");
      fromFile[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
  return { ...fromFile, ...(process.env as Record<string, string>) };
}

export function getTestConfig() {
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !publishableKey || !serviceKey) {
    throw new Error(
      "Integration tests require NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in .env.local",
    );
  }
  return { url, publishableKey, serviceKey };
}

export function loadPat(): string | null {
  const env = loadEnv();
  if (env.SUPABASE_ACCESS_TOKEN) return env.SUPABASE_ACCESS_TOKEN;
  const localFile = path.resolve(process.cwd(), ".local", "supabase_pat.txt");
  if (fs.existsSync(localFile)) return fs.readFileSync(localFile, "utf8").trim();
  return null;
}

/**
 * Toggles Supabase Auth email autoconfirm through the Management API.
 * Used only by the E2E harness: the hosted project's built-in email sender is
 * rate limited to 2 messages/hour and cannot deliver to arbitrary test inboxes.
 * The original value (false — email verification required) is always restored.
 */
export async function setAuthAutoconfirm(value: boolean): Promise<void> {
  const env = loadEnv();
  const pat = loadPat();
  if (!pat) throw new Error("SUPABASE_ACCESS_TOKEN is required to toggle auth config for E2E tests.");
  const res = await fetch(`https://api.supabase.com/v1/projects/${env.SUPABASE_PROJECT_REF}/config/auth`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${pat}`, "Content-Type": "application/json" },
    body: JSON.stringify({ mailer_autoconfirm: value }),
  });
  if (!res.ok) throw new Error(`Failed to set mailer_autoconfirm=${value}: ${res.status} ${await res.text()}`);
}

export function createAdminClient(): SupabaseClient {
  const { url, serviceKey } = getTestConfig();
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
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
): Promise<TestUser> {
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e5).toString(36)}`;
  const email = `test_${label}_${stamp}@indiesociety.test`;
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

  const { data: films } = await admin.from("films").select("id").in("owner_id", userIds);
  const filmIds = ((films ?? []) as Array<{ id: string }>).map((film) => film.id);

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

/** Finds and removes any leftover test accounts (emails prefixed e2e_/test_/probe_). */
export async function cleanupOrphanTestUsers(admin: SupabaseClient): Promise<void> {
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

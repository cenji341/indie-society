#!/usr/bin/env node
/**
 * DEV-ONLY fictional demo data. This script REFUSES to run against a hosted
 * Supabase project or any non-local URL. Never run it against production and
 * never copy its output into the hosted database.
 *
 * Intended for a local Supabase stack (`supabase start` → http://127.0.0.1:54321)
 * after migrations and supabase/seed.sql have been applied.
 *
 * Usage:
 *   ALLOW_DEV_SEED=1 pnpm seed:dev
 *
 * It creates one clearly labelled fictional filmmaker and one clearly labelled
 * fictional published film (with original geometric placeholder artwork), then
 * makes that filmmaker the homepage spotlight. Running it again replaces the
 * previous dev samples.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const idx = line.indexOf("=");
    out[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return out;
}

const env = { ...readEnvFile(path.join(root, ".env.local")), ...process.env };
const url = env.NEXT_PUBLIC_SUPABASE_URL || "";
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

let hostname = "";
try {
  hostname = new URL(url).hostname;
} catch {
  fail("NEXT_PUBLIC_SUPABASE_URL is missing or invalid.");
}

const isLocal = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname);
if (!isLocal) {
  fail(
    "Refusing to seed fictional demo data: NEXT_PUBLIC_SUPABASE_URL is not a local address. " +
      "Dev seeds are local-only and must never be inserted into a hosted/production database.",
  );
}
if (env.ALLOW_DEV_SEED !== "1") {
  fail("Set ALLOW_DEV_SEED=1 to confirm you want to write fictional demo data to your LOCAL Supabase instance.");
}
if (!serviceKey) fail("SUPABASE_SERVICE_ROLE_KEY is required (local service key only).");

const DEMO_EMAIL = "dev.filmmaker@indiesociety.test";
const DEMO_PASSWORD = "Dev-passw0rd!";
const DEMO_SLUG = "dev-sample-the-lamplighters-almanac";
const DEMO_FILM_TITLE = "[DEV SAMPLE] The Lamplighter's Almanac";

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const fixtures = path.join(root, "e2e", "fixtures");

async function removeExistingDemo() {
  // Remove any film using the reserved slug (even if owned by a different dev user).
  const { data: oldFilm } = await admin.from("films").select("id").eq("slug", DEMO_SLUG).maybeSingle();
  if (oldFilm?.id) {
    for (const bucket of ["film-posters", "film-stills"]) {
      const { data: listed } = await admin.storage.from(bucket).list(oldFilm.id, { limit: 100 });
      if (listed?.length) await admin.storage.from(bucket).remove(listed.map((item) => `${oldFilm.id}/${item.name}`));
    }
    await admin.from("films").delete().eq("id", oldFilm.id);
  }
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    const existing = data.users.find((user) => user.email?.toLowerCase() === DEMO_EMAIL);
    if (existing) {
      const { data: films } = await admin.from("films").select("id").eq("owner_id", existing.id);
      for (const film of films ?? []) {
        for (const bucket of ["film-posters", "film-stills"]) {
          const { data: listed } = await admin.storage.from(bucket).list(film.id, { limit: 100 });
          if (listed?.length) await admin.storage.from(bucket).remove(listed.map((item) => `${film.id}/${item.name}`));
        }
        await admin.from("films").delete().eq("id", film.id);
      }
      for (const bucket of ["avatars", "submission-media"]) {
        const { data: listed } = await admin.storage.from(bucket).list(existing.id, { limit: 100 });
        const paths = [];
        for (const item of listed ?? []) {
          if (item.id === null) {
            const { data: inner } = await admin.storage.from(bucket).list(`${existing.id}/${item.name}`, { limit: 100 });
            for (const child of inner ?? []) paths.push(`${existing.id}/${item.name}/${child.name}`);
          } else {
            paths.push(`${existing.id}/${item.name}`);
          }
        }
        if (paths.length) await admin.storage.from(bucket).remove(paths);
      }
      await admin.auth.admin.deleteUser(existing.id);
    }
    if (data.users.length < 200) break;
  }
}

async function main() {
  if (!fs.existsSync(path.join(fixtures, "poster.png"))) {
    fail("Missing e2e/fixtures/*.png. Run `node scripts/generate-fixtures.mjs` first.");
  }
  await removeExistingDemo();

  const { data: genres, error: genreError } = await admin.from("genres").select("id, slug");
  if (genreError) fail(`Could not read genres: ${genreError.message}`);
  const drama = genres.find((genre) => genre.slug === "drama");
  const thriller = genres.find((genre) => genre.slug === "thriller");
  const experimental = genres.find((genre) => genre.slug === "experimental");
  if (!drama || !thriller || !experimental) fail("Reference genres missing. Apply supabase/seed.sql to the local database first.");

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: "Mara Vale (Dev Sample)" },
  });
  if (createError || !created.user) fail(`Could not create demo user: ${createError?.message}`);
  const userId = created.user.id;

  const { data: profile } = await admin
    .from("profiles")
    .update({
      display_name: "Mara Vale (Dev Sample)",
      role: "filmmaker",
      bio: "[DEV SAMPLE — fictional filmmaker] A made-up director used only for local development and layout review. Not a real person.",
      location: "Fictional Harbour (Dev Sample)",
      website_url: null,
    })
    .eq("id", userId)
    .select("username")
    .single();

  await admin.from("filmmaker_profiles").insert({
    user_id: userId,
    professional_name: "Mara Vale · Dev Sample Studio",
    biography:
      "[DEV SAMPLE — fictional filmmaker] This profile exists only for local development. The film below is fictional seed content, not a real submission or real independent film.",
    public_location: "Fictional Harbour",
    website_url: null,
  });

  const filmId = crypto.randomUUID();
  const poster = fs.readFileSync(path.join(fixtures, "poster.png"));
  const still1 = fs.readFileSync(path.join(fixtures, "still-1.png"));
  const still2 = fs.readFileSync(path.join(fixtures, "still-2.png"));

  // Private originals (as if uploaded by the filmmaker) and approved public copies.
  const uploads = [
    ["submission-media", `${userId}/${filmId}/poster.png`, poster],
    ["submission-media", `${userId}/${filmId}/still-1.png`, still1],
    ["submission-media", `${userId}/${filmId}/still-2.png`, still2],
    ["film-posters", `${filmId}/poster.png`, poster],
    ["film-stills", `${filmId}/still-1.png`, still1],
    ["film-stills", `${filmId}/still-2.png`, still2],
  ];
  for (const [bucket, objectPath, buffer] of uploads) {
    const { error } = await admin.storage.from(bucket).upload(objectPath, buffer, { contentType: "image/png", upsert: true });
    if (error) fail(`Upload failed for ${bucket}/${objectPath}: ${error.message}`);
  }

  const now = new Date().toISOString();
  const { error: filmError } = await admin.from("films").insert({
    id: filmId,
    owner_id: userId,
    slug: DEMO_SLUG,
    title: DEMO_FILM_TITLE,
    tagline: "A fictional development sample — not a real film.",
    synopsis:
      "[DEV SAMPLE — fictional seed content] A lamplighter catalogues the dreams of a sleeping harbour town in this invented placeholder film. It exists only to exercise the local catalogue, filtering, featured and spotlight layouts. It is not a real submission or a real independent film.",
    release_year: 2025,
    runtime_minutes: 18,
    country: "Fictional Harbour",
    language: "English",
    primary_genre_id: drama.id,
    production_company: "Dev Sample Collective (fictional)",
    release_info: "Local development seed only — never production data.",
    poster_path: `${userId}/${filmId}/poster.png`,
    poster_public_path: `${filmId}/poster.png`,
    is_original_work: true,
    has_artwork_permission: true,
    is_publicly_available: false,
    has_mature_content: false,
    has_graphic_violence: false,
    has_sensitive_subject: false,
    ai_visual_use: "none",
    ai_visual_use_explanation: null,
    ai_policy_version: "2026-12-23.2",
    ai_confirmed_at: now,
    no_ai_visuals_confirmed: true,
    no_ai_policy_version: "2026-12-23.2",
    no_ai_confirmed_at: now,
    creative_process_notes: "Dev sample artwork is original geometric placeholder art generated by scripts/generate-fixtures.mjs (no generative AI).",
    moderation_status: "approved",
    publication_status: "published",
    is_featured: true,
    featured_order: 9,
    submitted_at: now,
    approved_at: now,
    published_at: now,
    guidelines_accepted_at: now,
  });
  if (filmError) fail(`Could not insert demo film: ${filmError.message}`);

  await admin.from("film_genres").insert([
    { film_id: filmId, genre_id: drama.id },
    { film_id: filmId, genre_id: thriller.id },
    { film_id: filmId, genre_id: experimental.id },
  ]);
  await admin.from("credits").insert([
    { film_id: filmId, person_name: "Mara Vale (Dev Sample)", credit_type: "director", display_order: 0, profile_id: userId },
    { film_id: filmId, person_name: "Mara Vale (Dev Sample)", credit_type: "writer", display_order: 0 },
    { film_id: filmId, person_name: "Dev Sample Collective", credit_type: "producer", display_order: 0 },
    { film_id: filmId, person_name: "Fictional Performer One", credit_type: "cast", display_order: 0 },
    { film_id: filmId, person_name: "Fictional Performer Two", credit_type: "cast", display_order: 1 },
  ]);
  await admin.from("film_media").insert([
    {
      film_id: filmId,
      storage_path: `${userId}/${filmId}/still-1.png`,
      public_path: `${filmId}/still-1.png`,
      media_type: "still",
      alt_text: "Abstract dev sample still: red sun over a dark horizon (geometric placeholder art)",
      display_order: 0,
    },
    {
      film_id: filmId,
      storage_path: `${userId}/${filmId}/still-2.png`,
      public_path: `${filmId}/still-2.png`,
      media_type: "still",
      alt_text: "Abstract dev sample still: amber sun and silhouetted figure (geometric placeholder art)",
      display_order: 1,
    },
  ]);
  await admin.from("site_settings").upsert({ key: "featured_filmmaker", value: { user_id: userId } }, { onConflict: "key" });

  console.log("✔ Local dev samples created (fictional, clearly labelled).");
  console.log(`  Filmmaker login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}  (local only)`);
  console.log(`  Profile: /filmmakers/${profile?.username ?? "username"}`);
  console.log(`  Film:    /films/${DEMO_SLUG}`);
  console.log("  Reset/replace by running: ALLOW_DEV_SEED=1 pnpm seed:dev");
}

main().catch((error) => fail(error instanceof Error ? error.message : "Unexpected error"));

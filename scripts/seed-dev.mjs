#!/usr/bin/env node
/**
 * DEVELOPMENT-ONLY synthetic demo data for the isolated Supabase development
 * project (or a local Supabase stack). REFUSES production/unknown projects and
 * requires ALLOW_DEV_SEED=1. Never copies production users or private data.
 *
 * Usage: ALLOW_DEV_SEED=1 pnpm seed:dev
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import {
  DEV_SUPABASE_PROJECT_REF,
  PRODUCTION_SUPABASE_PROJECT_REF,
  ROOT,
  extractSupabaseProjectRef,
  loadEnvironment,
} from "./lib/env.mjs";

const DEMO_PASSWORD = "Dev-passw0rd!";
const fixturesDir = path.join(ROOT, "e2e", "fixtures");

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

let loaded;
try {
  loaded = loadEnvironment("development");
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
const env = loaded.env;
if (env.APP_ENV !== "development") fail("seed:dev must run with APP_ENV=development.");
if (env.ALLOW_DEV_SEED !== "1") {
  fail("Set ALLOW_DEV_SEED=1 to confirm writing synthetic demo data to the isolated development database.");
}
const url = env.NEXT_PUBLIC_SUPABASE_URL || "";
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
if (!url || !serviceKey) fail("Missing development Supabase URL / server-only key.");
const ref = extractSupabaseProjectRef(url);
if (ref === PRODUCTION_SUPABASE_PROJECT_REF) fail("Refusing to seed the production Supabase project.");
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/i.test(url);
if (!isLocal && ref !== DEV_SUPABASE_PROJECT_REF) {
  fail(`Refusing to seed unknown Supabase project "${ref}". Only the isolated dev project (${DEV_SUPABASE_PROJECT_REF}) or local Supabase is allowed.`);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const now = new Date().toISOString();

const USERS = {
  filmmaker: { email: "dev.filmmaker@indiesociety.test", displayName: "Mara Vale (Dev Sample)", role: "filmmaker" },
  seriesmaker: { email: "dev.seriesmaker@indiesociety.test", displayName: "Jonas Reed (Dev Sample)", role: "filmmaker" },
  member: { email: "dev.member@indiesociety.test", displayName: "Alex Brook (Dev Sample)", role: "member" },
  // Non-reserved synthetic domain so the local email catcher can be exercised.
  viewer: { email: "dev.viewer@dev.indiesociety-mail.org", displayName: "Sam River (Dev Sample)", role: "member" },
  moderator: { email: "dev.moderator@indiesociety.test", displayName: "Morgan Lake (Dev Sample)", role: "moderator" },
  admin: { email: "dev.admin@indiesociety.test", displayName: "Robin Hart (Dev Sample)", role: "admin" },
};

async function cleanupSyntheticDevData() {
  const { data: list, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) fail(`Could not list dev users: ${error.message}`);
  const ids = [];
  for (const user of list.users) {
    const email = (user.email || "").toLowerCase();
    if (email.startsWith("dev.") && (email.endsWith("@indiesociety.test") || email.endsWith("@dev.indiesociety-mail.org"))) {
      ids.push(user.id);
    }
  }
  if (ids.length === 0) return;
  const { data: films } = await admin.from("films").select("id").in("owner_id", ids);
  const filmIds = (films || []).map((row) => row.id);
  const { data: seriesRows } = await admin.from("series").select("id").in("owner_id", ids);
  const seriesIds = (seriesRows || []).map((row) => row.id);
  for (const filmId of filmIds) {
    for (const bucket of ["film-posters", "film-stills"]) {
      const { data: listed } = await admin.storage.from(bucket).list(filmId, { limit: 100 });
      if (listed?.length) await admin.storage.from(bucket).remove(listed.map((item) => `${filmId}/${item.name}`));
    }
  }
  for (const seriesId of seriesIds) {
    const { data: listed } = await admin.storage.from("series-media").list(seriesId, { limit: 100 });
    if (listed?.length) await admin.storage.from("series-media").remove(listed.map((item) => `${seriesId}/${item.name}`));
  }
  for (const id of ids) {
    for (const bucket of ["avatars", "submission-media"]) {
      const { data: listed } = await admin.storage.from(bucket).list(id, { limit: 100 });
      const paths = [];
      for (const item of listed || []) {
        if (item.id === null) {
          const { data: inner } = await admin.storage.from(bucket).list(`${id}/${item.name}`, { limit: 100 });
          for (const child of inner || []) paths.push(`${id}/${item.name}/${child.name}`);
        } else {
          paths.push(`${id}/${item.name}`);
        }
      }
      if (paths.length) await admin.storage.from(bucket).remove(paths);
    }
  }
  if (seriesIds.length) await admin.from("series").delete().in("id", seriesIds);
  if (filmIds.length) await admin.from("films").delete().in("id", filmIds);
  await admin.from("notifications").delete().in("user_id", ids);
  await admin.from("email_outbox").delete().in("user_id", ids);
  await admin.from("ratings").delete().in("user_id", ids);
  await admin.from("user_favorites").delete().in("user_id", ids);
  await admin.from("user_series_favorites").delete().in("user_id", ids);
  for (const id of ids) await admin.auth.admin.deleteUser(id);
}

async function createUser(spec, extraProfile = {}, emailEnabled = false) {
  const { data, error } = await admin.auth.admin.createUser({
    email: spec.email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: spec.displayName },
  });
  if (error || !data.user) fail(`Could not create ${spec.email}: ${error?.message}`);
  const id = data.user.id;
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .update({
      display_name: spec.displayName,
      role: spec.role,
      bio: "[DEV SAMPLE — fictional profile] Synthetic account created only for local development and automated testing. Not a real person.",
      location: "Fictional Harbour (Dev Sample)",
      website_url: null,
      email_notifications_enabled: emailEnabled,
      ...extraProfile,
    })
    .eq("id", id)
    .select("username")
    .single();
  if (profileError || !profile) fail(`Could not update profile for ${spec.email}: ${profileError?.message}`);
  return { id, username: profile.username, email: spec.email };
}

async function upload(bucket, objectPath, buffer, contentType = "image/png") {
  const { error } = await admin.storage.from(bucket).upload(objectPath, buffer, { contentType, upsert: true });
  if (error) fail(`Upload failed for ${bucket}/${objectPath}: ${error.message}`);
}

async function main() {
  if (!fs.existsSync(path.join(fixturesDir, "poster.png"))) fail("Missing e2e/fixtures images. Run `pnpm fixtures:generate` first.");
  const poster = fs.readFileSync(path.join(fixturesDir, "poster.png"));
  const still1 = fs.readFileSync(path.join(fixturesDir, "still-1.png"));
  const still2 = fs.readFileSync(path.join(fixturesDir, "still-2.png"));
  await cleanupSyntheticDevData();

  const { data: genres, error: genreError } = await admin.from("genres").select("id, slug");
  if (genreError) fail(`Could not read genres: ${genreError.message}`);
  const genre = (slug) => genres.find((row) => row.slug === slug)?.id;
  const drama = genre("drama");
  const thriller = genre("thriller");
  const experimental = genre("experimental");
  const animation = genre("animation");
  const documentary = genre("documentary");
  const comedy = genre("comedy");
  if (!drama || !thriller || !experimental || !animation || !documentary || !comedy) {
    fail("Reference genres missing. Run `pnpm db:seed` first.");
  }

  const filmmaker = await createUser(USERS.filmmaker);
  const seriesmaker = await createUser(USERS.seriesmaker);
  const member = await createUser(USERS.member);
  const viewer = await createUser(USERS.viewer);
  await createUser(USERS.moderator);
  const adminUser = await createUser(USERS.admin);

  for (const [user, professionalName, bio] of [
    [filmmaker, "Mara Vale · Dev Sample Studio", "[DEV SAMPLE — fictional filmmaker] A made-up director for local development. Not a real person or real filmography."],
    [seriesmaker, "Reed Signal Works (Dev Sample)", "[DEV SAMPLE — fictional filmmaker] Synthetic episodic creator used only to exercise series pages and moderation locally."],
  ]) {
    const { error } = await admin.from("filmmaker_profiles").insert({
      user_id: user.id,
      professional_name: professionalName,
      biography: bio,
      public_location: "Fictional Harbour (Dev Sample)",
      website_url: null,
    });
    if (error) fail(`Filmmaker profile insert failed: ${error.message}`);
  }

  const makeFilm = async ({ owner, slug, title, tagline, synopsis, year, runtime, genreId, extraGenres = [], featured = false, status = "published", ai = "none" }) => {
    const filmId = crypto.randomUUID();
    const bucketPrefix = `${owner.id}/${filmId}`;
    await upload("submission-media", `${bucketPrefix}/poster.png`, poster);
    await upload("submission-media", `${bucketPrefix}/still-1.png`, still1);
    await upload("submission-media", `${bucketPrefix}/still-2.png`, still2);
    await upload("film-posters", `${filmId}/poster.png`, poster);
    await upload("film-stills", `${filmId}/still-1.png`, still1);
    await upload("film-stills", `${filmId}/still-2.png`, still2);
    const published = status === "published";
    const { error: filmError } = await admin.from("films").insert({
      id: filmId,
      owner_id: owner.id,
      slug,
      title,
      tagline,
      synopsis,
      release_year: year,
      runtime_minutes: runtime,
      country: "Fictional Harbour (Dev Sample)",
      language: "English",
      primary_genre_id: genreId,
      production_company: "Dev Sample Collective (fictional)",
      release_info: "Synthetic development seed only — never production data.",
      viewing_url: "https://vimeo.com/76979871",
      trailer_url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
      poster_path: `${bucketPrefix}/poster.png`,
      poster_public_path: `${filmId}/poster.png`,
      is_original_work: true,
      has_artwork_permission: true,
      is_publicly_available: false,
      has_mature_content: false,
      has_graphic_violence: false,
      has_sensitive_subject: false,
      ai_visual_use: ai,
      ai_visual_use_explanation: ai === "none" ? null : "[DEV SAMPLE] Synthetic disclosure for local testing.",
      ai_policy_version: "2026-12-23.2",
      ai_confirmed_at: now,
      no_ai_visuals_confirmed: true,
      no_ai_policy_version: "2026-12-23.2",
      no_ai_confirmed_at: now,
      creative_process_notes: "Synthetic placeholder artwork (geometric PNG fixtures) — no generative AI.",
      moderation_status: status === "pending_review" ? "pending_review" : "approved",
      publication_status: published ? "published" : "unpublished",
      youtube_authorization_required: false,
      is_featured: featured,
      featured_order: featured ? 1 : null,
      submitted_at: now,
      approved_at: published ? now : null,
      published_at: published ? now : null,
      guidelines_accepted_at: now,
    });
    if (filmError) fail(`Film insert failed (${slug}): ${filmError.message}`);
    const genreIds = [genreId, ...extraGenres].filter(Boolean);
    const { error: fgError } = await admin.from("film_genres").insert(genreIds.map((genreIdValue) => ({ film_id: filmId, genre_id: genreIdValue })));
    if (fgError) fail(`Film genres failed (${slug}): ${fgError.message}`);
    await admin.from("credits").insert([
      { film_id: filmId, person_name: "Mara Vale (Dev Sample)", credit_type: "director", display_order: 0, profile_id: owner.id },
      { film_id: filmId, person_name: "Dev Sample Writer", credit_type: "writer", display_order: 1 },
      { film_id: filmId, person_name: "Fictional Performer One", credit_type: "cast", display_order: 2 },
    ]);
    await admin.from("film_media").insert([
      { film_id: filmId, storage_path: `${bucketPrefix}/still-1.png`, public_path: `${filmId}/still-1.png`, media_type: "still", alt_text: "Abstract dev sample still: red sun over a dark horizon", display_order: 0 },
      { film_id: filmId, storage_path: `${bucketPrefix}/still-2.png`, public_path: `${filmId}/still-2.png`, media_type: "still", alt_text: "Abstract dev sample still: amber sun and silhouetted figure", display_order: 1 },
    ]);
    return { id: filmId, slug };
  };

  const film1 = await makeFilm({
    owner: filmmaker,
    slug: "dev-sample-the-lamplighters-almanac",
    title: "[DEV SAMPLE] The Lamplighter's Almanac",
    tagline: "A fictional development sample — not a real film.",
    synopsis: "[DEV SAMPLE — fictional seed content] A lamplighter catalogues dreams in an invented harbour town. Exists only to exercise local catalogue, filtering, featured and ratings layouts.",
    year: 2025,
    runtime: 18,
    genreId: drama,
    extraGenres: [thriller, experimental],
    featured: false,
  });
  const film2 = await makeFilm({
    owner: seriesmaker,
    slug: "dev-sample-harbour-signal",
    title: "[DEV SAMPLE] Harbour Signal",
    tagline: "A made-up animated short for local development.",
    synopsis: "[DEV SAMPLE — fictional seed content] A synthetic animated short about a lighthouse radio. Not a real submission or film.",
    year: 2024,
    runtime: 9,
    genreId: animation,
    extraGenres: [comedy],
  });
  const film3 = await makeFilm({
    owner: filmmaker,
    slug: "dev-sample-pending-short",
    title: "[DEV SAMPLE] Pending Short",
    tagline: "Synthetic submission awaiting review.",
    synopsis: "[DEV SAMPLE — fictional seed content] A pending synthetic submission for testing moderation queues without touching production.",
    year: 2026,
    runtime: 6,
    genreId: thriller,
    status: "pending_review",
  });
  const film4 = await makeFilm({
    owner: seriesmaker,
    slug: "dev-sample-draft-documentary",
    title: "[DEV SAMPLE] Draft Documentary",
    tagline: "Synthetic draft submission.",
    synopsis: "[DEV SAMPLE — fictional seed content] A draft synthetic documentary used for local dashboard testing.",
    year: 2026,
    runtime: 22,
    genreId: documentary,
    status: "draft",
  });

  // Published series with one season and two published episodes.
  const seriesId = crypto.randomUUID();
  await upload("series-media", `${seriesId}/poster.png`, poster);
  const { error: seriesError } = await admin.from("series").insert({
    id: seriesId,
    owner_id: seriesmaker.id,
    slug: "dev-sample-night-ferry-tapes",
    title: "[DEV SAMPLE] Night Ferry Tapes",
    tagline: "A fictional episodic development sample.",
    synopsis: "[DEV SAMPLE — fictional seed content] A synthetic anthology series set on an invented overnight ferry.",
    release_year: 2025,
    country: "Fictional Harbour (Dev Sample)",
    language: "English",
    primary_genre_id: thriller,
    production_company: "Reed Signal Works (Dev Sample)",
    poster_path: `${seriesmaker.id}/${seriesId}/series-poster.png`,
    poster_public_path: `${seriesId}/poster.png`,
    genre_slugs: ["thriller", "drama"],
    moderation_status: "approved",
    publication_status: "published",
    is_featured: false,
    featured_order: null,
    submitted_at: now,
    approved_at: now,
    published_at: now,
    guidelines_accepted_at: now,
  });
  if (seriesError) fail(`Series insert failed: ${seriesError.message}`);
  await admin.from("series_genres").insert([{ series_id: seriesId, genre_id: thriller }, { series_id: seriesId, genre_id: drama }]);
  await admin.from("series_credits").insert({ series_id: seriesId, person_name: "Jonas Reed (Dev Sample)", credit_type: "director", display_order: 0, profile_id: seriesmaker.id });
  const { data: season, error: seasonError } = await admin
    .from("series_seasons")
    .insert({ series_id: seriesId, season_number: 1, title: "Season 1 (Dev Sample)" })
    .select("id")
    .single();
  if (seasonError || !season) fail(`Season insert failed: ${seasonError?.message}`);
  for (let episodeNumber = 1; episodeNumber <= 2; episodeNumber++) {
    const { error: episodeError } = await admin.from("series_episodes").insert({
      series_id: seriesId,
      season_id: season.id,
      episode_number: episodeNumber,
      title: `[DEV SAMPLE] Episode ${episodeNumber}`,
      synopsis: "[DEV SAMPLE — fictional seed content] Synthetic episode for isolated local development.",
      runtime_minutes: 12,
      viewing_url: "https://vimeo.com/76979871",
      thumbnail_path: `${seriesmaker.id}/${seriesId}/episode-${episodeNumber}.png`,
      ai_visual_use: "none",
      ai_policy_version: "2026-12-23.2",
      ai_confirmed_at: now,
      rights_declarations: { music: true, footage: true, artwork: true, performances: true, other_third_party: true, notes: "Synthetic dev seed." },
      moderation_status: "approved",
      publication_status: "published",
      submitted_at: now,
      approved_at: now,
      published_at: now,
    });
    if (episodeError) fail(`Episode insert failed: ${episodeError.message}`);
  }

  // Ratings, watchlists and notifications.
  const ratings = [
    { user_id: member.id, film_id: film1.id, score: 4.5 },
    { user_id: viewer.id, film_id: film1.id, score: 5 },
    { user_id: member.id, film_id: film2.id, score: 4 },
    { user_id: viewer.id, series_id: seriesId, score: 4.5 },
    { user_id: member.id, series_id: seriesId, score: 4 },
  ];
  for (const rating of ratings) {
    const { error } = await admin.from("ratings").upsert(rating, { onConflict: rating.series_id ? "series_id,user_id" : "film_id,user_id" });
    if (error) fail(`Rating insert failed: ${error.message}`);
  }
  await admin.from("user_favorites").insert([
    { user_id: member.id, film_id: film1.id },
    { user_id: viewer.id, film_id: film2.id },
  ]);
  await admin.from("user_series_favorites").insert({ user_id: member.id, series_id: seriesId });
  const notifications = [
    { user_id: member.id, type: "film_published", title: "Synthetic dev notification", body: "A seeded film is available to watch in your local dev catalogue.", link_path: `/films/${film1.slug}` },
    { user_id: viewer.id, type: "film_published", title: "Synthetic dev notification (email catcher)", body: "This notification queues an outbox email captured by the local file sink, never Resend.", link_path: `/films/${film1.slug}` },
    { user_id: filmmaker.id, type: "submission_approved", title: "Synthetic dev moderation update", body: "Your seeded sample submission was approved for local development.", link_path: `/dashboard/films/${film1.id}` },
    { user_id: seriesmaker.id, type: "film_published", title: "Synthetic dev series update", body: "A seeded series is published in the local development catalogue.", link_path: `/series/dev-sample-night-ferry-tapes` },
  ];
  for (const notification of notifications) {
    const { error } = await admin.from("notifications").insert(notification);
    if (error) fail(`Notification insert failed: ${error.message}`);
  }

  const { error: settingError } = await admin
    .from("site_settings")
    .upsert({ key: "featured_filmmaker", value: { user_id: filmmaker.id } }, { onConflict: "key" });
  if (settingError) fail(`Site setting failed: ${settingError.message}`);

  console.log("✔ Isolated dev synthetic data created (fictional, clearly labelled).");
  console.log(`  Project: ${ref || "local"} — never production`);
  console.log(`  Dev password for all synthetic accounts: ${DEMO_PASSWORD}`);
  for (const [key, user] of Object.entries(USERS)) {
    console.log(`  ${key.padEnd(10)} ${user.email}  (${user.role})`);
  }
  console.log(`  Published film:  /films/${film1.slug}`);
  console.log(`  Published film:  /films/${film2.slug}`);
  console.log(`  Pending film:    /films/${film3.slug} (dashboard/admin only)`);
  console.log(`  Draft film:      ${film4.id}`);
  console.log(`  Published series:/series/dev-sample-night-ferry-tapes`);
  console.log("  Local email catcher: run `pnpm email:worker` with dev server → .local/mail/");
  void adminUser;
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));

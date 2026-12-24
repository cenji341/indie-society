#!/usr/bin/env node
/**
 * Prepares verified, open-licensed curated films as PRIVATE drafts.
 *
 * - Uploads prepared poster/stills to the private `submission-media` bucket.
 * - Calls the admin-only `admin_save_curated_film` RPC via the server-only
 *   Supabase secret/service key (never prints secrets).
 * - NEVER submits for review, approves, publishes, features or creates user
 *   accounts. Publication requires a real administrator and human review.
 *
 * Usage:
 *   node scripts/prepare-curated-films.mjs --dry-run
 *   node scripts/prepare-curated-films.mjs
 *   node scripts/prepare-curated-films.mjs --only sintel
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { PRODUCTION_SUPABASE_PROJECT_REF, ROOT, flagValue, loadEnvironment } from "./lib/env.mjs";

const root = ROOT;
const dataFile = path.join(root, "scripts", "data", "curated-films.json");
const assetsDir = path.join(root, ".local", "curated-processed");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const envArg = flagValue(args, "--env", "development") || "development";
const onlyKey = flagValue(args, "--only");
if (envArg !== "development" && envArg !== "production") {
  console.error("--env must be development or production.");
  process.exit(1);
}
let loaded;
try {
  loaded = loadEnvironment(envArg);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
const env = loaded.env;
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serverKey = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serverKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL and a server-only Supabase secret/service key in the selected environment.");
  process.exit(1);
}
if (envArg === "development" && loaded.projectRef === PRODUCTION_SUPABASE_PROJECT_REF) {
  console.error("Refusing to prepare curated films against production in development mode.");
  process.exit(1);
}
if (envArg === "production" && !args.includes("--confirm-production")) {
  console.error("Preparing curated drafts in production requires --env production --confirm-production.");
  process.exit(1);
}
if (envArg === "production" && loaded.projectRef !== PRODUCTION_SUPABASE_PROJECT_REF) {
  console.error("Production curated preparation must target the production project.");
  process.exit(1);
}

const films = JSON.parse(fs.readFileSync(dataFile, "utf8"));
const selected = onlyKey ? films.filter((film) => film.key === onlyKey) : films;
if (selected.length === 0) {
  console.error("No matching film found in curated-films.json.");
  process.exit(1);
}

for (const film of selected) {
  for (const rel of [film.poster_file, ...film.still_files]) {
    const file = path.join(assetsDir, rel);
    if (!fs.existsSync(file)) {
      console.error(`Missing prepared asset: ${rel}`);
      process.exit(1);
    }
  }
  if (!film.viewing_url?.startsWith("https://") || film.viewing_url !== film.video_source_url) {
    console.error(`${film.key}: viewing_url and video_source_url must be the same https URL.`);
    process.exit(1);
  }
  if (!film.license_url?.startsWith("https://") || !film.evidence_url?.startsWith("https://")) {
    console.error(`${film.key}: license/evidence URLs must be https.`);
    process.exit(1);
  }
}

if (dryRun) {
  console.log(`Dry run OK: ${selected.length} curated film record(s) validated; assets present. No uploads or database writes.`);
  process.exit(0);
}

const supabase = createClient(url, serverKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const { data: genres, error: genreError } = await supabase.from("genres").select("id, slug");
if (genreError || !genres) {
  console.error("Unable to load genres:", genreError?.message ?? "unknown error");
  process.exit(1);
}
const genreIdBySlug = new Map(genres.map((genre) => [genre.slug, genre.id]));

for (const film of selected) {
  const primaryGenreId = genreIdBySlug.get(film.primary_genre_slug);
  const genreIds = film.genre_slugs.map((slug) => genreIdBySlug.get(slug)).filter(Boolean);
  if (!primaryGenreId || genreIds.length !== film.genre_slugs.length) {
    console.error(`${film.key}: unknown genre slug in data.`);
    process.exit(1);
  }

  const { data: existing, error: existingError } = await supabase
    .from("films")
    .select("id, slug, source_type, moderation_status, publication_status, owner_id")
    .eq("slug", film.slug)
    .maybeSingle();
  if (existingError) {
    console.error(`${film.key}: lookup failed — ${existingError.message}`);
    process.exit(1);
  }
  if (existing) {
    if (existing.source_type !== "curated_open_license" || existing.owner_id !== null) {
      console.error(`${film.key}: slug "${film.slug}" already belongs to a non-curated record.`);
      process.exit(1);
    }
    if (!["draft", "rejected"].includes(existing.moderation_status) || existing.publication_status === "published") {
      console.error(`${film.key}: existing curated record is ${existing.moderation_status}/${existing.publication_status}; refusing to modify.`);
      process.exit(1);
    }
  }

  const uploads = [
    { rel: film.poster_file, storagePath: `curated/${film.slug}/poster.jpg` },
    ...film.still_files.map((rel, index) => ({
      rel,
      storagePath: `curated/${film.slug}/still-${index + 1}.jpg`,
    })),
  ];
  for (const upload of uploads) {
    const bytes = fs.readFileSync(path.join(assetsDir, upload.rel));
    const { error: uploadError } = await supabase.storage
      .from("submission-media")
      .upload(upload.storagePath, bytes, { contentType: "image/jpeg", upsert: true });
    if (uploadError) {
      console.error(`${film.key}: upload failed for ${upload.rel} — ${uploadError.message}`);
      process.exit(1);
    }
  }

  const rpcArgs = {
    p_film_id: existing?.id ?? null,
    p_title: film.title,
    p_slug: film.slug,
    p_tagline: film.tagline ?? "",
    p_synopsis: film.synopsis,
    p_release_year: film.release_year,
    p_runtime_minutes: film.runtime_minutes,
    p_runtime_seconds: film.runtime_seconds,
    p_country: film.country,
    p_language: film.language,
    p_primary_genre_id: primaryGenreId,
    p_genre_ids: genreIds,
    p_production_company: film.production_company ?? "",
    p_release_info: film.release_info ?? "",
    p_poster_path: `curated/${film.slug}/poster.jpg`,
    p_viewing_url: film.viewing_url,
    p_trailer_url: film.trailer_url ?? "",
    p_official_website_url: film.official_website_url ?? "",
    p_credits: film.credits,
    p_stills: film.still_files.map((_, index) => ({
      storage_path: `curated/${film.slug}/still-${index + 1}.jpg`,
      alt_text: `${film.title} still ${index + 1}`,
    })),
    p_creator_name: film.creator_name,
    p_production_studio: film.production_studio,
    p_license_name: film.license_name,
    p_license_url: film.license_url,
    p_required_attribution: film.required_attribution,
    p_copyright_notice: film.copyright_notice,
    p_license_exceptions: film.license_exceptions ?? "",
    p_modifications: film.modifications ?? "",
    p_original_source_url: film.original_source_url,
    p_video_source_url: film.video_source_url,
    p_video_source_label: film.video_source_label,
    p_evidence_url: film.evidence_url,
    p_evidence_notes: film.evidence_notes,
    p_no_ai_evidence: film.no_ai_evidence,
    p_verified_on: film.verified_on,
    p_poster_source_url: film.poster_source_url,
    p_poster_usage_notes: film.poster_usage_notes,
    p_still_sources: film.still_sources,
    p_end_credits_notes: film.end_credits_notes ?? "",
    p_playback_notes: film.playback_notes ?? "",
  };

  const { data: id, error: rpcError } = await supabase.rpc("admin_save_curated_film", rpcArgs);
  if (rpcError || !id) {
    console.error(`${film.key}: save failed — ${rpcError?.message ?? "no id returned"}`);
    process.exit(1);
  }
  if (film.ai_visual_use === null) {
    // Unverified records cannot truthfully answer the AI-disclosure question.
    // Clear the legacy default so submission/approval/publication stays blocked
    // until a human supplies and reviews the missing evidence.
    const { error: clearError } = await supabase
      .from("films")
      .update({
        ai_visual_use: null,
        ai_visual_use_explanation: null,
        ai_policy_version: null,
        ai_confirmed_at: null,
        no_ai_visuals_confirmed: false,
        no_ai_policy_version: null,
        no_ai_confirmed_at: null,
      })
      .eq("id", id);
    if (clearError) {
      console.error(`${film.key}: clearing unverified AI disclosure failed — ${clearError.message}`);
      process.exit(1);
    }
  } else {
    const { error: disclosureError } = await supabase.rpc("admin_set_curated_ai_disclosure", {
      p_film_id: id,
      p_ai_visual_use: film.ai_visual_use ?? "none",
      p_ai_visual_use_explanation: film.ai_visual_use_explanation ?? "",
    });
    if (disclosureError) {
      console.error(`${film.key}: AI disclosure save failed — ${disclosureError.message}`);
      process.exit(1);
    }
  }
  console.log(`${existing ? "updated" : "prepared"} PRIVATE DRAFT: ${film.title} (${film.slug}) [${id}]`);
}

const { data: verify, error: verifyError } = await supabase
  .from("films")
  .select("id, title, slug, source_type, owner_id, moderation_status, publication_status, runtime_minutes")
  .eq("source_type", "curated_open_license")
  .order("release_year", { ascending: true });
if (verifyError) {
  console.error("Verification query failed:", verifyError.message);
  process.exit(1);
}
console.log(`\nCurated records now (${verify?.length ?? 0}):`);
for (const row of verify ?? []) {
  console.log(
    `- ${row.title} | ${row.moderation_status} / ${row.publication_status} | owner_id=${row.owner_id ?? "null"} | minutes=${row.runtime_minutes}`,
  );
}

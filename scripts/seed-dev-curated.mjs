#!/usr/bin/env node
/**
 * DEVELOPMENT-ONLY helper: publishes the open-licensed curated film fixtures
 * (metadata from scripts/data/curated-films.json + prepared assets already
 * present locally) into the isolated dev database so local/E2E layouts match a
 * populated catalogue. It never touches production and refuses production refs.
 *
 * Usage: ALLOW_DEV_SEED=1 node scripts/seed-dev-curated.mjs
 * (Run scripts/prepare-curated-films.mjs first; this script runs it for you.)
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import {
  DEV_SUPABASE_PROJECT_REF,
  PRODUCTION_SUPABASE_PROJECT_REF,
  ROOT,
  extractSupabaseProjectRef,
  loadEnvironment,
} from "./lib/env.mjs";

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
if (env.ALLOW_DEV_SEED !== "1") fail("Set ALLOW_DEV_SEED=1 to publish curated fixtures into the isolated dev database.");
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serverKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
if (!url || !serverKey) fail("Missing dev Supabase URL/key.");
const ref = extractSupabaseProjectRef(url);
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/i.test(url);
if (ref === PRODUCTION_SUPABASE_PROJECT_REF) fail("Refusing to modify the production Supabase project.");
if (!isLocal && ref !== DEV_SUPABASE_PROJECT_REF) fail(`Refusing unknown Supabase project ${ref}.`);

const admin = createClient(url, serverKey, { auth: { persistSession: false, autoRefreshToken: false } });
const films = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "data", "curated-films.json"), "utf8"));
const baseTime = Date.now() + 60_000;
let published = 0;

for (const [index, film] of films.entries()) {
  let { data: row, error } = await admin
    .from("films")
    .select("id, moderation_status, publication_status")
    .eq("slug", film.slug)
    .eq("source_type", "curated_open_license")
    .maybeSingle();
  if (error) fail(`Curated lookup failed for ${film.slug}: ${error.message}`);
  if (row?.publication_status === "published") {
    published += 1;
    console.log(`already published in dev: ${film.slug}`);
    continue;
  }
  if (!row || ["draft", "rejected"].includes(row.moderation_status)) {
    execFileSync(process.execPath, [path.join(ROOT, "scripts", "prepare-curated-films.mjs"), "--env", "development", "--only", film.key], {
      cwd: ROOT,
      env: { ...process.env, ...env, ALLOW_DEV_SEED: "1" },
      stdio: "inherit",
    });
    const retry = await admin
      .from("films")
      .select("id, moderation_status, publication_status")
      .eq("slug", film.slug)
      .eq("source_type", "curated_open_license")
      .maybeSingle();
    row = retry.data;
    error = retry.error;
  }
  if (error || !row) fail(`Curated draft missing for ${film.slug}: ${error?.message ?? "not found"}`);
  if (film.ai_visual_use === null) {
    console.log(`skip unpublished in dev (missing verified AI disclosure): ${film.slug}`);
    continue;
  }
  const filmId = row.id;

  const copies = [
    { from: `curated/${film.slug}/poster.jpg`, bucket: "film-posters", to: `${filmId}/poster.jpg` },
    ...film.still_files.map((_, i) => ({
      from: `curated/${film.slug}/still-${i + 1}.jpg`,
      bucket: "film-stills",
      to: `${filmId}/still-${i + 1}.jpg`,
    })),
  ];
  for (const copy of copies) {
    const { data: blob, error: downloadError } = await admin.storage.from("submission-media").download(copy.from);
    if (downloadError || !blob) fail(`Download failed for ${copy.from}: ${downloadError?.message}`);
    const bytes = Buffer.from(await blob.arrayBuffer());
    const { error: uploadError } = await admin.storage.from(copy.bucket).upload(copy.to, bytes, { contentType: "image/jpeg", upsert: true });
    if (uploadError) fail(`Public upload failed for ${copy.bucket}/${copy.to}: ${uploadError.message}`);
  }
  const publishedAt = new Date(baseTime + index * 1000).toISOString();
  const { error: updateError } = await admin
    .from("films")
    .update({
      moderation_status: "approved",
      publication_status: "published",
      submitted_at: publishedAt,
      approved_at: publishedAt,
      published_at: publishedAt,
      poster_public_path: `${filmId}/poster.jpg`,
      guidelines_accepted_at: publishedAt,
    })
    .eq("id", filmId);
  if (updateError) fail(`Publish dev curated ${film.slug} failed: ${updateError.message}`);
  const { data: media } = await admin.from("film_media").select("id").eq("film_id", filmId).order("display_order");
  for (const [i, item] of (media || []).entries()) {
    await admin.from("film_media").update({ public_path: `${filmId}/still-${i + 1}.jpg` }).eq("id", item.id);
  }
  published += 1;
  console.log(`published dev curated fixture: /films/${film.slug}`);
}
console.log(`✔ ${published} curated fixture film(s) published in the isolated dev database.`);

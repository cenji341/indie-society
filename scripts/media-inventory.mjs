#!/usr/bin/env node
// Read-only, RLS-scoped catalogue inventory. Never downloads image bodies or
// accesses the private submission bucket. Run without credentials for --help.
import { createClient } from "@supabase/supabase-js";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, loadEnvironment, flagValue, PRODUCTION_SUPABASE_PROJECT_REF } from "./lib/env.mjs";

const BUCKETS = ["avatars", "film-posters", "film-stills", "series-media"];
const PAGE_SIZE = 100;
const MAX_PAGES = 100;

export function validPublicPath(value) {
  return typeof value === "string" && value.length <= 500 &&
    /\.(?:jpe?g|png|webp)$/i.test(value) &&
    value.split("/").every((segment) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,199}$/.test(segment) && !segment.includes(".."));
}

export function buildInventory({ films, stills, series, episodes, profiles }) {
  const objects = new Map();
  const rejected = [];
  const add = (bucket, value, table, id, column) => {
    if (!value) return;
    if (!BUCKETS.includes(bucket) || !validPublicPath(value)) {
      rejected.push({ table, id, column, reason: "invalid or non-image path" });
      return;
    }
    const key = `${bucket}/${value}`;
    const entry = objects.get(key) ?? { bucket, path: value, key, references: [] };
    entry.references.push({ table, id, column });
    objects.set(key, entry);
  };
  const published = new Set(films.map((film) => film.id));
  const publishedSeries = new Set(series.map((item) => item.id));
  for (const item of films) add("film-posters", item.poster_public_path, "films", item.id, "poster_public_path");
  for (const item of stills) {
    if (published.has(item.film_id)) add("film-stills", item.public_path, "film_media", item.id, "public_path");
  }
  for (const item of series) {
    add("series-media", item.poster_public_path, "series", item.id, "poster_public_path");
    add("series-media", item.backdrop_public_path, "series", item.id, "backdrop_public_path");
  }
  for (const item of episodes) {
    if (publishedSeries.has(item.series_id)) add("series-media", item.thumbnail_public_path, "series_episodes", item.id, "thumbnail_public_path");
  }
  for (const item of profiles) {
    if (item.avatar_path && !item.avatar_path.startsWith(`${item.id}/`)) {
      rejected.push({ table: "profiles", id: item.id, column: "avatar_path", reason: "avatar outside owner directory" });
      continue;
    }
    add("avatars", item.avatar_path, "profiles", item.id, "avatar_path");
  }
  return { objects: [...objects.values()].sort((a, b) => a.key.localeCompare(b.key)), rejected };
}

async function readPages(client, table, columns) {
  const rows = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await client.from(table).select(columns).order("id").range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (error) throw new Error(`Could not inventory ${table} (${error.code ?? "query_failed"}).`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
  throw new Error(`Inventory page limit for ${table}; refusing to return a partial inventory.`);
}

export async function readCurrentInventory(env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || key.startsWith("sb_secret_")) throw new Error("Configure the public Supabase URL and publishable key in the guarded environment first.");
  // Legacy anon JWT is accepted only when its role really is anon (never service_role).
  if (!key.startsWith("sb_publishable_")) {
    let role;
    try { role = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")).role; } catch { /* rejected below */ }
    if (role !== "anon") throw new Error("Inventory requires an anonymous or publishable key, never an elevated API key.");
  }
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const films = await readPages(client, "published_films", "id,poster_public_path");
  const stills = await readPages(client, "film_media", "id,film_id,public_path");
  const series = await readPages(client, "published_series", "id,poster_public_path,backdrop_public_path");
  const episodes = await readPages(client, "published_episodes", "id,series_id,thumbnail_public_path");
  const profiles = await readPages(client, "profiles", "id,avatar_path");
  return buildInventory({ films, stills, series, episodes, profiles });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log("Usage: node scripts/media-inventory.mjs [--env development|production] [--confirm-production-read-only]");
    return;
  }
  const kind = flagValue(args, "--env", "development");
  if (!["development", "production"].includes(kind)) throw new Error("Unsupported inventory environment.");
  if (kind === "production" && !args.includes("--confirm-production-read-only")) throw new Error("Explicit production read-only confirmation is required.");
  const { env, projectRef } = loadEnvironment(kind);
  if (kind === "production" && projectRef !== PRODUCTION_SUPABASE_PROJECT_REF) throw new Error("Production project identity mismatch.");
  const inventory = await readCurrentInventory(env);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(ROOT, ".local", "media-migration");
  await mkdir(dir, { recursive: true });
  const destination = path.join(dir, `${kind}-${stamp}.json`);
  await writeFile(destination, JSON.stringify({ version: 1, environment: kind, projectRef, generatedAt: new Date().toISOString(), ...inventory }, null, 2), { flag: "wx", mode: 0o600 });
  console.log(JSON.stringify({ environment: kind, objects: inventory.objects.length, rejected: inventory.rejected.length, manifest: path.relative(ROOT, destination) }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}

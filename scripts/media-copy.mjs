#!/usr/bin/env node
// Copy-only migration: never changes database records or deletes source images.
// A second, reviewed release must switch verified references after app deploy.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, loadEnvironment, flagValue, PRODUCTION_SUPABASE_PROJECT_REF } from "./lib/env.mjs";
import { readCurrentInventory, validPublicPath } from "./media-inventory.mjs";

const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
export const DELIVERY_RETRY_DELAYS = [250, 500, 1000, 2000, 4000];
const BUCKET_WIDTHS = { avatars: 512, "film-posters": 1000, "film-stills": 1920, "series-media": 1920 };
const OWNER = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const R2_MARKER = /\/r2-[a-f0-9]{64}(?:-[a-f0-9-]{36})?\.webp$/i;
const require = createRequire(import.meta.url);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function eligibleObject(object) {
  return Boolean(object && Object.hasOwn(BUCKET_WIDTHS, object.bucket) && validPublicPath(object.path) && OWNER.test(object.path.split("/")[0]) && !R2_MARKER.test(object.path) && object.key === `${object.bucket}/${object.path}`);
}

// The local ops script uses Next's installed native Sharp dependency, never
// native binaries inside the Cloudflare Worker runtime.
export async function optimizePublicImage(input, bucket) {
  if (!Object.hasOwn(BUCKET_WIDTHS, bucket) || input.length === 0 || input.length > MAX_SOURCE_BYTES) throw new Error("invalid_source");
  const sharp = createRequire(require.resolve("next/package.json"))("sharp");
  const image = sharp(input, { limitInputPixels: 40_000_000, failOn: "error" });
  const metadata = await image.metadata();
  if (!["jpeg", "png", "webp"].includes(metadata.format) || (metadata.pages ?? 1) > 1) throw new Error("unsupported_image");
  for (const quality of [82, 75, 68]) {
    const output = await image.clone().rotate().resize({ width: BUCKET_WIDTHS[bucket], withoutEnlargement: true }).webp({ quality }).toBuffer();
    if (output.length <= MAX_OUTPUT_BYTES) return output;
  }
  throw new Error("optimized_image_too_large");
}

async function boundedBody(response, max) {
  if (!response.body || Number(response.headers.get("content-length")) > max) throw new Error("oversized_response");
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) throw new Error("oversized_response");
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, total);
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

function mediaTarget(kind) {
  return kind === "production"
    ? { name: "indie-society-public-media", origin: "https://media.indiesociety.online" }
    : { name: "indie-society-media-staging", origin: "https://media-staging.indiesociety.online" };
}

export async function copyVerifiedObject(object, options) {
  if (!eligibleObject(object)) throw new Error("ineligible_source");
  const encodedPath = object.path.split("/").map(encodeURIComponent).join("/");
  const oldUrl = `${options.supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${object.bucket}/${encodedPath}`;
  const source = await options.fetch(oldUrl, { redirect: "error", signal: AbortSignal.timeout(20000) });
  if (!source.ok || !/^image\/(jpeg|png|webp)(;|$)/i.test(source.headers.get("content-type") ?? "")) throw new Error("invalid_source_response");
  const original = await boundedBody(source, MAX_SOURCE_BYTES);
  const output = await options.optimize(original, object.bucket);
  const hash = sha(output);
  const newPath = `${object.path.split("/")[0].toLowerCase()}/r2-${hash}.webp`;
  const r2Key = `${object.bucket}/${newPath}`;
  const newUrl = `${options.target.origin}/${r2Key}`;
  const check = async (url = newUrl) => {
    const response = await options.fetch(url, { redirect: "error", signal: AbortSignal.timeout(20000) });
    if (response.status === 404) { await response.body?.cancel(); return false; }
    if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "image/webp") throw new Error("delivery_verification_failed");
    if (sha(await boundedBody(response, MAX_OUTPUT_BYTES)) !== hash) throw new Error("delivery_checksum_mismatch");
    return true;
  };
  // Probe with a unique query so a pre-upload miss can never poison the public
  // URL's edge cache with a 404 before the object exists.
  const probeUrl = new URL(newUrl);
  probeUrl.searchParams.set("probe", `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const reused = await check(probeUrl.toString());
  if (!reused) {
    await options.put(r2Key, output);
    const retryDelays = options.retryDelays ?? DELIVERY_RETRY_DELAYS;
    const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    let delivered = await check();
    for (const delay of retryDelays) {
      if (delivered) break;
      await sleep(delay);
      delivered = await check();
    }
    if (!delivered) throw new Error("delivery_not_found_after_upload");
  }
  return { key: object.key, bucket: object.bucket, oldPath: object.path, newPath, oldUrl, newUrl, sha256: hash, originalBytes: original.length, optimizedBytes: output.length, reused, references: object.references };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log("Usage: node scripts/media-copy.mjs --manifest .local/media-migration/<inventory>.json [--copy] [--confirm-production-copy]");
    return;
  }
  const supplied = flagValue(args, "--manifest");
  if (!supplied) throw new Error("Supply a media inventory manifest.");
  const dir = path.resolve(ROOT, ".local", "media-migration");
  const manifestPath = path.resolve(ROOT, supplied);
  if (path.dirname(manifestPath) !== dir || !manifestPath.endsWith(".json")) throw new Error("Manifest must reside directly inside .local/media-migration.");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (manifest.version !== 1 || !["development", "production"].includes(manifest.environment) || !Array.isArray(manifest.objects)) throw new Error("Invalid media manifest.");
  const kind = manifest.environment;
  const selected = manifest.objects.filter(eligibleObject);
  if (!args.includes("--copy")) {
    console.log(JSON.stringify({ dryRun: true, environment: kind, eligible: selected.length, skipped: manifest.objects.length - selected.length, destination: mediaTarget(kind).name, databaseWrites: 0, sourceDeletes: 0 }, null, 2));
    return;
  }
  if (kind === "production" && !args.includes("--confirm-production-copy")) throw new Error("Explicit production copy confirmation required.");
  const { env, projectRef } = loadEnvironment(kind);
  if (projectRef !== manifest.projectRef || (kind === "production" && projectRef !== PRODUCTION_SUPABASE_PROJECT_REF)) throw new Error("Inventory project identity mismatch.");
  const token = env.R2_COPY_API_TOKEN;
  const account = env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !/^[a-f0-9]{32}$/i.test(account ?? "")) throw new Error("Configure an environment-scoped R2_COPY_API_TOKEN and CLOUDFLARE_ACCOUNT_ID first.");
  // Re-read only anonymous public references. Never trust a hand-edited or
  // stale manifest to authorize copying arbitrary storage objects.
  const current = await readCurrentInventory(env);
  const currentByKey = new Map(current.objects.map((object) => [object.key, object]));
  const target = mediaTarget(kind);
  const statePath = manifestPath.replace(/\.json$/, ".copy.json");
  let state = { version: 1, environment: kind, projectRef, target: target.name, completed: [], failures: [] };
  try { state = JSON.parse(await readFile(statePath, "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
  if (state.environment !== kind || state.projectRef !== projectRef || state.target !== target.name) throw new Error("Copy checkpoint identity mismatch.");
  const save = async () => { const temp = `${statePath}.tmp`; await writeFile(temp, JSON.stringify(state, null, 2), { mode: 0o600 }); await rename(temp, statePath); };
  const done = new Set(state.completed.map((item) => item.key));
  for (const requested of selected) {
    if (done.has(requested.key)) continue;
    const object = currentByKey.get(requested.key);
    if (!object) { state.failures.push({ key: requested.key, reason: "no_longer_publicly_referenced" }); await save(); continue; }
    try {
      const result = await copyVerifiedObject(object, {
        fetch, optimize: optimizePublicImage, supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL, target,
        put: async (key, bytes) => {
          const endpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${target.name}/objects/${key.split("/").map(encodeURIComponent).join("/")}`;
          const response = await fetch(endpoint, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/webp", "Cache-Control": "public, max-age=300, s-maxage=86400" }, body: bytes, redirect: "error", signal: AbortSignal.timeout(30000) });
          if (!response.ok) throw new Error(`r2_upload_http_${response.status}`);
          await response.body?.cancel();
        },
      });
      state.completed.push(result);
      state.failures = state.failures.filter((failure) => failure.key !== requested.key);
    } catch (error) {
      state.failures = state.failures.filter((failure) => failure.key !== requested.key);
      state.failures.push({ key: requested.key, reason: String(error.message).slice(0, 80) });
    }
    await save();
  }
  console.log(JSON.stringify({ copiedAndVerified: state.completed.length, failed: state.failures.length, originalBytes: state.completed.reduce((total, item) => total + item.originalBytes, 0), optimizedBytes: state.completed.reduce((total, item) => total + item.optimizedBytes, 0), checkpoint: path.relative(ROOT, statePath), databaseWrites: 0, sourceDeletes: 0 }, null, 2));
  if (state.failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((error) => { console.error(error.message); process.exitCode = 1; });

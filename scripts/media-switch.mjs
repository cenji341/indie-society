#!/usr/bin/env node
// Prepare a strictly bounded compare-and-swap plan. The default is offline
// validation, never a database write. Actual execution rechecks public refs,
// R2 checksums and cache metadata before an atomic, audited transaction.
import { createHash, randomUUID } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { ROOT, loadEnvironment, flagValue, DEV_SUPABASE_PROJECT_REF, PRODUCTION_SUPABASE_PROJECT_REF } from "./lib/env.mjs";
import { readCurrentInventory, validPublicPath } from "./media-inventory.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH = /^[a-f0-9]{64}$/;
const DEST = /^([0-9a-f-]{36})\/r2-([a-f0-9]{64})\.webp$/;
const TARGETS = {
  "films.poster_public_path": { bucket: "film-posters" },
  "film_media.public_path": { bucket: "film-stills" },
  "series.poster_public_path": { bucket: "series-media" },
  "series.backdrop_public_path": { bucket: "series-media" },
  "series_episodes.thumbnail_public_path": { bucket: "series-media" },
  "profiles.avatar_path": { bucket: "avatars" },
};
const originFor = (kind) => kind === "production" ? "https://media.indiesociety.online" : "https://media-staging.indiesociety.online";
const bucketFor = (kind) => kind === "production" ? "indie-society-public-media" : "indie-society-media-staging";
const referenceKey = (reference) => `${reference.table}.${reference.column}:${reference.id}`;

export function buildSwitchPlan(checkpoint, batchId = randomUUID()) {
  if (!checkpoint || checkpoint.version !== 1 || !["development", "production"].includes(checkpoint.environment)
    || checkpoint.target !== bucketFor(checkpoint.environment) || !Array.isArray(checkpoint.completed) || !Array.isArray(checkpoint.failures)
    || checkpoint.failures.length || !UUID.test(batchId)) throw new Error("Copy checkpoint must be complete, verified and environment-scoped.");
  const expectedRef = checkpoint.environment === "production" ? PRODUCTION_SUPABASE_PROJECT_REF : DEV_SUPABASE_PROJECT_REF;
  if (checkpoint.projectRef !== expectedRef) throw new Error("Checkpoint project mismatch.");
  const changes = [];
  const seen = new Set();
  for (const object of checkpoint.completed) {
    const dest = DEST.exec(object.newPath ?? "");
    const owner = object.oldPath?.split("/")[0];
    if (!validPublicPath(object.oldPath) || !UUID.test(owner ?? "") || DEST.test(object.oldPath) || !dest || !HASH.test(object.sha256 ?? "")
      || dest[1] !== owner.toLowerCase() || dest[2] !== object.sha256 || object.key !== `${object.bucket}/${object.oldPath}`
      || object.newUrl !== `${originFor(checkpoint.environment)}/${object.bucket}/${object.newPath}`
      || !Number.isInteger(object.optimizedBytes) || object.optimizedBytes <= 0 || object.optimizedBytes > 2 * 1024 * 1024
      || !Array.isArray(object.references) || !object.references.length) throw new Error("Invalid copied object metadata.");
    for (const reference of object.references) {
      const target = TARGETS[`${reference.table}.${reference.column}`];
      if (!target || target.bucket !== object.bucket || !UUID.test(reference.id ?? "")) throw new Error("Ineligible database reference.");
      if (["profiles", "films", "series"].includes(reference.table) && reference.id.toLowerCase() !== owner.toLowerCase()) throw new Error("Reference owner mismatch.");
      const key = referenceKey(reference);
      if (seen.has(key)) throw new Error("Duplicate database reference in checkpoint.");
      seen.add(key);
      changes.push({ ...reference, bucket: object.bucket, oldPath: object.oldPath, newPath: object.newPath, sha256: object.sha256, optimizedBytes: object.optimizedBytes });
    }
  }
  if (!changes.length || changes.length > 1000) throw new Error("No changes, or plan exceeds the reviewed batch limit.");
  return { version: 1, batchId, environment: checkpoint.environment, projectRef: expectedRef, changes };
}

// Reconcile every exact reference against the currently visible catalogue.
// A stale checkpoint cannot restore a revoked or superseded work.
export function verifyCurrentReferences(plan, inventory, rollback = false) {
  const references = new Map();
  for (const object of inventory.objects) for (const reference of object.references) references.set(referenceKey(reference), `${object.bucket}/${object.path}`);
  for (const change of plan.changes) {
    const expected = `${change.bucket}/${rollback ? change.newPath : change.oldPath}`;
    if (references.get(referenceKey(change)) !== expected) throw new Error("Public catalogue changed since the copy; re-inventory before applying.");
  }
}

export function buildSwitchRpc(plan, rollback = false) {
  return { p_batch_id: plan.batchId, p_changes: plan.changes, p_rollback: rollback };
}

async function verifyDelivery(plan, env, rollback) {
  const seen = new Set();
  for (const change of plan.changes) {
    const url = rollback
      ? `${env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/object/public/${change.bucket}/${change.oldPath.split("/").map(encodeURIComponent).join("/")}`
      : `${originFor(plan.environment)}/${change.bucket}/${change.newPath}`;
    if (seen.has(url)) continue;
    seen.add(url);
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20000) });
    if (!response.ok || !/^image\/(jpeg|png|webp)(?:;|$)/i.test(response.headers.get("content-type") ?? "")) throw new Error("Image delivery verification failed.");
    if (rollback) { await response.body?.cancel(); continue; }
    const cache = response.headers.get("cache-control") ?? "";
    const browserAge = /(?:^|,\s*)max-age=(\d+)/i.exec(cache);
    const sharedAge = /(?:^|,\s*)s-maxage=(\d+)/i.exec(cache);
    if (!/\bpublic\b/i.test(cache) || !browserAge || Number(browserAge[1]) > 300 || !sharedAge || Number(sharedAge[1]) > 86400 || /\b(?:private|no-store)\b/i.test(cache)) throw new Error("R2 cache metadata is not verified.");
    if (response.headers.get("content-type")?.split(";")[0] !== "image/webp" || !response.body) throw new Error("Invalid optimized image delivery.");
    const reader = response.body.getReader();
    const hash = createHash("sha256");
    let size = 0;
    try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > change.optimizedBytes) throw new Error("R2 image size mismatch."); hash.update(value); } }
    finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    if (size !== change.optimizedBytes || hash.digest("hex") !== change.sha256) throw new Error("R2 checksum mismatch.");
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) { console.log("Usage: node scripts/media-switch.mjs --checkpoint .local/media-migration/<copy>.json [--apply | --rollback] [--confirm-production --backup-verified <report> --staging-verified <report>]"); return; }
  const supplied = flagValue(args, "--checkpoint");
  if (!supplied) throw new Error("Copy checkpoint required.");
  const file = path.resolve(ROOT, supplied);
  const dir = path.resolve(ROOT, ".local", "media-migration");
  if (path.dirname(file) !== dir || !file.endsWith(".copy.json")) throw new Error("Checkpoint must reside in .local/media-migration.");
  const plan = buildSwitchPlan(JSON.parse(await readFile(file, "utf8")));
  const rollback = args.includes("--rollback");
  if (args.includes("--apply") && rollback) throw new Error("Choose apply or rollback, not both.");
  if (!args.includes("--apply") && !rollback) { console.log(JSON.stringify({ dryRun: true, environment: plan.environment, references: plan.changes.length, databaseWrites: 0, batchId: plan.batchId })); return; }
  const { env, projectRef } = loadEnvironment(plan.environment);
  if (projectRef !== plan.projectRef) throw new Error("Environment identity mismatch.");
  if (plan.environment === "production") {
    if (!args.includes("--confirm-production") || env.PRODUCTION_MIGRATION_APPROVED !== "YES") throw new Error("Explicit production approval required.");
    const reportFlag = flagValue(args, "--backup-verified");
    if (!reportFlag) throw new Error("Fresh verified encrypted backup required.");
    const report = JSON.parse(await readFile(path.resolve(ROOT, reportFlag), "utf8"));
    const age = Date.now() - Date.parse(report.createdAt ?? "");
    if (report.event !== "backup_verify" || report.restoreTest?.passed !== true || report.manifest?.projectRef !== projectRef || !Number.isFinite(age) || age < 0 || age > 86400000 || !report.file) throw new Error("Backup verification is invalid or expired.");
    const backup = path.resolve(ROOT, report.file);
    if (!(await stat(backup)).isFile()) throw new Error("Verified backup is missing.");
    if (!rollback) {
      const stagingFlag = flagValue(args, "--staging-verified");
      if (!stagingFlag) throw new Error("Verified isolated staging switch report required.");
      const staging = JSON.parse(await readFile(path.resolve(ROOT, stagingFlag), "utf8"));
      if (staging.environment !== "development" || staging.projectRef !== DEV_SUPABASE_PROJECT_REF || staging.status !== "verified" || staging.action !== "switch" || !Array.isArray(staging.changes) || !staging.changes.length) throw new Error("Staging switch has not been verified.");
    }
  }
  const token = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token) throw new Error("Configured environment-specific Supabase service key required.");
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, token, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  verifyCurrentReferences(plan, await readCurrentInventory(env), rollback);
  await verifyDelivery(plan, env, rollback);
  const reportFile = path.join(dir, `switch-${plan.batchId}.json`);
  await writeFile(reportFile, JSON.stringify({ ...plan, action: rollback ? "rollback" : "switch", status: "submitted" }, null, 2), { flag: "wx", mode: 0o600 });
  const { data, error } = await client.rpc("switch_public_media_references", buildSwitchRpc(plan, rollback));
  if (error || data !== plan.changes.length) throw new Error("Switch transaction was not confirmed; inspect the audit batch before retrying.");
  verifyCurrentReferences(plan, await readCurrentInventory(env), !rollback);
  await writeFile(reportFile, JSON.stringify({ ...plan, action: rollback ? "rollback" : "switch", status: "verified" }, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ batchId: plan.batchId, references: plan.changes.length, rollback, verified: true, sourceDeletes: 0 }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((error) => { console.error(error.message); process.exitCode = 1; });

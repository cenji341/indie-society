#!/usr/bin/env node
/**
 * Guarded Cloudflare Workers build + deploy.
 *
 * Usage:
 *   node scripts/cloudflare-deploy.mjs staging [--skip-build] [--dry-run]
 *   node scripts/cloudflare-deploy.mjs production --confirm-production [--skip-build] [--dry-run]
 *
 * Staging uses .env.staging-cloudflare.local (isolated dev Supabase, email
 * disabled, analytics disabled, noindex, staging Worker + KV namespace) and can
 * never point at production Supabase/Resend.
 *
 * Production is never deployed unless PRODUCTION_RELEASE_APPROVED=YES is set in
 * the current shell AND --confirm-production is passed. Production also requires
 * a production KV namespace id (CF_KV_CACHE_ID) and the Cloudflare CLI auth /
 * API token. The production Worker uses the canonical domain only after the
 * owner's explicit DNS cutover; deploying it does not change DNS or Netlify.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT, loadEnvironment } from "./lib/env.mjs";

const SECRET_KEYS = [
  "MEDIA_PURGE_API_TOKEN",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SECRET_KEY",
  "CRON_SECRET",
  "FEEDBACK_RATE_LIMIT_SALT",
  "RESEND_API_KEY",
  "YOUTUBE_CLIENT_ID",
  "YOUTUBE_CLIENT_SECRET",
  "YOUTUBE_TOKEN_ENCRYPTION_KEY",
];

function fail(message) {
  console.error(`\u2716 ${message}`);
  process.exit(1);
}

const [target, ...rawFlags] = process.argv.slice(2);
const flags = new Set(rawFlags);
if (target !== "staging" && target !== "production") {
  fail("Usage: node scripts/cloudflare-deploy.mjs <staging|production> [--confirm-production] [--skip-build] [--dry-run]");
}
const isProduction = target === "production";

if (isProduction) {
  if (!flags.has("--confirm-production") || process.env.PRODUCTION_RELEASE_APPROVED !== "YES") {
    fail(
      "Refusing Cloudflare production deploy: set PRODUCTION_RELEASE_APPROVED=YES and pass --confirm-production after the owner approves the production cutover.",
    );
  }
}

const kind = isProduction ? "production" : "staging-cf";
let loaded;
try {
  loaded = loadEnvironment(kind);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
const env = { ...loaded.env };

if (isProduction) {
  if ((env.CF_KV_CACHE_ID ?? "").trim().length < 16) fail("Production requires CF_KV_CACHE_ID for the shared cache namespace.");
  for (const key of ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "CRON_SECRET", "FEEDBACK_RATE_LIMIT_SALT", "RESEND_API_KEY", "EMAIL_FROM"]) {
    if (!(env[key] ?? "").trim()) fail(`Production requires ${key} to be configured before deploy.`);
  }
  if ((env.EMAIL_SCHEDULER_ENABLED ?? "").trim().toLowerCase() === "true" && !flags.has("--enable-cron")) {
    fail("Set --enable-cron when intentionally enabling the production Cloudflare email scheduler (only after Netlify cron is disabled).");
  }
} else {
  const workerName = (env.CF_WORKER_NAME ?? "").trim();
  if (!workerName.includes("staging")) fail("Staging CF_WORKER_NAME must contain 'staging' (got empty or non-staging name).");
  if ((env.CF_KV_CACHE_ID ?? "").trim().length < 16) fail("Staging requires CF_KV_CACHE_ID for its shared cache KV namespace.");
  if ((env.EMAIL_DELIVERY_MODE ?? "").trim().toLowerCase() !== "disabled") fail("Staging must keep EMAIL_DELIVERY_MODE=disabled.");
  if ((env.NEXT_PUBLIC_ANALYTICS_DISABLED ?? "").trim().toLowerCase() !== "true") fail("Staging must keep NEXT_PUBLIC_ANALYTICS_DISABLED=true.");
  if ((env.EMAIL_SCHEDULER_ENABLED ?? "").trim().toLowerCase() === "true") fail("Staging must keep EMAIL_SCHEDULER_ENABLED=false.");
  if ((env.RESEND_API_KEY ?? "").trim()) fail("RESEND_API_KEY must not be present for staging.");
  if ((env.NEXT_PUBLIC_SUPABASE_URL ?? "").includes("npxhpftsogmnwakgfrkz")) fail("Refusing to build staging with the production Supabase project.");
  for (const key of ["CRON_SECRET", "FEEDBACK_RATE_LIMIT_SALT"]) {
    if (!(env[key] ?? "").trim()) fail(`Staging requires ${key}.`);
  }
  if (!(env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim() && !(env.SUPABASE_SECRET_KEY ?? "").trim()) {
    fail("Staging requires SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY.");
  }
}

const workerName = (env.CF_WORKER_NAME ?? "indie-society").trim();
if (env.PUBLIC_MEDIA_R2_WRITES === "true") {
  if (!/^[a-f0-9]{32}$/i.test(env.MEDIA_PURGE_ZONE_ID ?? "") || !(env.MEDIA_PURGE_API_TOKEN ?? "").trim()) {
    fail("R2 publication requires a configured media purge zone and scoped token.");
  }
}
const secretsPath = path.join(ROOT, ".local", `cf-${target}-secrets.env`);
console.log(
  `[cf] target=${target} worker=${workerName} env=${loaded.file.replace(ROOT, ".")} secrets_configured=${SECRET_KEYS.filter((key) => (env[key] ?? "").trim()).length}/${SECRET_KEYS.length}`,
);

if (!flags.has("--skip-build")) {
  const viteBin = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
  const build = spawnSync(process.execPath, [viteBin, "build"], { cwd: ROOT, env, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const workerConfigPath = path.join(ROOT, ".cloudflare", "output", "v1", "workers", "default", "worker.config.json");
if (!fs.existsSync(workerConfigPath)) fail("Build output missing; run without --skip-build first.");
const workerConfig = JSON.parse(fs.readFileSync(workerConfigPath, "utf8"));
if (workerConfig.name !== workerName) {
  fail(`Build output Worker name "${workerConfig.name}" does not match expected "${workerName}".`);
}
if (isProduction && (env.NEXT_PUBLIC_SUPABASE_URL ?? "").includes("uyjtemlieyigayejfjkh")) {
  fail("Refusing to deploy the production Worker with the development Supabase project.");
}

const cfBin = path.join(ROOT, "node_modules", "cf", "bin", "cf");
const deployArgs = [cfBin, "deploy", "--prebuilt", "--mode", "production", "--secrets-file", secretsPath];
if (flags.has("--dry-run")) deployArgs.push("--dry-run");

// Write the temporary secrets file only for the deploy invocation and always
// remove it afterwards (even when the deploy fails).
fs.mkdirSync(path.dirname(secretsPath), { recursive: true });
fs.writeFileSync(
  secretsPath,
  `${SECRET_KEYS.map((key) => `${key}=${env[key] ?? ""}`).join("\n")}\n`,
  { encoding: "utf8", mode: 0o600 },
);
let deployStatus = 1;
try {
  const deploy = spawnSync(process.execPath, deployArgs, { cwd: ROOT, env, stdio: "inherit" });
  deployStatus = deploy.status ?? 1;
} finally {
  fs.rmSync(secretsPath, { force: true });
}
if (deployStatus !== 0) process.exit(deployStatus);

console.log(
  isProduction
    ? "[cf] Production Worker deployed. DNS/cutover is still a separate owner-approved step; run pnpm smoke:prod."
    : "[cf] Staging Worker deployed. Verify with the staging smoke script; production DNS remains on Netlify.",
);

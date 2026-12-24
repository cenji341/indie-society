#!/usr/bin/env node
/**
 * Manually invokes an authenticated /api/cron/email worker route.
 * Usage:
 *   pnpm email:worker [limit]                 # development (local file email catcher)
 *   pnpm email:worker --env production [limit] # production (requires .env.ops.local / ops env)
 */
import { loadEnvironment } from "./lib/env.mjs";

const args = process.argv.slice(2);
const envIndex = args.indexOf("--env");
const kind = envIndex >= 0 ? args[envIndex + 1] : "development";
if (kind !== "development" && kind !== "production") {
  console.error("✖ --env must be development or production.");
  process.exit(1);
}
let loaded;
try {
  loaded = loadEnvironment(kind);
} catch (error) {
  console.error(`✖ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const env = loaded.env;
const secret = (env.CRON_SECRET ?? "").trim();
if (!secret) {
  console.error(`CRON_SECRET is not set for ${kind}.`);
  process.exit(1);
}
const siteUrl = (env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const limitArg = args.find((value) => /^\d+$/.test(value));
const limit = limitArg ? `?limit=${encodeURIComponent(limitArg)}` : "";

console.log(`[email:worker] env=${kind} target=${siteUrl}`);
const response = await fetch(`${siteUrl}/api/cron/email${limit}`, {
  method: "POST",
  headers: { Authorization: `Bearer ${secret}` },
});
const text = await response.text();
console.log(`Worker response (${response.status}): ${text}`);
if (!response.ok) process.exit(1);

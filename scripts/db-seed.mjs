#!/usr/bin/env node
/**
 * Applies the safe reference seed (genres + empty editorial settings) to the
 * isolated DEVELOPMENT Supabase project only. Refuses production credentials
 * and never reads .env.local.
 */
import fs from "node:fs";
import path from "node:path";
import { DEV_SUPABASE_PROJECT_REF, PRODUCTION_SUPABASE_PROJECT_REF, ROOT, loadEnvironment } from "./lib/env.mjs";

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
const token = (loaded.env.SUPABASE_ACCESS_TOKEN ?? "").trim();
const ref = loaded.projectRef;
if (!token) fail(`Missing SUPABASE_ACCESS_TOKEN in ${loaded.file}.`);
if (ref === PRODUCTION_SUPABASE_PROJECT_REF) fail("Refusing to seed the production Supabase project.");
if (ref !== DEV_SUPABASE_PROJECT_REF) fail(`Reference seed is limited to the isolated dev project ${DEV_SUPABASE_PROJECT_REF}; got ${ref}.`);

const seedFile = path.join(ROOT, "supabase", "seed.sql");
const sql = fs.readFileSync(seedFile, "utf8");
const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query: sql }),
});
if (!res.ok) fail(`Seed failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
console.log(`Reference seed applied to development project ${ref} (genres + site settings). No films or users were inserted.`);

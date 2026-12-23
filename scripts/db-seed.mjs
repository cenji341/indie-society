#!/usr/bin/env node
/**
 * Applies the production-safe reference seed (supabase/seed.sql):
 * genre taxonomy + empty editorial settings. Contains NO films or users.
 *
 * Usage: pnpm db:seed
 * Requires SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF (or .local/supabase_pat.txt).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seedFile = path.join(root, "supabase", "seed.sql");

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
const localPatFile = path.join(root, ".local", "supabase_pat.txt");
const token = env.SUPABASE_ACCESS_TOKEN || (fs.existsSync(localPatFile) ? fs.readFileSync(localPatFile, "utf8").trim() : "");
const ref = env.SUPABASE_PROJECT_REF;
if (!token || !ref) {
  console.error("Missing SUPABASE_ACCESS_TOKEN or SUPABASE_PROJECT_REF.");
  process.exit(1);
}
const sql = fs.readFileSync(seedFile, "utf8");

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query: sql }),
});
if (!res.ok) {
  console.error(`Seed failed (${res.status}): ${await res.text()}`);
  process.exit(1);
}
console.log("Reference seed applied (genres + site settings). No films or users were inserted.");

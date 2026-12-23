#!/usr/bin/env node
/**
 * Applies supabase/migrations/*.sql to the linked Supabase project through the
 * Supabase Management API and records them in supabase_migrations.schema_migrations
 * using the same (version, name) convention as the Supabase CLI.
 *
 * Usage:
 *   SUPABASE_ACCESS_TOKEN=sbp_... SUPABASE_PROJECT_REF=abcdefgh pnpm db:push
 *   pnpm db:push --dry-run
 *
 * Falls back to .local/supabase_pat.txt for local development (gitignored).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(root, "supabase", "migrations");
const dryRun = process.argv.includes("--dry-run");

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

const env = { ...readEnvFile(path.join(root, ".env.local")), ...process.env };
const localPatFile = path.join(root, ".local", "supabase_pat.txt");
const token = env.SUPABASE_ACCESS_TOKEN || (fs.existsSync(localPatFile) ? fs.readFileSync(localPatFile, "utf8").trim() : "");
const ref = env.SUPABASE_PROJECT_REF || "npxhpftsogmnwakgfrkz";

if (!token) {
  console.error("Missing SUPABASE_ACCESS_TOKEN (and no .local/supabase_pat.txt).");
  process.exit(1);
}

async function runSql(sql) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`SQL failed (${res.status}): ${text}`);
  }
  try { return JSON.parse(text); } catch { return text; }
}

async function main() {
  await runSql(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key,
      statements text[],
      name text
    );
  `);
  const appliedRows = await runSql("select version from supabase_migrations.schema_migrations order by version");
  const applied = new Set((Array.isArray(appliedRows) ? appliedRows : []).map((r) => r.version));

  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  let count = 0;
  for (const file of files) {
    const version = file.split("_")[0];
    const name = file.replace(/^\d+_/, "").replace(/\.sql$/, "");
    if (applied.has(version)) {
      console.log(`= ${file} (already applied)`);
      continue;
    }
    console.log(`> applying ${file}`);
    if (dryRun) { count++; continue; }
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    await runSql(`begin;\n${sql}\ncommit;`);
    const escaped = name.replace(/'/g, "''");
    await runSql(`insert into supabase_migrations.schema_migrations (version, name, statements) values ('${version}', '${escaped}', array[]::text[]) on conflict (version) do nothing;`);
    count++;
  }
  console.log(dryRun ? `Dry run: ${count} migration(s) pending.` : `Done. Applied ${count} migration(s).`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });

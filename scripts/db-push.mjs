#!/usr/bin/env node
/**
 * Applies pending supabase/migrations/*.sql files to the selected Supabase
 * project through the Management API and records them in
 * supabase_migrations.schema_migrations (same convention as Supabase CLI).
 *
 * Usage:
 *   pnpm db:push:dev [--dry-run]            # isolated development project (default)
 *   pnpm db:push:prod -- --confirm-production --backup-verified <verify-report.json>
 *
 * Safety:
 *   - Development mode rejects the production Supabase project and never reads .env.local.
 *   - Production mode requires explicit --confirm-production,
 *     PRODUCTION_MIGRATION_APPROVED=YES, and a fresh passing backup verification report.
 *   - Never resets or deletes data.
 */
import fs from "node:fs";
import path from "node:path";
import {
  DEV_SUPABASE_PROJECT_REF,
  PRODUCTION_SUPABASE_PROJECT_REF,
  ROOT,
  flagValue,
  loadEnvironment,
} from "./lib/env.mjs";

const args = process.argv.slice(2);
const envIndex = args.indexOf("--env");
const kind = envIndex >= 0 ? args[envIndex + 1] : "development";
const dryRun = args.includes("--dry-run");
const migrationsDir = path.join(ROOT, "supabase", "migrations");

if (kind !== "development" && kind !== "production") {
  console.error("✖ --env must be development or production.");
  process.exit(1);
}

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

let loaded;
try {
  loaded = loadEnvironment(kind);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

const token = (loaded.env.SUPABASE_ACCESS_TOKEN ?? "").trim();
const ref = loaded.projectRef;
if (!token) fail(`Missing SUPABASE_ACCESS_TOKEN in ${loaded.file}.`);
if (!ref) fail("Missing Supabase project ref (NEXT_PUBLIC_SUPABASE_URL or SUPABASE_PROJECT_REF).");

if (kind === "development") {
  if (ref === PRODUCTION_SUPABASE_PROJECT_REF) fail("Refusing to apply development migrations to the production project.");
  if (ref !== DEV_SUPABASE_PROJECT_REF) {
    fail(`Development migrations target the isolated dev project ${DEV_SUPABASE_PROJECT_REF} (or use the Supabase CLI for a local stack); got ${ref}.`);
  }
} else {
  if (ref !== PRODUCTION_SUPABASE_PROJECT_REF) fail(`Production migrations must target ${PRODUCTION_SUPABASE_PROJECT_REF}; got ${ref}.`);
  if (!args.includes("--confirm-production")) {
    fail("Production migrations require --confirm-production (owner approval) after backup verification.");
  }
  if ((loaded.env.PRODUCTION_MIGRATION_APPROVED ?? "").trim() !== "YES") {
    fail("Production migrations require PRODUCTION_MIGRATION_APPROVED=YES in the environment after explicit owner approval.");
  }
  const reportPath = flagValue(args, "--backup-verified");
  if (!reportPath) fail("Production migrations require --backup-verified <verify-report.json>.");
  const absoluteReport = path.resolve(ROOT, reportPath);
  let report;
  try {
    report = JSON.parse(fs.readFileSync(absoluteReport, "utf8"));
  } catch {
    fail(`Could not read backup verification report: ${reportPath}`);
  }
  if (report?.event !== "backup_verify" || report?.restoreTest?.passed !== true) {
    fail("Backup verification report did not pass (expected event=backup_verify and restoreTest.passed=true).");
  }
  if (report?.manifest?.projectRef !== ref) {
    fail("Backup verification report belongs to a different Supabase project.");
  }
  const createdAt = Date.parse(report?.createdAt ?? "");
  if (!Number.isFinite(createdAt) || Date.now() - createdAt > 24 * 60 * 60 * 1000) {
    fail("Backup verification report is missing a valid timestamp or is older than 24 hours. Take and verify a fresh backup first.");
  }
  const backupFile = report?.file ? path.resolve(ROOT, report.file) : "";
  if (!backupFile || !fs.existsSync(backupFile)) fail("Backup file referenced by the verification report no longer exists.");
}

async function runSql(sql) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`SQL failed (${res.status}): ${text.slice(0, 400)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function main() {
  console.log(`[db:push] env=${kind} project=${ref}${dryRun ? " (dry run)" : ""}`);
  await runSql(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key,
      statements text[],
      name text
    );
  `);
  const appliedRows = await runSql("select version from supabase_migrations.schema_migrations order by version");
  const applied = new Set((Array.isArray(appliedRows) ? appliedRows : []).map((row) => row.version));

  const files = fs.readdirSync(migrationsDir).filter((file) => file.endsWith(".sql")).sort();
  const versions = new Map();
  for (const file of files) {
    const version = file.split("_")[0];
    if (!/^\d{14}$/.test(version)) throw new Error(`Migration filename must start with a 14-digit version: ${file}`);
    if (versions.has(version)) throw new Error(`Duplicate migration version ${version}: ${versions.get(version)} and ${file}`);
    versions.set(version, file);
  }

  let count = 0;
  for (const file of files) {
    const version = file.split("_")[0];
    const name = file.replace(/^\d+_/, "").replace(/\.sql$/, "");
    if (applied.has(version)) {
      console.log(`= ${file} (already applied)`);
      continue;
    }
    console.log(`> applying ${file}`);
    if (dryRun) {
      count++;
      continue;
    }
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    await runSql(`begin;\n${sql}\ncommit;`);
    const escaped = name.replace(/'/g, "''");
    await runSql(
      `insert into supabase_migrations.schema_migrations (version, name, statements) values ('${version}', '${escaped}', array[]::text[]) on conflict (version) do nothing;`,
    );
    count++;
  }
  console.log(dryRun ? `Dry run: ${count} migration(s) pending.` : `Done. Applied ${count} migration(s).`);
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));

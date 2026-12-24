#!/usr/bin/env node
/**
 * Migration safety checks:
 *  1. Migration filenames are ordered, unique 14-digit versions.
 *  2. Existing migration files are immutable (detected against a git base).
 *  3. New migrations avoid destructive schema/data operations so releases stay
 *     backward-compatible (expand-and-contract).
 *
 * Usage: node scripts/check-migrations.mjs [--base origin/main]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT, flagValue } from "./lib/env.mjs";

const args = process.argv.slice(2);
const base = flagValue(args, "--base", "origin/main") || "origin/main";
const dir = path.join(ROOT, "supabase", "migrations");

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const files = fs.readdirSync(dir).filter((file) => file.endsWith(".sql")).sort();
const versions = new Map();
for (const file of files) {
  const match = file.match(/^(\d{14})_([a-z0-9_]+)\.sql$/);
  if (!match) fail(`Migration filename must match YYYYMMDDHHMMSS_name.sql: ${file}`);
  const version = match[1];
  if (versions.has(version)) fail(`Duplicate migration version ${version}: ${versions.get(version)} and ${file}`);
  versions.set(version, file);
}

let changed = [];
let baseAvailable = false;
for (const candidate of [base, `origin/${base}`, base.replace(/^origin\//, "")]) {
  try {
    const out = execFileSync("git", ["diff", "--name-status", `${candidate}...HEAD`, "--", "supabase/migrations"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    changed = out.split(/\r?\n/).filter(Boolean).map((line) => {
      const [status, ...rest] = line.split("\t");
      return { status, file: rest.join("\t") };
    });
    baseAvailable = true;
    break;
  } catch {
    // Try next ref candidate.
  }
}

const destructivePatterns = [
  { label: "DROP TABLE", regex: /\bdrop\s+table\b/i },
  { label: "DROP COLUMN", regex: /\bdrop\s+column\b/i },
  { label: "ALTER TABLE ... DROP", regex: /\balter\s+table\b[^;]*\bdrop\b/i },
  { label: "ALTER COLUMN TYPE", regex: /\balter\s+(?:table\b[^;]*\s+)?column\b[^;]*\btype\b/i },
  { label: "RENAME COLUMN/TABLE", regex: /\brename\s+(?:column|to)\b/i },
  { label: "TRUNCATE", regex: /\btruncate\b/i },
  { label: "DELETE FROM", regex: /\bdelete\s+from\b/i },
  { label: "DROP SCHEMA", regex: /\bdrop\s+schema\b/i },
  { label: "DROP FUNCTION/POLICY/TRIGGER", regex: /\bdrop\s+(?:function|policy|trigger)\b/i },
  { label: "DROP BUCKET", regex: /\bdelete\s+from\s+storage\.buckets\b/i },
];

let violations = 0;
if (baseAvailable) {
  for (const entry of changed) {
    if (entry.status.startsWith("A")) {
      const full = path.join(ROOT, entry.file);
      if (!fs.existsSync(full)) continue;
      const lines = fs.readFileSync(full, "utf8").split(/\r?\n/);
      lines.forEach((line, index) => {
        const code = line.replace(/--.*$/, "");
        if (!code.trim()) return;
        for (const pattern of destructivePatterns) {
          if (pattern.regex.test(code)) {
            violations += 1;
            console.error(`✖ ${entry.file}:${index + 1}: destructive ${pattern.label}. Prefer expand-and-contract; destructive changes require a separate owner-approved release.`);
          }
        }
      });
    } else if (entry.status.startsWith("M") || entry.status.startsWith("R") || entry.status.startsWith("D")) {
      violations += 1;
      console.error(`✖ ${entry.file}: existing migrations are immutable (${entry.status}). Add a new timestamped migration instead.`);
    }
  }
} else {
  console.log(`Migration diff check skipped: git base "${base}" not available locally (CI fetches origin/main).`);
}

if (violations > 0) fail(`Migration safety check failed with ${violations} violation(s).`);
console.log(
  `Migration safety check passed: ${files.length} migration file(s), ${baseAvailable ? `${changed.length} changed vs ${base}` : "baseline naming validated"}.`,
);

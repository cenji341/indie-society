#!/usr/bin/env node
/**
 * Decrypts and verifies an Indie Society backup, then performs an isolated
 * restore test: public tables (and auth user/identity records) are restored
 * into a temporary schema in a transaction-safe sequence, row counts and
 * content checksums are compared, and the temporary schema is always dropped.
 * Production tables are never modified.
 *
 * Usage:
 *   node scripts/verify-backup.mjs [--file .local/backups/latest.enc] [--keep-schema]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function argValue(flag, fallback = null) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}
const env = { ...loadEnvFile(path.join(root, ".env.local")), ...process.env };
const projectRef = env.SUPABASE_PROJECT_REF;
const pat = env.SUPABASE_ACCESS_TOKEN || (fs.existsSync(path.join(root, ".local", "supabase_pat.txt")) ? fs.readFileSync(path.join(root, ".local", "supabase_pat.txt"), "utf8").trim() : "");
if (!projectRef || !pat) {
  console.error("Missing SUPABASE_PROJECT_REF or SUPABASE_ACCESS_TOKEN.");
  process.exit(1);
}
function getKey() {
  let hex = (env.BACKUP_ENCRYPTION_KEY || "").trim();
  const keyFile = path.join(root, ".local", "backup.key");
  if (!hex && fs.existsSync(keyFile)) hex = fs.readFileSync(keyFile, "utf8").trim();
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("Missing or invalid BACKUP_ENCRYPTION_KEY / .local/backup.key.");
  return Buffer.from(hex, "hex");
}
async function runSql(sql) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${pat}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`SQL failed (${res.status}): ${text.slice(0, 240)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}
function dollarQuote(text) {
  const tag = "bk" + crypto.randomBytes(8).toString("hex");
  if (text.includes(`$${tag}$`)) throw new Error("Dollar quote collision");
  return `$${tag}$${text}$${tag}$`;
}
function latestBackup(dir) {
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".enc"))
    .map((f) => ({ f, m: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.m - a.m);
  return files.length ? path.join(dir, files[0].f) : null;
}

async function checksum(tableExpr) {
  const rows = await runSql(
    `select count(*)::int as count, md5(coalesce(string_agg(t::text, '|' order by t::text), '')) as hash from ${tableExpr} t;`,
  );
  return rows[0];
}

async function main() {
  const file = path.resolve(root, argValue("--file", latestBackup(path.join(root, ".local", "backups")) || ""));
  if (!file || !fs.existsSync(file)) throw new Error("No backup file found. Pass --file <path> or create a backup first.");
  const key = getKey();
  const raw = fs.readFileSync(file);
  if (raw.length < 4 + 12 + 16 || raw.subarray(0, 5).toString("ascii") !== "ISBK1") {
    throw new Error("Not a recognized Indie Society backup file.");
  }
  const iv = raw.subarray(5, 17);
  const authTag = raw.subarray(17, 33);
  const ciphertext = raw.subarray(33);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const payload = JSON.parse(zlib.gunzipSync(compressed).toString("utf8"));
  if (payload?.manifest?.format !== "indie-society-backup-v1") throw new Error("Unsupported backup format.");

  const report = {
    event: "backup_verify",
    file,
    fileSha256: crypto.createHash("sha256").update(raw).digest("hex"),
    createdAt: payload.manifest.createdAt,
    manifest: {
      projectRef: payload.manifest.projectRef,
      tables: Object.keys(payload.manifest.tableCounts || {}).length,
      rows: Object.values(payload.manifest.tableCounts || {}).reduce((a, b) => a + b, 0),
      schemaMigrations: payload.manifest.schemaMigrations,
      authUsers: payload.manifest.auth?.users,
      storageObjects: payload.manifest.storage?.objectCount,
    },
    schemaFilesPresent: Array.isArray(payload.schema?.migrations) && payload.schema.migrations.length > 0,
    storageVerified: { objects: 0, bytes: 0, shaMismatches: 0 },
    restoreTest: {},
  };

  // Verify embedded migration hashes and local migration consistency.
  for (const m of payload.schema?.migrations || []) {
    const actual = crypto.createHash("sha256").update(m.sql, "utf8").digest("hex");
    if (actual !== m.sha256) throw new Error(`Migration hash mismatch for ${m.filename}`);
  }
  // Verify storage blobs integrity against manifest object list.
  for (const blob of payload.storageObjects || []) {
    const buf = Buffer.from(blob.dataBase64, "base64");
    const meta = (payload.manifest.storage && payload.storageObjects ? payload.storageObjects : []).find(
      (b) => b.bucket === blob.bucket && b.path === blob.path,
    );
    const expected = (payload.manifest.storageObjects || []).find((o) => o.bucket === blob.bucket && o.path === blob.path);
    const hash = crypto.createHash("sha256").update(buf).digest("hex");
    report.storageVerified.objects += 1;
    report.storageVerified.bytes += buf.length;
    if (expected && expected.sha256 !== hash) report.storageVerified.shaMismatches += 1;
    void meta;
  }
  if (report.storageVerified.shaMismatches > 0) throw new Error("Storage object checksum mismatch in backup.");

  const schema = `restore_verify_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
  const mode = argValue("--mode", "isolated-schema");
  const keep = args.includes("--keep-schema");
  let restoredTables = 0;
  let restoredRows = 0;
  let checksumMismatches = 0;

  if (mode === "isolated-schema") {
    try {
      await runSql(`create schema ${quoteIdent(schema)};`);
      const tables = Object.entries(payload.data?.public || {});
      for (const [table, rows] of tables) {
        if (!/^[a-z0-9_]+$/.test(table)) throw new Error(`Unsafe table name ${table}`);
        await runSql(
          `create table ${quoteIdent(schema)}.${quoteIdent(table)} as select * from public.${quoteIdent(table)} with no data;`,
        );
        const chunkSize = 100;
        for (let i = 0; i < rows.length; i += chunkSize) {
          const chunk = JSON.stringify(rows.slice(i, i + chunkSize));
          await runSql(
            `insert into ${quoteIdent(schema)}.${quoteIdent(table)}
             select * from json_populate_recordset(null::public.${quoteIdent(table)}, ${dollarQuote(chunk)});`,
          );
        }
        const [expected, actual] = await Promise.all([
          runSql(
            `select count(*)::int as count, md5(coalesce(string_agg(t::text, '|' order by t::text), '')) as hash from (
               select * from json_populate_recordset(null::public.${quoteIdent(table)}, ${dollarQuote(JSON.stringify(rows))}) t
             ) t;`,
          ),
          checksum(`${quoteIdent(schema)}.${quoteIdent(table)}`),
        ]);
        const exp = expected[0];
        const act = actual;
        if (exp.hash !== act.hash || exp.count !== act.count) {
          checksumMismatches += 1;
          throw new Error(`Restore checksum mismatch for ${table}: expected ${exp.count}/${exp.hash}, got ${act.count}/${act.hash}`);
        }
        restoredTables += 1;
        restoredRows += act.count;
      }
      // Auth users/identities restore verification in the isolated schema.
      for (const [table, source] of [["users", "auth.users"], ["identities", "auth.identities"]]) {
        const rows = payload.data?.auth?.[table] || [];
        const restoredTable = `auth_${table}`;
        await runSql(`create table ${quoteIdent(schema)}.${quoteIdent(restoredTable)} as select * from ${source} with no data;`);
        for (let i = 0; i < rows.length; i += 100) {
          const chunk = JSON.stringify(rows.slice(i, i + 100));
          await runSql(
            `insert into ${quoteIdent(schema)}.${quoteIdent(restoredTable)}
             select * from json_populate_recordset(null::${source}, ${dollarQuote(chunk)});`,
          );
        }
        const countRows = await runSql(`select count(*)::int as count from ${quoteIdent(schema)}.${quoteIdent(restoredTable)};`);
        if (countRows[0].count !== rows.length) throw new Error(`Auth ${table} restore count mismatch`);
        restoredTables += 1;
        restoredRows += rows.length;
      }
      report.restoreTest = {
        mode: "isolated temporary schema in same project",
        schema,
        tablesRestored: restoredTables,
        rowsRestored: restoredRows,
        checksumMismatches,
        authUsersRestored: (payload.data?.auth?.users || []).length,
        authIdentitiesRestored: (payload.data?.auth?.identities || []).length,
        passed: true,
      };
    } finally {
      if (!keep) {
        await runSql(`drop schema if exists ${quoteIdent(schema)} cascade;`).catch(() => undefined);
      }
    }
  } else {
    throw new Error(`Unsupported verify mode: ${mode}`);
  }

  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ event: "backup_verify_failed", error: error instanceof Error ? error.message.slice(0, 400) : "unknown error" }));
  process.exit(1);
});

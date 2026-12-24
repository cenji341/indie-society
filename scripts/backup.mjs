#!/usr/bin/env node
/**
 * Creates an encrypted logical backup of the Indie Society production data.
 *
 * Scope:
 *  - Every public table (all rows, chunked, RLS bypassed via Management API).
 *  - Auth users + identities metadata (including password hashes) for recovery.
 *  - Storage bucket definitions, object metadata, and the actual stored objects.
 *  - All schema migration files from supabase/migrations plus applied versions.
 *
 * Output is a single AES-256-GCM encrypted file (ISBK1 header). It contains
 * private data and must never be committed to Git or uploaded to public storage.
 * The encryption key is supplied via BACKUP_ENCRYPTION_KEY (64 hex chars) or a
 * local gitignored .local/backup.key file.
 *
 * Usage:
 *   node scripts/backup.mjs [--out .local/backups/name.enc] [--prune-local-days 90]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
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
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const projectRef = env.SUPABASE_PROJECT_REF;
const pat = env.SUPABASE_ACCESS_TOKEN || (fs.existsSync(path.join(root, ".local", "supabase_pat.txt")) ? fs.readFileSync(path.join(root, ".local", "supabase_pat.txt"), "utf8").trim() : "");
const storageKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_KEY;
if (!url || !projectRef || !pat || !storageKey) {
  console.error("Missing required backup configuration (Supabase URL/ref/tokens).");
  process.exit(1);
}

function getEncryptionKey() {
  let hex = (env.BACKUP_ENCRYPTION_KEY || "").trim();
  const keyFile = path.join(root, ".local", "backup.key");
  if (!hex && fs.existsSync(keyFile)) hex = fs.readFileSync(keyFile, "utf8").trim();
  if (!hex) {
    hex = crypto.randomBytes(32).toString("hex");
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    fs.writeFileSync(keyFile, hex, { encoding: "ascii", mode: 0o600 });
    console.error("Generated a new local backup key at .local/backup.key (store a copy in a password manager; never commit it).");
  }
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error("BACKUP_ENCRYPTION_KEY must be 64 hex characters (32 bytes).");
  }
  return Buffer.from(hex, "hex");
}

async function runSql(sql) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${pat}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: sql }),
      signal: AbortSignal.timeout(60000),
    });
    const text = await res.text();
    if (res.ok) {
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    }
    if (attempt === 3) throw new Error(`Management API SQL failed (${res.status}): ${text.slice(0, 300)}`);
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
}

function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}
async function listTables() {
  const rows = await runSql(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name;",
  );
  return rows.map((r) => r.table_name).filter((t) => /^[a-z0-9_]+$/.test(t));
}

async function primaryKeyColumns(table) {
  const rows = await runSql(
    `select a.attname as col
       from pg_index i
       join pg_class c on c.oid = i.indrelid
       join pg_namespace n on n.oid = c.relnamespace
       join unnest(i.indkey) with ordinality as k(attnum, ord) on true
       join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
      where n.nspname = 'public' and c.relname = '${table}' and i.indisprimary
      order by k.ord;`,
  );
  return rows.map((r) => r.col).filter((c) => /^[a-z0-9_]+$/.test(c));
}

async function exportTable(table, chunkSize = 400) {
  const pk = await primaryKeyColumns(table);
  const orderBy = pk.length > 0 ? pk.map(quoteIdent).join(", ") : "ctid";
  const rows = [];
  for (let offset = 0; ; offset += chunkSize) {
    const sql = `select coalesce(json_agg(row_to_json(t)), '[]'::json) as rows
      from (select * from public.${quoteIdent(table)} order by ${orderBy} limit ${chunkSize} offset ${offset}) t;`;
    const result = await runSql(sql);
    const batch = Array.isArray(result?.[0]?.rows) ? result[0].rows : [];
    rows.push(...batch);
    if (batch.length < chunkSize) break;
  }
  return rows;
}

async function storageApi(pathname, init = {}) {
  const res = await fetch(`${url.replace(/\/+$/, "")}/storage/v1/${pathname}`, {
    ...init,
    headers: {
      apikey: storageKey,
      Authorization: `Bearer ${storageKey}`,
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(30000),
  });
  return res;
}

async function listStorageFiles(bucket, prefix = "") {
  const files = [];
  const limit = 1000;
  for (let offset = 0; ; offset += limit) {
    const res = await storageApi(`object/list/${encodeURIComponent(bucket)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefix, limit, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!res.ok) throw new Error(`Storage list failed for ${bucket}/${prefix}: ${res.status}`);
    const entries = await res.json();
    if (!Array.isArray(entries) || entries.length === 0) break;
    for (const entry of entries) {
      const fullPath = `${prefix}${entry.name}`;
      if (entry.id === null || entry.id === undefined) {
        const nested = await listStorageFiles(bucket, `${fullPath}/`);
        files.push(...nested);
      } else {
        files.push({
          path: fullPath,
          size: typeof entry.metadata?.size === "number" ? entry.metadata.size : null,
          mimetype: entry.metadata?.mimetype ?? null,
          updatedAt: entry.updated_at ?? null,
        });
      }
    }
    if (entries.length < limit) break;
  }
  return files;
}

async function exportStorage(buckets) {
  const objects = [];
  const blobs = [];
  let totalBytes = 0;
  let totalStoredBytes = 0;
  for (const bucket of buckets) {
    const files = await listStorageFiles(bucket.name);
    for (const file of files) {
      const encodedPath = file.path.split("/").map(encodeURIComponent).join("/");
      const res = await storageApi(`object/${encodeURIComponent(bucket.name)}/${encodedPath}`);
      if (!res.ok) throw new Error(`Storage download failed for ${bucket.name}/${file.path}: ${res.status}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
      objects.push({
        bucket: bucket.name,
        path: file.path,
        size: buffer.length,
        declaredSize: file.size,
        mimetype: file.mimetype,
        updatedAt: file.updatedAt,
        sha256,
      });
      blobs.push({ bucket: bucket.name, path: file.path, dataBase64: buffer.toString("base64") });
      totalBytes += buffer.length;
    }
    totalStoredBytes += files.reduce((sum, f) => sum + (f.size || 0), 0);
  }
  return { objects, blobs, totalBytes, totalStoredBytes };
}

function pruneLocalBackups(dir, days) {
  if (!fs.existsSync(dir)) return [];
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const removed = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".enc")) continue;
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.mtimeMs < cutoff) {
      fs.unlinkSync(full);
      removed.push(name);
    }
  }
  return removed;
}

function gitCommit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

async function main() {
  const key = getEncryptionKey();
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const outFile = path.resolve(root, argValue("--out", path.join(".local", "backups", `indie-society-${stamp}.enc`)));
  fs.mkdirSync(path.dirname(outFile), { recursive: true });

  const [migrationRows, tableNames, bucketsRows, authUsersRows, authIdentitiesRows, storageMetadataRows, sequenceRows] = await Promise.all([
    runSql("select version, name from supabase_migrations.schema_migrations order by version;").catch(() => []),
    listTables(),
    runSql("select id, name, public, file_size_limit, allowed_mime_types, created_at, updated_at from storage.buckets order by id;"),
    runSql(
      `select id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, invited_at,
              confirmation_token, confirmation_sent_at, recovery_token, recovery_sent_at,
              email_change_token_new, email_change, email_change_sent_at, last_sign_in_at,
              raw_app_meta_data, raw_user_meta_data, created_at, updated_at, phone, phone_confirmed_at,
              phone_change, phone_change_token, phone_change_sent_at, confirmed_at,
              email_change_confirm_status, banned_until, reauthentication_token, reauthentication_sent_at,
              is_sso_user, deleted_at, is_anonymous
         from auth.users order by id;`,
    ),
    runSql("select provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, email, id from auth.identities order by id;"),
    runSql("select id, bucket_id, name, owner, owner_id, metadata, path_tokens, version, created_at, updated_at, last_accessed_at from storage.objects order by bucket_id, name;"),
    runSql("select sequencename, last_value from pg_sequences where schemaname = 'public' order by sequencename;"),
  ]);

  const publicData = {};
  const tableCounts = {};
  for (const table of tableNames) {
    const rows = await exportTable(table);
    publicData[table] = rows;
    tableCounts[table] = rows.length;
  }

  const storage = await exportStorage(bucketsRows);
  const migrationFiles = fs
    .readdirSync(path.join(root, "supabase", "migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((filename) => {
      const sql = fs.readFileSync(path.join(root, "supabase", "migrations", filename), "utf8");
      return { filename, sha256: crypto.createHash("sha256").update(sql).digest("hex"), sql };
    });

  const manifest = {
    format: "indie-society-backup-v1",
    createdAt,
    projectRef,
    gitCommit: gitCommit(),
    schemaMigrations: migrationFiles.length,
    appliedMigrations: migrationRows,
    tableCounts,
    auth: {
      users: authUsersRows.length,
      identities: authIdentitiesRows.length,
    },
    storage: {
      bucketCount: bucketsRows.length,
      objectCount: storage.objects.length,
      objectBytes: storage.totalBytes,
      storedMetadataBytes: storage.totalStoredBytes,
    },
    sequences: sequenceRows,
    encryption: "AES-256-GCM",
  };

  const payload = {
    manifest,
    schema: {
      migrations: migrationFiles,
      appliedMigrations: migrationRows,
    },
    data: {
      public: publicData,
      auth: { users: authUsersRows, identities: authIdentitiesRows },
      storage: {
        buckets: bucketsRows,
        objects: storageMetadataRows,
      },
    },
    storageObjects: storage.blobs,
  };

  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(payload), "utf8"), { level: 9 });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const fileBytes = Buffer.concat([Buffer.from("ISBK1"), iv, authTag, ciphertext]);
  fs.writeFileSync(outFile, fileBytes);
  try {
    fs.chmodSync(outFile, 0o600);
  } catch {}

  const localPruneDays = Number(argValue("--prune-local-days", "90"));
  const pruned = Number.isFinite(localPruneDays) && localPruneDays > 0 ? pruneLocalBackups(path.dirname(outFile), localPruneDays) : [];

  const summary = {
    event: "backup_complete",
    file: outFile,
    bytes: fileBytes.length,
    sha256: crypto.createHash("sha256").update(fileBytes).digest("hex"),
    manifest,
    prunedLocalBackups: pruned,
  };
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ event: "backup_failed", error: error instanceof Error ? error.message.slice(0, 300) : "unknown error" }));
  process.exit(1);
});

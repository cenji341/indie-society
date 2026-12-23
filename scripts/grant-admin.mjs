#!/usr/bin/env node
/**
 * Trusted local bootstrap for the first Indie Society administrator.
 *
 * Usage (on the operator's machine, never exposed as a web endpoint):
 *   pnpm admin:grant --email you@example.com
 *   pnpm admin:grant --user-id <auth-user-uuid>
 *   pnpm admin:grant --email you@example.com --dry-run
 *
 * Requirements enforced:
 *   - Target account must already exist and have a verified email address.
 *   - Target profile must exist (created automatically at signup).
 *   - Uses the server-only service-role key from .env.local (reads keys from the
 *     environment first; never prints them).
 *   - Records an append-only audit entry and an in-app notification.
 *
 * Privileged secrets are read from NEXT_PUBLIC_SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY (falling back to SUPABASE_SECRET_KEY). Never commit
 * .env.local and never expose those values in client-side code.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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
const args = process.argv.slice(2);
const flag = (name) => {
  const idx = args.indexOf(name);
  if (idx === -1) return null;
  const value = args[idx + 1];
  if (!value || value.startsWith("--")) return "";
  return value.trim();
};
const email = flag("--email");
const userId = flag("--user-id");
const dryRun = args.includes("--dry-run");
const maskedEmail = (value) => value.replace(/^(.).*(@.*)$/, "$1***$2");

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

async function main() {
  if (!email && !userId) {
    fail("Usage: pnpm admin:grant --email <verified-email> [--dry-run]  |  --user-id <uuid>");
  }
  if (email === "" || userId === "") fail("Provide a value after --email or --user-id.");

  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
  if (!url) fail("NEXT_PUBLIC_SUPABASE_URL is missing from .env.local.");
  if (!serviceKey) fail("SUPABASE_SERVICE_ROLE_KEY is missing from .env.local (server-only secret).");

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  // Locate the target account and require email verification.
  let user = null;
  if (userId) {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error || !data.user) fail("No auth user found for that --user-id.");
    user = data.user;
  } else {
    for (let page = 1; page <= 50 && !user; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) fail(`Could not list auth users: ${error.message}`);
      user = data.users.find((candidate) => candidate.email?.toLowerCase() === email.toLowerCase()) ?? null;
      if (data.users.length < 200) break;
    }
    if (!user) fail("No auth user found with that email. Create and verify the account first.");
  }

  if (!user.email_confirmed_at) {
    fail("Target account email is not verified yet. Verify the email before granting administrator access.");
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id, username, display_name, role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) fail(`Could not read the target profile: ${profileError.message}`);
  if (!profile) fail("Target profile is missing. Ask the user to sign in once so the database trigger creates it.");

  console.log(`Target: ${profile.display_name} (@${profile.username}) · ${maskedEmail(user.email)}`);
  console.log(`Current role: ${profile.role}`);

  if (profile.role === "admin") {
    console.log("✔ This account is already an administrator. Nothing to do.");
    return;
  }

  if (dryRun) {
    console.log("Dry run: would grant administrator role. No changes made.");
    return;
  }

  // profiles.role is protected by a trigger; service_role is trusted for this
  // explicit local bootstrap (the trigger permits service_role / explicit flag).
  const { error: updateError } = await admin.from("profiles").update({ role: "admin" }).eq("id", user.id);
  if (updateError) fail(`Role update failed: ${updateError.message}`);

  const { error: auditError } = await admin.from("moderation_audit_logs").insert({
    actor_id: null,
    action: "admin_bootstrapped",
    previous_status: profile.role,
    new_status: "admin",
    metadata: { method: "local_cli", target_user_id: user.id, target_username: profile.username },
  });
  if (auditError) {
    // The role was already granted; report the audit failure loudly so the operator can reconcile.
    fail(`Administrator role granted, but writing the audit entry failed: ${auditError.message}`);
  }

  await admin.from("notifications").insert({
    user_id: user.id,
    type: "role_changed",
    title: "Your account role was updated",
    body: "You have been granted administrator access via the trusted setup process. You can now open Moderation from the account menu.",
    link_path: "/admin",
    metadata: { role: "admin", method: "local_cli" },
  });

  console.log("✔ Administrator role granted and recorded in the audit log.");
  console.log("  Next: sign in at /login and open /admin (or refresh the page if already signed in).");
}

main().catch((error) => fail(error instanceof Error ? error.message : "Unexpected error"));

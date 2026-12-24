#!/usr/bin/env node
/**
 * Manual, read-only operations status summary (low request volume, no writes):
 * production health, email outbox budget/backlog (via service role RPC), recent
 * production deploy runs (GitHub CLI if authenticated). Netlify credits and
 * Resend usage are not exposed via the configured tokens and must be checked in
 * their dashboards; see docs/OPERATIONS_MONITORING.md.
 */
import { execFileSync } from "node:child_process";
import { loadEnvironment } from "./lib/env.mjs";

const output = { generatedAt: new Date().toISOString() };
let failed = false;

try {
  const res = await fetch("https://indiesociety.online/api/health", { signal: AbortSignal.timeout(15000) });
  const body = await res.json();
  output.health = { http: res.status, status: body.status, environment: body.environment, checks: body.checks };
  if (res.status !== 200 || body.status !== "ok") failed = true;
} catch (error) {
  output.health = { error: error instanceof Error ? error.message : "failed" };
  failed = true;
}

try {
  const { env } = loadEnvironment("production");
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) {
    const res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/rpc/get_email_outbox_stats`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(15000),
    });
    const body = await res.json().catch(() => null);
    output.emailOutbox = res.ok ? body : { error: `HTTP ${res.status}` };
  } else {
    output.emailOutbox = { error: "production ops env not configured locally" };
  }
} catch (error) {
  output.emailOutbox = { error: error instanceof Error ? error.message : "failed" };
}

try {
  const raw = execFileSync(
    "gh",
    [
      "run",
      "list",
      "--repo",
      "cenji341/indie-society",
      "--workflow",
      "deploy.yml",
      "--limit",
      "30",
      "--json",
      "createdAt,event,conclusion,status",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 20000 },
  );
  const runs = JSON.parse(raw);
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent = runs.filter((run) => Date.parse(run.createdAt) >= cutoff);
  output.productionDeployRunsLast30Days = recent.length;
  output.productionDeployFailuresLast30Days = recent.filter((run) => run.conclusion && run.conclusion !== "success").length;
} catch {
  output.productionDeployRunsLast30Days = "unavailable (run `gh auth login` or check GitHub Actions manually)";
}

console.log(JSON.stringify(output, null, 2));
process.exit(failed ? 1 : 0);

#!/usr/bin/env node
/**
 * Read-only production smoke test. Never creates, updates or deletes data.
 * Usage: pnpm smoke:prod [--base https://indiesociety.online] [--wait-seconds 0]
 */
import { flagValue } from "./lib/env.mjs";

const args = process.argv.slice(2);
const base = (flagValue(args, "--base", "https://indiesociety.online") || "https://indiesociety.online").replace(/\/+$/, "");
const waitSeconds = Number(flagValue(args, "--wait-seconds", "0") || 0);
const requireEnvironment = args.includes("--require-environment");

const checks = {};
let failed = false;
function record(name, ok, detail) {
  checks[name] = { ok, ...(detail ? { detail } : {}) };
  if (!ok) failed = true;
  console.log(`${ok ? "✔" : "✖"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function get(pathname, init = {}) {
  return fetch(`${base}${pathname}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    headers: { "User-Agent": "IndieSocietyReadOnlySmoke/1.0", ...(init.headers || {}) },
    ...init,
  });
}

const attempts = waitSeconds > 0 ? Math.max(1, Math.ceil(waitSeconds / 10)) : 1;
let healthResponse = null;
for (let attempt = 1; attempt <= attempts; attempt++) {
  try {
    healthResponse = await get("/api/health");
    if (healthResponse.ok) break;
  } catch {
    healthResponse = null;
  }
  if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 10_000));
}

try {
  if (!healthResponse) throw new Error("no response");
  const healthText = await healthResponse.text();
  let health = null;
  try {
    health = JSON.parse(healthText);
  } catch {
    health = null;
  }
  const environmentOk = !requireEnvironment || health?.environment === "production";
  const healthOk =
    healthResponse.status === 200 &&
    health?.status === "ok" &&
    environmentOk &&
    health?.checks?.database === "ok" &&
    health?.checks?.email_delivery === "ok" &&
    health?.checks?.site_url === "configured_https" &&
    health?.checks?.email_provider === "configured" &&
    health?.checks?.email_worker_auth === "configured";
  record("health", Boolean(healthOk), `HTTP ${healthResponse.status}, status=${health?.status}, env=${health?.environment}, db=${health?.checks?.database}, email=${health?.checks?.email_delivery}`);
  if (/(sb_secret_|re_[A-Za-z0-9]{10,}|eyJ[A-Za-z0-9_-]{20,}|SUPABASE_ACCESS_TOKEN)/.test(healthText)) {
    record("health_no_secrets", false, "response appeared to contain secret-like content");
  } else {
    record("health_no_secrets", true);
  }
} catch (error) {
  record("health", false, error instanceof Error ? error.message : "request failed");
}

try {
  const res = await get("/");
  const html = await res.text();
  record("home", res.status === 200 && /Indie Society/i.test(html), `HTTP ${res.status}`);
  record("csp", Boolean(res.headers.get("content-security-policy")), "Content-Security-Policy header present");
  record("no_x_powered_by", !res.headers.get("x-powered-by"));
  record("hsts", Boolean(res.headers.get("strict-transport-security")));
  record("not_noindex", !/noindex/i.test(res.headers.get("x-robots-tag") ?? ""));
} catch (error) {
  record("home", false, error instanceof Error ? error.message : "request failed");
}

try {
  const res = await get("/robots.txt");
  const text = await res.text();
  record("robots", res.status === 200 && text.includes(`Sitemap: ${base}/sitemap.xml`) && text.includes("Disallow: /admin"), `HTTP ${res.status}`);
} catch (error) {
  record("robots", false, error instanceof Error ? error.message : "request failed");
}

try {
  const res = await get("/sitemap.xml");
  const text = await res.text();
  record("sitemap", res.status === 200 && text.includes(base), `HTTP ${res.status}`);
} catch (error) {
  record("sitemap", false, error instanceof Error ? error.message : "request failed");
}

try {
  const res = await fetch("https://www.indiesociety.online/", { redirect: "manual", signal: AbortSignal.timeout(15000) });
  const location = res.headers.get("location") ?? "";
  record("www_redirect", [301, 308].includes(res.status) && location.startsWith("https://indiesociety.online"), `HTTP ${res.status} -> ${location}`);
} catch (error) {
  record("www_redirect", false, error instanceof Error ? error.message : "request failed");
}

console.log(JSON.stringify({ base, failed, checks }, null, 2));
process.exit(failed ? 1 : 0);

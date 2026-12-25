#!/usr/bin/env node
/**
 * Read-only smoke verification for the Cloudflare staging Worker.
 * Never uses production credentials. Safe to run repeatedly.
 *
 * Usage: node scripts/staging-smoke.mjs [--base https://indie-society-staging...]
 */
const args = process.argv.slice(2);
const baseFlag = args.indexOf("--base");
const base = (baseFlag !== -1 ? args[baseFlag + 1] : "https://indie-society-staging.crazzycarter341.workers.dev")
  .replace(/\/+$/, "");

if (!/^https:\/\/indie-society-staging\./.test(base) && !/^http:\/\/localhost:\d+$/.test(base)) {
  console.error("Refusing staging smoke against a non-staging base URL.");
  process.exit(1);
}

const checks = [];
function record(name, ok, details = "") {
  checks.push({ name, ok, details });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${details ? ` — ${details}` : ""}`);
}

async function get(path) {
  const started = Date.now();
  const res = await fetch(base + path, { redirect: "manual" });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, ms: Date.now() - started };
}

const health = await get("/api/health");
let healthBody = {};
try {
  healthBody = JSON.parse(health.text);
} catch {
  healthBody = {};
}
record(
  "health ok + staging + isolated dev Supabase",
  health.status === 200 &&
    healthBody.status === "ok" &&
    healthBody.environment === "staging" &&
    healthBody.checks?.database === "ok" &&
    healthBody.checks?.email_provider === "not_configured" &&
    String(healthBody.canonical_origin || "").includes("indie-society-staging"),
  `status=${health.status} env=${healthBody.environment} db=${healthBody.checks?.database}`,
);
record("health noindex", (health.headers.get("x-robots-tag") || "").includes("noindex"));
record("health CSP", Boolean(health.headers.get("content-security-policy")));

for (const path of ["/", "/films", "/series", "/filmmakers", "/support", "/login", "/signup"]) {
  const res = await get(path);
  record(`GET ${path} 200 + noindex`, res.status === 200 && (res.headers.get("x-robots-tag") || "").includes("noindex"), `status=${res.status}`);
  if (path === "/support") {
    record("support links existing Ko-fi", res.text.includes("https://ko-fi.com/cenji") && res.text.includes("Support Independent Film"));
  }
  if (path === "/login") {
    record(
      "login shows Google/Discord/email options",
      res.text.includes("Continue with Google") && res.text.includes("Continue with Discord") && res.text.includes("Email"),
    );
  }
  if (path === "/") {
    const media = [...res.text.matchAll(/\/media\/[^"'\\ ?]+/g)].map((match) => match[0]);
    record("home uses /media responsive images", media.length > 0, `${media.length} media references`);
  }
}

for (const path of ["/dashboard", "/admin", "/submit"]) {
  const res = await get(path);
  record(`${path} redirects anonymous to login`, res.status === 307 && (res.headers.get("location") || "").startsWith("/login"), `status=${res.status} location=${res.headers.get("location") || ""}`);
}

const robots = await get("/robots.txt");
record("robots disallows staging crawl", robots.status === 200 && robots.text.includes("Disallow: /"), robots.text.split(/\r?\n/).filter(Boolean).join(" | "));

const cronUnauth = await fetch(base + "/api/cron/email", { method: "POST" });
record("cron rejects unauthenticated request", cronUnauth.status === 401, `status=${cronUnauth.status}`);

const callbackError = await get("/auth/callback?error=access_denied");
record(
  "OAuth cancel callback shows safe cancelled message",
  callbackError.status === 307 && (callbackError.headers.get("location") || "").includes("Sign-in%20was%20cancelled"),
  `location=${callbackError.headers.get("location") || ""}`,
);

const failed = checks.filter((check) => !check.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} staging smoke checks passed.`);
if (failed.length > 0) process.exit(1);

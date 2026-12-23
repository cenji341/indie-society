import fs from "node:fs";
import path from "node:path";

/**
 * Manually runs the authenticated transactional-email worker route.
 * Reads CRON_SECRET and NEXT_PUBLIC_SITE_URL from .env.local (or the process
 * environment). Never prints secrets; safe to run locally or against production
 * from an operator workstation.
 */
function loadEnv() {
  const file = path.resolve(process.cwd(), ".env.local");
  const fromFile = {};
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      if (!line || line.startsWith("#") || !line.includes("=")) continue;
      const idx = line.indexOf("=");
      fromFile[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
  return { ...fromFile, ...process.env };
}

const env = loadEnv();
const secret = (env.CRON_SECRET ?? "").trim();
if (!secret) {
  console.error("CRON_SECRET is not set. Configure it in .env.local or the environment first.");
  process.exit(1);
}
const siteUrl = (env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const limitArg = process.argv[2];
const limit = limitArg && /^\d+$/.test(limitArg) ? `?limit=${encodeURIComponent(limitArg)}` : "";

const response = await fetch(`${siteUrl}/api/cron/email${limit}`, {
  method: "POST",
  headers: { Authorization: `Bearer ${secret}` },
});
const text = await response.text();
console.log(`Worker response (${response.status}): ${text}`);
if (!response.ok) process.exit(1);

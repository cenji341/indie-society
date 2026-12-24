#!/usr/bin/env node
/**
 * Validates local environment files without printing secrets.
 * Run: pnpm env:check
 */
import fs from "node:fs";
import path from "node:path";
import { ENV_FILES, ROOT, loadEnvironment } from "./lib/env.mjs";

const rows = [];
let failed = false;
for (const kind of ["development", "test", "staging", "production"]) {
  const file = path.join(ROOT, ENV_FILES[kind]);
  if (!fs.existsSync(file) && kind === "production") {
    rows.push({ environment: kind, file: ENV_FILES[kind], status: "optional (ops/CI env not present locally)" });
    continue;
  }
  try {
    const loaded = loadEnvironment(kind);
    const emailMode = kind === "production"
      ? (loaded.env.EMAIL_DELIVERY_MODE || "resend (production default)")
      : (loaded.env.EMAIL_DELIVERY_MODE || "disabled");
    rows.push({
      environment: kind,
      file: ENV_FILES[kind],
      project: loaded.projectRef,
      site: loaded.env.NEXT_PUBLIC_SITE_URL,
      email: emailMode,
      resend_key_present: Boolean((loaded.env.RESEND_API_KEY ?? "").trim()),
      status: "ok",
    });
  } catch (error) {
    failed = true;
    rows.push({ environment: kind, file: ENV_FILES[kind], status: `FAIL: ${error instanceof Error ? error.message : String(error)}` });
  }
}
console.log(JSON.stringify(rows, null, 2));
process.exit(failed ? 1 : 0);

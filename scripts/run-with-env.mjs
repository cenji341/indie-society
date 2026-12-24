#!/usr/bin/env node
/**
 * Runs a command with an explicit, guarded Indie Society environment.
 *
 * Usage:
 *   node scripts/run-with-env.mjs <development|test|staging|production> -- <command...>
 *
 * Non-production profiles load .env.<env>.local authoritatively (overriding
 * stray shell variables) and refuse production Supabase/Resend credentials.
 */
import { spawn } from "node:child_process";
import { loadEnvironment } from "./lib/env.mjs";

const separator = process.argv.indexOf("--");
if (separator === -1 || separator < 2 || separator === process.argv.length - 1) {
  console.error("Usage: node scripts/run-with-env.mjs <development|test|staging|production> -- <command...>");
  process.exit(2);
}
const kind = process.argv[2];
const command = process.argv[separator + 1];
const args = process.argv.slice(separator + 2);

let loaded;
try {
  loaded = loadEnvironment(kind);
} catch (error) {
  console.error(`✖ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

console.log(`[env] APP_ENV=${kind} supabase=${loaded.projectRef ?? "unset"} (${loaded.file.replace(process.cwd(), ".")})`);
function quoteArg(value) {
  if (/^[A-Za-z0-9_./:=@%+-]+$/.test(value)) return value;
  return `"${value.replace(/"/g, '\\"')}"`;
}
const child =
  process.platform === "win32"
    ? spawn([command, ...args].map(quoteArg).join(" "), { stdio: "inherit", env: loaded.env, shell: true })
    : spawn(command, args, { stdio: "inherit", env: loaded.env });
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
child.on("error", (error) => {
  console.error(`✖ Failed to start command: ${error.message}`);
  process.exit(1);
});

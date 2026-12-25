import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const environments = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "environments.json"), "utf8"));

export const APP_ENVIRONMENTS = ["development", "test", "staging", "production"];
export const PRODUCTION_SUPABASE_PROJECT_REF = environments.production.supabaseProjectRef;
export const PRODUCTION_SUPABASE_URL = environments.production.supabaseUrl;
export const PRODUCTION_SITE_URL = environments.production.siteUrl;
export const PRODUCTION_SITE_HOSTS = environments.production.siteHosts;
export const DEV_SUPABASE_PROJECT_REF = environments.development.supabaseProjectRef;
export const DEV_SUPABASE_URL = environments.development.supabaseUrl;

export const ENV_FILES = {
  development: ".env.development.local",
  test: ".env.test.local",
  staging: ".env.staging.local",
  "staging-cf": ".env.staging-cloudflare.local",
  production: ".env.ops.local",
};

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function readEnvFile(file, { required = false } = {}) {
  if (!fs.existsSync(file)) {
    if (required) throw new Error(`Missing environment file: ${path.relative(ROOT, file)}. See docs/DEVELOPMENT_WORKFLOW.md.`);
    return {};
  }
  const out = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    out[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  return out;
}

export function extractSupabaseProjectRef(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    const host = url.hostname.toLowerCase();
    if (!host.endsWith(".supabase.co")) return null;
    const label = host.slice(0, -".supabase.co".length).split(".").pop() ?? "";
    return /^[a-z0-9]{16,32}$/.test(label) ? label : null;
  } catch {
    return /^[a-z0-9]{16,32}$/.test(raw.toLowerCase()) ? raw.toLowerCase() : null;
  }
}

function hostOf(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function resolveAppEnvironment(env = process.env) {
  const explicit = String(env.APP_ENV ?? "").trim().toLowerCase();
  if (explicit) {
    if (!APP_ENVIRONMENTS.includes(explicit)) {
      throw new Error(`Invalid APP_ENV "${env.APP_ENV}". Expected one of: ${APP_ENVIRONMENTS.join(", ")}.`);
    }
    return explicit;
  }
  const context = String(env.CONTEXT ?? "").trim().toLowerCase();
  if (env.NETLIFY === "true" || context) {
    if (context === "production") return "production";
    if (context === "deploy-preview" || context === "branch-deploy") return "staging";
    if (context === "dev") return "development";
  }
  if (env.NODE_ENV === "test") return "test";
  if (env.NODE_ENV === "development") return "development";
  const ref = String(env.SUPABASE_PROJECT_REF ?? "").trim() || extractSupabaseProjectRef(env.NEXT_PUBLIC_SUPABASE_URL);
  if (ref === PRODUCTION_SUPABASE_PROJECT_REF) return "production";
  const host = hostOf(env.NEXT_PUBLIC_SITE_URL);
  if (host && PRODUCTION_SITE_HOSTS.includes(host)) return "production";
  return "development";
}

export function environmentProblems(env = process.env) {
  const problems = [];
  let resolved;
  try {
    resolved = resolveAppEnvironment(env);
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
  const supabaseUrl = String(env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const urlRef = extractSupabaseProjectRef(supabaseUrl);
  const declaredRef = String(env.SUPABASE_PROJECT_REF ?? "").trim();
  const ref = declaredRef || urlRef || null;
  const host = hostOf(env.NEXT_PUBLIC_SITE_URL);

  if (declaredRef && urlRef && declaredRef !== urlRef) {
    problems.push(`SUPABASE_PROJECT_REF (${declaredRef}) does not match NEXT_PUBLIC_SUPABASE_URL project ref (${urlRef}).`);
  }
  if (resolved === "production") {
    if (ref && ref !== PRODUCTION_SUPABASE_PROJECT_REF) {
      problems.push(`Production environment is configured with non-production Supabase project ref "${ref}". Expected ${PRODUCTION_SUPABASE_PROJECT_REF}.`);
    }
    if (supabaseUrl && !urlRef) problems.push("Production NEXT_PUBLIC_SUPABASE_URL is not a Supabase project URL.");
    if (host && !PRODUCTION_SITE_HOSTS.includes(host)) {
      problems.push(`Production NEXT_PUBLIC_SITE_URL host "${host}" is not the canonical production domain.`);
    }
    if (host && String(env.NEXT_PUBLIC_SITE_URL ?? "").trim().startsWith("http://")) {
      problems.push("Production NEXT_PUBLIC_SITE_URL must use https.");
    }
    if (String(env.EMAIL_DELIVERY_MODE ?? "").trim().toLowerCase() === "file") {
      problems.push("EMAIL_DELIVERY_MODE=file (local catcher) is not allowed in production.");
    }
  } else {
    const urlHost = hostOf(supabaseUrl);
    const isLocalUrl = Boolean(urlHost && LOCAL_HOSTS.has(urlHost));
    if (ref === PRODUCTION_SUPABASE_PROJECT_REF || urlRef === PRODUCTION_SUPABASE_PROJECT_REF) {
      problems.push(`Refusing to use the production Supabase project (${PRODUCTION_SUPABASE_PROJECT_REF}) in ${resolved} environment.`);
    } else if ((ref && ref !== DEV_SUPABASE_PROJECT_REF) || (urlRef && urlRef !== DEV_SUPABASE_PROJECT_REF && !isLocalUrl)) {
      const shown = ref && ref !== DEV_SUPABASE_PROJECT_REF ? ref : urlRef;
      problems.push(`${resolved} environment points at Supabase project "${shown}", which is neither the designated isolated dev project (${DEV_SUPABASE_PROJECT_REF}) nor a local Supabase instance.`);
    }
    if (host && PRODUCTION_SITE_HOSTS.includes(host)) {
      problems.push(`Refusing to use the production site URL (${host}) in ${resolved} environment.`);
    }
    if (String(env.RESEND_API_KEY ?? "").trim()) {
      problems.push(`RESEND_API_KEY must not be present in ${resolved} environment; real Resend sends are production-only.`);
    }
    if (resolved === "staging" && String(env.NEXT_PUBLIC_ANALYTICS_DISABLED ?? "").trim().toLowerCase() === "false") {
      problems.push("Staging must keep NEXT_PUBLIC_ANALYTICS_DISABLED=true.");
    }
  }
  return problems;
}

export function assertEnvironmentSafety(env = process.env) {
  const problems = environmentProblems(env);
  if (problems.length > 0) {
    throw new Error(`Unsafe environment configuration:\n- ${problems.join("\n- ")}`);
  }
  return resolveAppEnvironment(env);
}

/**
 * Loads the environment file for a named environment. For local profiles the
 * selected file is authoritative over process.env (so stale shell/old .env
 * files cannot leak production credentials); for production ops/CI the process
 * environment wins over the local .env.ops.local file.
 */
export function loadEnvironment(kind) {
  if (!Object.hasOwn(ENV_FILES, kind)) throw new Error(`Unknown environment: ${kind}`);
  const file = path.join(ROOT, ENV_FILES[kind]);
  const fileExists = fs.existsSync(file);
  const fromFile = readEnvFile(file, { required: false });
  const appEnv = kind === "staging-cf" ? "staging" : kind;
  if (kind !== "production" && Object.keys(fromFile).length === 0) {
    // Local profiles require their env file. CI may provide the same guarded
    // variables directly in process.env with a matching APP_ENV instead.
    if (process.env.APP_ENV !== appEnv) {
      throw new Error(
        `Missing ${ENV_FILES[kind]}. Copy the template from .env.example and configure isolated ${kind} values (or set APP_ENV=${appEnv} with matching environment variables in CI).`,
      );
    }
  }
  void fileExists;
  const env =
    kind === "production"
      ? { ...fromFile, ...process.env, APP_ENV: "production" }
      : { ...process.env, ...fromFile, APP_ENV: appEnv };
  assertEnvironmentSafety(env);
  return { env, file, kind, projectRef: extractSupabaseProjectRef(env.NEXT_PUBLIC_SUPABASE_URL) || env.SUPABASE_PROJECT_REF };
}

export function flagValue(args, flag, fallback = null) {
  const index = args.indexOf(flag);
  if (index === -1) return fallback;
  const value = args[index + 1];
  if (!value || value.startsWith("--")) return "";
  return value.trim();
}

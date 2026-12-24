import environments from "../../config/environments.json";

export const APP_ENVIRONMENTS = ["development", "test", "staging", "production"] as const;
export type AppEnvironment = (typeof APP_ENVIRONMENTS)[number];

export const PRODUCTION_SUPABASE_PROJECT_REF = environments.production.supabaseProjectRef;
export const PRODUCTION_SUPABASE_URL = environments.production.supabaseUrl;
export const PRODUCTION_SITE_URL = environments.production.siteUrl;
export const PRODUCTION_SITE_HOSTS = environments.production.siteHosts;
export const DEV_SUPABASE_PROJECT_REF = environments.development.supabaseProjectRef;
export const DEV_SUPABASE_URL = environments.development.supabaseUrl;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function isAppEnvironment(value: string | undefined | null): value is AppEnvironment {
  return Boolean(value && (APP_ENVIRONMENTS as readonly string[]).includes(value));
}

/** Extracts the project ref from a Supabase URL, db host, or bare ref string. */
export function extractSupabaseProjectRef(value: string | undefined | null): string | null {
  const raw = (value ?? "").trim();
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

function siteHost(value: string | undefined | null): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Resolves the current environment. Explicit APP_ENV always wins. On Netlify,
 * CONTEXT distinguishes production from deploy previews/branch deploys. Local
 * Next.js processes fall back to NODE_ENV, then to the configured Supabase /
 * site URL so a local production build with dev credentials is never mistaken
 * for production.
 */
export function resolveAppEnvironment(env: Record<string, string | undefined> = process.env): AppEnvironment {
  const explicit = (env.APP_ENV ?? "").trim().toLowerCase();
  if (explicit) {
    if (!isAppEnvironment(explicit)) {
      throw new Error(`Invalid APP_ENV "${env.APP_ENV}". Expected one of: ${APP_ENVIRONMENTS.join(", ")}.`);
    }
    return explicit;
  }
  const context = (env.CONTEXT ?? "").trim().toLowerCase();
  if (env.NETLIFY === "true" || context) {
    if (context === "production") return "production";
    if (context === "deploy-preview" || context === "branch-deploy") return "staging";
    if (context === "dev") return "development";
  }
  if (env.NODE_ENV === "test") return "test";
  if (env.NODE_ENV === "development") return "development";
  const ref = env.SUPABASE_PROJECT_REF?.trim() || extractSupabaseProjectRef(env.NEXT_PUBLIC_SUPABASE_URL);
  if (ref === PRODUCTION_SUPABASE_PROJECT_REF) return "production";
  if (siteHost(env.NEXT_PUBLIC_SITE_URL) && PRODUCTION_SITE_HOSTS.includes(siteHost(env.NEXT_PUBLIC_SITE_URL)!)) {
    return "production";
  }
  return "development";
}

/**
 * Returns human-readable safety problems for a configuration. Non-production
 * environments must never point at the production Supabase project, production
 * site URL, or contain a Resend API key. Production must never point at the dev
 * project. Missing optional env vars are not errors here (commands that need
 * them validate separately).
 */
export function environmentProblems(env: Record<string, string | undefined> = process.env): string[] {
  const problems: string[] = [];
  let resolved: AppEnvironment;
  try {
    resolved = resolveAppEnvironment(env);
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }

  const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const urlRef = extractSupabaseProjectRef(supabaseUrl);
  const declaredRef = (env.SUPABASE_PROJECT_REF ?? "").trim();
  const ref = declaredRef || urlRef || null;
  const host = siteHost(env.NEXT_PUBLIC_SITE_URL);

  if (declaredRef && urlRef && declaredRef !== urlRef) {
    problems.push(`SUPABASE_PROJECT_REF (${declaredRef}) does not match NEXT_PUBLIC_SUPABASE_URL project ref (${urlRef}).`);
  }

  if (resolved === "production") {
    if (ref && ref !== PRODUCTION_SUPABASE_PROJECT_REF) {
      problems.push(`Production environment is configured with non-production Supabase project ref "${ref}". Expected ${PRODUCTION_SUPABASE_PROJECT_REF}.`);
    }
    if (supabaseUrl && urlRef !== PRODUCTION_SUPABASE_PROJECT_REF && !urlRef) {
      problems.push("Production NEXT_PUBLIC_SUPABASE_URL is not a Supabase project URL.");
    }
    if (host && !PRODUCTION_SITE_HOSTS.includes(host)) {
      problems.push(`Production NEXT_PUBLIC_SITE_URL host "${host}" is not the canonical production domain.`);
    }
    if (host && env.NEXT_PUBLIC_SITE_URL?.trim().startsWith("http://")) {
      problems.push("Production NEXT_PUBLIC_SITE_URL must use https.");
    }
    if ((env.EMAIL_DELIVERY_MODE ?? "").trim().toLowerCase() === "file") {
      problems.push("EMAIL_DELIVERY_MODE=file (local catcher) is not allowed in production.");
    }
  } else {
    const urlHost = supabaseUrl ? siteHost(supabaseUrl) : null;
    const isLocalUrl = Boolean(urlHost && LOCAL_HOSTS.has(urlHost));
    if (ref === PRODUCTION_SUPABASE_PROJECT_REF || urlRef === PRODUCTION_SUPABASE_PROJECT_REF) {
      problems.push(
        `Refusing to use the production Supabase project (${PRODUCTION_SUPABASE_PROJECT_REF}) in ${resolved} environment.`,
      );
    } else if ((ref && ref !== DEV_SUPABASE_PROJECT_REF) || (urlRef && urlRef !== DEV_SUPABASE_PROJECT_REF && !isLocalUrl)) {
      const shown = ref && ref !== DEV_SUPABASE_PROJECT_REF ? ref : urlRef;
      problems.push(
        `${resolved} environment points at Supabase project "${shown}", which is neither the designated isolated dev project (${DEV_SUPABASE_PROJECT_REF}) nor a local Supabase instance.`,
      );
    }
    if (host && PRODUCTION_SITE_HOSTS.includes(host)) {
      problems.push(`Refusing to use the production site URL (${host}) in ${resolved} environment.`);
    }
    if ((env.RESEND_API_KEY ?? "").trim()) {
      problems.push(`RESEND_API_KEY must not be present in ${resolved} environment; real Resend sends are production-only.`);
    }
    if ((env.NEXT_PUBLIC_ANALYTICS_DISABLED ?? "").trim().toLowerCase() === "false" && resolved === "staging") {
      problems.push("Staging must keep NEXT_PUBLIC_ANALYTICS_DISABLED=true.");
    }
  }
  return problems;
}

export function assertEnvironmentSafety(env: Record<string, string | undefined> = process.env): AppEnvironment {
  const problems = environmentProblems(env);
  if (problems.length > 0) {
    throw new Error(`Unsafe environment configuration:\n- ${problems.join("\n- ")}`);
  }
  return resolveAppEnvironment(env);
}

export function getAppEnvironment(env: Record<string, string | undefined> = process.env): AppEnvironment {
  return assertEnvironmentSafety(env);
}

export function isProductionEnvironment(env: Record<string, string | undefined> = process.env): boolean {
  return resolveAppEnvironment(env) === "production";
}

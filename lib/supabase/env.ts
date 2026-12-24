import { assertEnvironmentSafety } from "@/lib/config/environment";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

const LOCAL_SITE_URL = "http://localhost:3000";

export function hasSupabaseEnv(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
}

export function requireSupabaseEnv(): { url: string; key: string } {
  assertEnvironmentSafety();
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.",
    );
  }
  return { url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY };
}

/**
 * Canonical public origin used for metadata, sitemap, auth redirects and
 * email links. Only absolute http(s) URLs without embedded credentials are
 * accepted; invalid or missing values fall back to localhost for development.
 */
export function getSiteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim();
  if (!raw) return LOCAL_SITE_URL;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return LOCAL_SITE_URL;
    if (url.username || url.password) return LOCAL_SITE_URL;
    const path = url.pathname.replace(/\/+$/, "");
    return `${url.origin}${path}`;
  } catch {
    return LOCAL_SITE_URL;
  }
}

/** True when the canonical site URL is an explicit HTTPS origin (production). */
export function hasProductionSiteUrl(): boolean {
  return getSiteUrl().startsWith("https://");
}

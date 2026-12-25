/**
 * Supabase SSR stores the auth session in cookie names like
 * `sb-<project-ref>-auth-token` (possibly chunked with `.0`, `.1`).
 * Public anonymous requests have no such cookie and must not call Auth.
 *
 * Project refs are lowercase alphanumeric identifiers, but the pattern allows
 * hyphens defensively for self-hosted/custom project refs. Other Supabase
 * cookies such as `sb-<ref>-auth-token-code-verifier` are not session cookies.
 */
const AUTH_COOKIE_RE = /^sb-[a-z0-9-]+-auth-token(?:\.(\d+))?$/i;

export interface CookieRecord {
  name: string;
  value?: string;
}

export function hasSupabaseAuthCookie(cookies: Array<{ name: string }>): boolean {
  return cookies.some((cookie) => AUTH_COOKIE_RE.test(cookie.name));
}

function baseNameForCookieName(name: string): string | null {
  const match = name.match(/^(sb-[a-z0-9-]+-auth-token)(?:\.(\d+))?$/i);
  return match ? match[1] : null;
}

function decodeBase64Url(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Reads the Supabase session's access token from request cookies without
 * making a network call. This is only used to decide whether the proxy should
 * ask Supabase Auth to refresh the session — authoritative requests still call
 * `auth.getUser()`.
 */
export function readSupabaseAccessToken(cookies: CookieRecord[]): string | null {
  const groups = new Map<string, Array<{ index: number; value: string }>>();
  for (const cookie of cookies) {
    if (typeof cookie.value !== "string") continue;
    const base = baseNameForCookieName(cookie.name);
    if (!base) continue;
    const suffix = cookie.name.slice(base.length);
    const index = suffix.startsWith(".") ? Number(suffix.slice(1)) : -1;
    if (suffix && !Number.isInteger(index)) continue;
    const list = groups.get(base) ?? [];
    list.push({ index, value: cookie.value });
    groups.set(base, list);
  }

  for (const list of groups.values()) {
    const direct = list.find((item) => item.index === -1);
    let raw = direct?.value;
    if (!raw) {
      const ordered = [...list].sort((a, b) => a.index - b.index);
      if (ordered.length === 0) continue;
      // Chunks are stored as key.0, key.1, ... and concatenated by the SDK.
      raw = ordered.map((item) => item.value).join("");
    }
    let json: string | null = null;
    if (raw.startsWith("base64-")) {
      json = decodeBase64Url(raw.slice("base64-".length));
    } else {
      try {
        json = decodeURIComponent(raw);
      } catch {
        json = raw;
      }
    }
    if (!json) continue;
    try {
      const parsed = JSON.parse(json) as { access_token?: unknown } | null;
      if (parsed && typeof parsed.access_token === "string" && parsed.access_token) {
        return parsed.access_token;
      }
    } catch {
      // Try the next candidate session cookie.
    }
  }
  return null;
}

/** Extracts the JWT `exp` claim in epoch milliseconds without verifying it. */
export function getJwtExpiryMs(accessToken: string): number | null {
  const parts = accessToken.split(".");
  if (parts.length < 2) return null;
  const payload = decodeBase64Url(parts[1] ?? "");
  if (!payload) return null;
  try {
    const parsed = JSON.parse(payload) as { exp?: unknown };
    return typeof parsed.exp === "number" && Number.isFinite(parsed.exp) ? parsed.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * True when a Supabase session cookie exists and its access token is missing,
 * unreadable or within `skewMs` of expiry, meaning the proxy should validate
 * and refresh it with Supabase Auth. Returns false for anonymous requests and
 * for sessions that still have plenty of validity (the page/action still calls
 * `getUser()` for authoritative authorization, avoiding a duplicate network
 * Auth request on every navigation).
 */
export function supabaseSessionNeedsRefresh(
  cookies: CookieRecord[],
  nowMs: number = Date.now(),
  skewMs = 60_000,
): boolean {
  if (!hasSupabaseAuthCookie(cookies)) return false;
  const token = readSupabaseAccessToken(cookies);
  if (!token) return true;
  const expiresAt = getJwtExpiryMs(token);
  if (expiresAt === null) return true;
  return expiresAt - nowMs <= skewMs;
}

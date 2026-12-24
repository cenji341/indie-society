/**
 * Supabase SSR stores the auth session in cookie names like
 * `sb-<project-ref>-auth-token` (possibly chunked with `.0`, `.1`).
 * Public anonymous requests have no such cookie and must not call Auth.
 *
 * Project refs are lowercase alphanumeric identifiers, but the pattern allows
 * hyphens defensively for self-hosted/custom project refs. Other Supabase
 * cookies such as `sb-<ref>-auth-token-code-verifier` are not session cookies.
 */
export function hasSupabaseAuthCookie(cookies: Array<{ name: string }>): boolean {
  return cookies.some((cookie) => /^sb-[a-z0-9-]+-auth-token(?:\.\d+)?$/i.test(cookie.name));
}

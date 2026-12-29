/**
 * Client-side persistence and eligibility helpers for the first-visit signup
 * invitation. The key is namespaced and versioned; only a dismissal timestamp
 * is stored (never personal information).
 */
export const SIGNUP_PROMPT_STORAGE_KEY = "indiesociety:signup-prompt:v1";
export const SIGNUP_PROMPT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SIGNUP_PROMPT_DELAY_MS = 2000;
const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;

export type SignupPromptDismissalState = "dismissed" | "expired" | "none";

const EXCLUDED_PATH_PREFIXES = [
  "/admin",
  "/dashboard",
  "/submit",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/auth",
];

let memoryDismissedAt: number | null = null;

function getStorage(kind: "localStorage" | "sessionStorage"): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window[kind] ?? null;
  } catch {
    return null;
  }
}

export function parseSignupPromptDismissal(raw: string | null, now = Date.now()): SignupPromptDismissalState {
  if (!raw) return "none";
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "none";
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "none";
  const record = parsed as { dismissedAt?: unknown };
  if (typeof record.dismissedAt !== "number" || !Number.isFinite(record.dismissedAt) || record.dismissedAt <= 0) {
    return "none";
  }
  const age = now - record.dismissedAt;
  if (age < -CLOCK_SKEW_TOLERANCE_MS) return "none";
  if (age >= SIGNUP_PROMPT_TTL_MS) return "expired";
  return "dismissed";
}

export function readSignupPromptDismissal(now = Date.now()): SignupPromptDismissalState {
  let storageAccessFailed = true;
  let sawExpired = false;
  for (const kind of ["localStorage", "sessionStorage"] as const) {
    const storage = getStorage(kind);
    if (!storage) continue;
    try {
      const raw = storage.getItem(SIGNUP_PROMPT_STORAGE_KEY);
      storageAccessFailed = false;
      if (raw === null) continue;
      const state = parseSignupPromptDismissal(raw, now);
      if (state === "expired") {
        sawExpired = true;
        try {
          storage.removeItem(SIGNUP_PROMPT_STORAGE_KEY);
        } catch {
          // Storage may be read-only; expiration still prevents showing.
        }
        continue;
      }
      if (state === "dismissed") return "dismissed";
    } catch {
      // Continue to session storage or the in-memory fallback.
    }
  }
  if (sawExpired) {
    memoryDismissedAt = null;
    return "expired";
  }
  if (storageAccessFailed && memoryDismissedAt !== null) {
    const age = now - memoryDismissedAt;
    if (age < -CLOCK_SKEW_TOLERANCE_MS) return "none";
    if (age < SIGNUP_PROMPT_TTL_MS) return "dismissed";
    return "expired";
  }
  return "none";
}

/** Clears the in-memory fallback (used by isolated unit tests). */
export function resetSignupPromptMemory(): void {
  memoryDismissedAt = null;
}

export function markSignupPromptDismissed(now = Date.now()): void {
  memoryDismissedAt = now;
  const payload = JSON.stringify({ dismissedAt: now });
  for (const kind of ["localStorage", "sessionStorage"] as const) {
    const storage = getStorage(kind);
    if (!storage) continue;
    try {
      storage.setItem(SIGNUP_PROMPT_STORAGE_KEY, payload);
    } catch {
      // Unavailable/full/blocked storage is handled by the in-memory fallback.
    }
  }
}

export function isSignupPromptEligiblePath(pathname: string | null | undefined): boolean {
  if (!pathname || !pathname.startsWith("/") || pathname.startsWith("//")) return false;
  const cleanPath = pathname.split(/[?#]/, 1)[0];
  return !EXCLUDED_PATH_PREFIXES.some((prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`));
}

export function hasOpenBlockingDialog(doc: Document): boolean {
  return Boolean(
    doc.querySelector(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], dialog[open]',
    ),
  );
}

export function hasActiveMediaPlayback(doc: Document): boolean {
  if (doc.fullscreenElement) return true;
  if (
    doc.querySelector(
      '[data-testid="film-player-embed"] iframe, iframe[src*="youtube.com"], iframe[src*="youtu.be"], iframe[src*="youtube-nocookie.com"], iframe[src*="vimeo.com"]',
    )
  ) {
    return true;
  }
  for (const video of Array.from(doc.querySelectorAll("video"))) {
    if (!video.paused && !video.ended) return true;
  }
  return false;
}

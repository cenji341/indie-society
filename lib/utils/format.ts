/** Formats a runtime in minutes as "1h 35m", "45m", or "—" when unknown. */
export function formatRuntime(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes <= 0) {
    return "—";
  }
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

/** URL-safe slug used for usernames, fallbacks and client-side helpers. */
export function slugify(input: string, maxLength = 60): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
  return slug;
}

/** Converts a display name into a valid 3–30 char username candidate. */
export function usernameFromName(name: string, fallbackSuffix = ""): string {
  let base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (base.length < 3) base = "member";
  base = base.slice(0, 24);
  if (fallbackSuffix) {
    const suffix = `_${fallbackSuffix}`.slice(0, 6);
    base = `${base.slice(0, 30 - suffix.length)}${suffix}`;
  }
  return base.replace(/^_+|_+$/g, "") || "member";
}

export function formatDate(input: string | Date | null | undefined): string {
  if (!input) return "—";
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const dateOnly = new Date(`${input}T00:00:00Z`);
    if (Number.isNaN(dateOnly.getTime())) return "—";
    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(dateOnly);
  }
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatDateTime(input: string | Date | null | undefined): string {
  if (!input) return "—";
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return "IS";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "IS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

/** Escapes characters that have meaning in a PostgREST `or=`/`ilike` filter. */
export function sanitizeSearchTerm(input: string, maxLength = 80): string {
  return input
    .normalize("NFKC")
    .replace(/[%_*(),.:;"\\]/g, " ")
    .replace(/[<>{}[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/** Only allow same-origin relative redirect targets (blocks open redirects). */
export function safeRedirectPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next) return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  if (next.includes("://") || next.includes("\n") || next.includes("\r")) return fallback;
  return next;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}

export function toIsoDuration(minutes: number): string {
  return `PT${Math.max(1, Math.round(minutes))}M`;
}

const SOCIAL_PLATFORMS = ["instagram", "x", "letterboxd", "youtube", "vimeo"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];
export { SOCIAL_PLATFORMS };

/** Masks the local part of an email for staff-facing operational views. */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return "—";
  const at = email.lastIndexOf("@");
  if (at <= 0) return "—";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const visible = local.slice(0, 1);
  return `${visible}${"*".repeat(Math.max(3, Math.min(6, local.length - 1)))}@${domain}`;
}

export function hostnameOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

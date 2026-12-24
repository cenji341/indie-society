import { z } from "zod";

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^0\./,
  /^169\.254\./,
  /^\[?::1\]?$/,
];

/** Returns true for a syntactically valid, public https:// URL. */
export function isHttpsUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (!host || PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(host))) return false;
  // Require a dot in the hostname (or a valid IPv4-like public address).
  if (!host.includes(".")) return false;
  if (value.length > 2048) return false;
  return true;
}

export type VideoEmbed =
  | { provider: "youtube"; id: string; embedUrl: string; label: string }
  | { provider: "vimeo"; id: string; embedUrl: string; label: string };

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{6,12}$/;

/** Parses a YouTube or Vimeo URL into a privacy-friendly embed descriptor. */
export function parseVideoEmbed(rawUrl: string): VideoEmbed | null {
  if (!isHttpsUrl(rawUrl)) return null;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  const segments = url.pathname.split("/").filter(Boolean);

  if (host === "youtu.be") {
    const id = segments[0] ?? "";
    return YOUTUBE_ID.test(id)
      ? { provider: "youtube", id, embedUrl: `https://www.youtube-nocookie.com/embed/${id}`, label: "YouTube" }
      : null;
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    let id = "";
    if (url.pathname === "/watch") id = url.searchParams.get("v") ?? "";
    else if (segments[0] === "shorts" || segments[0] === "embed" || segments[0] === "live") id = segments[1] ?? "";
    if (YOUTUBE_ID.test(id)) {
      return { provider: "youtube", id, embedUrl: `https://www.youtube-nocookie.com/embed/${id}`, label: "YouTube" };
    }
    return null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    let id = "";
    if (host === "player.vimeo.com" && segments[0] === "video") id = segments[1] ?? "";
    else {
      const numeric = segments.filter((s) => /^\d+$/.test(s));
      id = numeric[numeric.length - 1] ?? "";
    }
    if (VIMEO_ID.test(id)) {
      return { provider: "vimeo", id, embedUrl: `https://player.vimeo.com/video/${id}`, label: "Vimeo" };
    }
  }
  return null;
}

/**
 * How a filmmaker-supplied viewing URL can be played inside the film page:
 *  - "iframe": allowlisted YouTube or Vimeo embed (privacy-enhanced player)
 *  - "file":   a direct https:// MP4 / WebM / OGV file played with <video>
 * Official websites and arbitrary pages are intentionally not embedded; those
 * remain clearly labelled external "Watch film" links.
 */
export type ViewingVideoEmbed =
  | {
      kind: "iframe";
      provider: "youtube" | "vimeo";
      id: string;
      embedUrl: string;
      label: string;
      sourceUrl: string;
    }
  | {
      kind: "file";
      url: string;
      label: string;
      sourceUrl: string;
    };

const DIRECT_VIDEO_EXTENSIONS = ["mp4", "webm", "ogv"] as const;

export function parseViewingVideo(rawUrl: string): ViewingVideoEmbed | null {
  if (!rawUrl) return null;
  const parsed = parseVideoEmbed(rawUrl);
  if (parsed) return { kind: "iframe", ...parsed, sourceUrl: rawUrl };
  if (!isHttpsUrl(rawUrl)) return null;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const path = url.pathname.toLowerCase();
  const extension = DIRECT_VIDEO_EXTENSIONS.find((ext) => path.endsWith(`.${ext}`));
  if (!extension) return null;
  const host = url.hostname.replace(/^www\./, "");
  return { kind: "file", url: rawUrl, label: `${extension.toUpperCase()} file on ${host}`, sourceUrl: rawUrl };
}

/** Optional https URL: empty string is accepted and means "not provided". */
export function optionalHttpsUrlSchema(message = "Enter a valid https:// URL") {
  return z
    .string()
    .trim()
    .max(2048, "URL is too long")
    .refine((value) => value === "" || isHttpsUrl(value), message);
}

export const optionalTrailerUrlSchema = optionalHttpsUrlSchema().refine(
  (value) => value === "" || parseVideoEmbed(value) !== null,
  "Trailer must be a YouTube or Vimeo link",
);

export const socialLinksSchema = z
  .object({
    instagram: optionalHttpsUrlSchema(),
    x: optionalHttpsUrlSchema(),
    letterboxd: optionalHttpsUrlSchema(),
    youtube: optionalHttpsUrlSchema(),
    tiktok: optionalHttpsUrlSchema().default(""),
    vimeo: optionalHttpsUrlSchema(),
  })
  .default({ instagram: "", x: "", letterboxd: "", youtube: "", tiktok: "", vimeo: "" });

export type SocialLinksInput = z.infer<typeof socialLinksSchema>;

export function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

export function parseSocialLinks(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const key of ["instagram", "x", "letterboxd", "youtube", "tiktok", "vimeo"]) {
    const v = (value as Record<string, unknown>)[key];
    if (typeof v === "string" && isHttpsUrl(v)) out[key] = v;
  }
  return out;
}

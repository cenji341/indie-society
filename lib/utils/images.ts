const PUBLIC_STORAGE_MARKER = "/storage/v1/object/public/";

const SAFE_SEGMENT = /^[^/\\\0?#%<>"']+$/;

export const MEDIA_BUCKETS = ["avatars", "film-posters", "film-stills", "series-media"] as const;
export type MediaBucket = (typeof MEDIA_BUCKETS)[number];

/** Responsive widths requested by the browser (not pre-generated). */
export const MEDIA_WIDTHS = [64, 96, 128, 160, 240, 320, 480, 640, 828, 1080, 1200, 1440, 1920] as const;
export const MEDIA_DEFAULT_WIDTH = 1200;
export const MEDIA_DEFAULT_QUALITY = 75;

export function isMediaBucket(value: string): value is MediaBucket {
  return (MEDIA_BUCKETS as readonly string[]).includes(value);
}

export function parseMediaSegments(rawSegments: readonly string[]): { bucket: MediaBucket; segments: string[] } | null {
  if (rawSegments.length < 2) return null;
  const [rawBucket, ...rest] = rawSegments;
  if (!rawBucket || !isMediaBucket(rawBucket)) return null;
  if (rest.length === 0 || rest.length > 12) return null;
  const cleaned: string[] = [];
  for (const raw of rest) {
    let segment: string;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (
      !segment ||
      segment.length > 200 ||
      segment === "." ||
      segment === ".." ||
      segment.includes("..") ||
      !SAFE_SEGMENT.test(segment)
    ) {
      return null;
    }
    cleaned.push(segment);
  }
  return { bucket: rawBucket, segments: cleaned };
}

export function buildSupabaseMediaUrl(
  baseUrl: string,
  bucket: MediaBucket,
  segments: readonly string[],
): string {
  const origin = baseUrl.replace(/\/+$/, "");
  const objectPath = segments.map((segment) => encodeURIComponent(segment)).join("/");
  return `${origin}/storage/v1/object/public/${bucket}/${objectPath}`;
}

export function buildMediaVariantUrl(src: string, width: number, quality = MEDIA_DEFAULT_QUALITY): string {
  const base = toOptimizedImageSrc(src) ?? src;
  if (!base.startsWith("/media/")) return base;
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}w=${width}&q=${quality}`;
}

export function buildMediaSrcSet(src: string, quality = MEDIA_DEFAULT_QUALITY): string | undefined {
  const base = toOptimizedImageSrc(src);
  if (!base || !base.startsWith("/media/")) return undefined;
  return MEDIA_WIDTHS.map((width) => `${buildMediaVariantUrl(base, width, quality)} ${width}w`).join(", ");
}

/**
 * Rewrites a public Supabase Storage URL to the same-origin `/media/...`
 * proxy route so it can be served through Cloudflare Images (responsive
 * srcset + AVIF/WebP). Non-Supabase and malformed URLs pass through unchanged.
 */
export function toOptimizedImageSrc(src: string | null | undefined): string | null {
  if (!src) return null;
  if (src.startsWith("/media/")) return src;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return src;
  }
  const isSupabaseHost =
    url.hostname.endsWith(".supabase.co") ||
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1" ||
    url.hostname === "[::1]";
  if (!isSupabaseHost) return src;
  const markerIndex = url.pathname.indexOf(PUBLIC_STORAGE_MARKER);
  if (markerIndex === -1) return src;
  const storagePath = url.pathname.slice(markerIndex + PUBLIC_STORAGE_MARKER.length);
  if (!storagePath) return src;
  return `/media/${storagePath}`;
}

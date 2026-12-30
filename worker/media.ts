import {
  MEDIA_DEFAULT_QUALITY,
  MEDIA_DEFAULT_WIDTH,
  MEDIA_WIDTHS,
  buildSupabaseMediaUrl,
  parseMediaSegments,
} from "@/lib/utils/images";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  looksLikeImage,
  readLimitedImageBody,
} from "@/lib/utils/image-bytes";

const TRANSFORM_CACHE_CONTROL = "public, max-age=604800, stale-while-revalidate=86400";
const PASSTHROUGH_CACHE_CONTROL = "public, max-age=3600, stale-while-revalidate=86400";
const SOURCE_CACHE_CONTROL = "public, max-age=3600";

export interface CloudflareImageTransformationResult {
  response(options?: { headers?: HeadersInit }): Response;
}

export interface CloudflareImagesBinding {
  input(input: ReadableStream<Uint8Array>): {
    transform(options: { width?: number }): {
      output(options: { format: string; quality?: number }): Promise<CloudflareImageTransformationResult>;
    };
  };
}

export interface MediaWorkerEnv {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  IMAGES?: CloudflareImagesBinding;
}

interface WaitUntilContext {
  waitUntil(promise: Promise<unknown>): void;
}

function storageBaseUrl(env: MediaWorkerEnv): string | null {
  const raw = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(isLocal && url.protocol === "http:")) return null;
    if (!isLocal && !url.hostname.endsWith(".supabase.co")) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function negotiateImageFormat(acceptHeader: string, sourceContentType: string): string {
  const accept = acceptHeader.toLowerCase();
  if (accept.includes("image/avif")) return "image/avif";
  if (accept.includes("image/webp")) return "image/webp";
  if (sourceContentType === "image/png" || sourceContentType === "image/jpeg" || sourceContentType === "image/webp") {
    return sourceContentType;
  }
  return "image/jpeg";
}

// Only formats supported by the transform affect the cache key. Browser-specific
// Accept strings and arbitrary query parameters must not fragment the cache.
function formatPreference(accept: string): string {
  const lower = accept.toLowerCase();
  if (lower.includes("image/avif")) return "avif";
  if (lower.includes("image/webp")) return "webp";
  return "original";
}

function notFound(): Response {
  return new Response("Not found", {
    status: 404,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function imageHeaders(contentType: string, cacheControl: string, varyAccept: boolean): Headers {
  return new Headers({
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
    ...(varyAccept ? { Vary: "Accept" } : {}),
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
}

/**
 * Cloudflare Workers image handler for `/media/<bucket>/<object>`.
 *
 * - Validates bucket + object path (no open proxy/SSRF) and fetches only from
 *   the configured Supabase public storage origin.
 * - Transforms through the Cloudflare Images binding for responsive width /
 *   AVIF-WebP negotiation, with immutable-ish browser caching and Workers Cache
 *   API reuse at the edge.
 * - Falls back to serving the original image bytes when a transform fails
 *   (e.g. included transformation quota exhausted), so images never break.
 */
export async function handleMediaRequest(
  request: Request,
  env: MediaWorkerEnv,
  ctx: WaitUntilContext,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" },
    });
  }
  const url = new URL(request.url);
  const rawSegments = url.pathname.replace(/^\/+/, "").split("/");
  if (rawSegments[0] !== "media") return notFound();
  const parsed = parseMediaSegments(rawSegments.slice(1));
  if (!parsed) return notFound();

  const base = storageBaseUrl(env);
  if (!base) return notFound();

  const widthParam = url.searchParams.get("w");
  const qualityParam = url.searchParams.get("q");
  let width = MEDIA_DEFAULT_WIDTH;
  let quality = MEDIA_DEFAULT_QUALITY;
  if (widthParam !== null) {
    const parsedWidth = Number(widthParam);
    if (!Number.isInteger(parsedWidth) || !(MEDIA_WIDTHS as readonly number[]).includes(parsedWidth)) return notFound();
    width = parsedWidth;
  }
  if (qualityParam !== null) {
    const parsedQuality = Number(qualityParam);
    if (!Number.isInteger(parsedQuality) || parsedQuality < 1 || parsedQuality > 100) return notFound();
    quality = parsedQuality;
  }

  const accept = request.headers.get("accept") ?? "";
  // Use the serving hostname and include the source project to isolate staging
  // from production. Reuse the validated original across responsive widths.
  const cachePath = `${url.origin}/media/${parsed.bucket}/${parsed.segments.map(encodeURIComponent).join("/")}`;
  const namespace = encodeURIComponent(base);
  const cacheKey = new Request(`${cachePath}?cache=v2&origin=${namespace}&w=${width}&q=${quality}&format=${formatPreference(accept)}`);
  const sourceKey = new Request(`${cachePath}?cache=source-v2&origin=${namespace}`);
  const cacheStorage = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  if (cacheStorage) {
    try {
      const cached = await cacheStorage.match(cacheKey);
      if (cached) return request.method === "HEAD" ? new Response(null, { status: cached.status, headers: cached.headers }) : cached;
    } catch {
      // Cache API unavailable/opaque — continue without edge cache.
    }
  }

  const sourceUrl = buildSupabaseMediaUrl(base, parsed.bucket, parsed.segments);
  let upstream: Response | undefined;
  let sourceCached = false;
  if (cacheStorage) {
    try {
      upstream = await cacheStorage.match(sourceKey);
      sourceCached = Boolean(upstream);
    } catch {
      // Local/edge cache can be unavailable; fetch the public origin instead.
    }
  }
  try {
    upstream ??= await fetch(sourceUrl, {
      method: "GET",
      headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" },
      redirect: "error",
    });
  } catch {
    return notFound();
  }

  const sourceType = (upstream.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (!upstream.ok || !ALLOWED_IMAGE_TYPES.has(sourceType)) {
    upstream.body?.cancel().catch(() => {});
    return notFound();
  }

  const bytes = await readLimitedImageBody(upstream, MAX_IMAGE_BYTES);
  if (!bytes || !looksLikeImage(sourceType, bytes)) return notFound();

  const upstreamCacheControl = upstream.headers.get("cache-control") ?? "";
  const publiclyCacheable = !/\b(?:private|no-store|no-cache)\b/i.test(upstreamCacheControl) && !upstream.headers.has("set-cookie");
  if (cacheStorage && publiclyCacheable && !sourceCached) {
    const source = new Response(bytes, { headers: imageHeaders(sourceType, SOURCE_CACHE_CONTROL, false) });
    try {
      ctx.waitUntil(cacheStorage.put(sourceKey, source).catch(() => {}));
    } catch {
      // A cache failure must not break media delivery.
    }
  }

  let response: Response;
  if (env.IMAGES && typeof env.IMAGES.input === "function") {
    try {
      const format = negotiateImageFormat(accept, sourceType);
      const transformResult = await env.IMAGES.input(new Blob([bytes]).stream())
        .transform({ width })
        .output({ format, quality });
      const output = transformResult.response();
      const headers = imageHeaders(
        output.headers.get("content-type") || format,
        publiclyCacheable ? TRANSFORM_CACHE_CONTROL : "no-store",
        true,
      );
      response = new Response(output.body ?? bytes, { status: 200, headers });
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 160) : "transform_error";
      console.warn(JSON.stringify({ level: "warn", event: "image_transform_fallback", width, format: negotiateImageFormat(accept, sourceType), error: message }));
      response = new Response(bytes, {
        status: 200,
        headers: imageHeaders(sourceType, publiclyCacheable ? PASSTHROUGH_CACHE_CONTROL : "no-store", true),
      });
    }
  } else {
    response = new Response(bytes, {
      status: 200,
      headers: imageHeaders(sourceType, publiclyCacheable ? PASSTHROUGH_CACHE_CONTROL : "no-store", true),
    });
  }

  if (cacheStorage && publiclyCacheable) {
    const cacheable = response.clone();
    try {
      ctx.waitUntil(cacheStorage.put(cacheKey, cacheable).catch(() => {}));
    } catch {
      // Ignore cache put failures.
    }
  }
  if (request.method === "HEAD") {
    return new Response(null, { status: response.status, headers: response.headers });
  }
  return response;
}

import {
  MEDIA_DEFAULT_QUALITY,
  MEDIA_DEFAULT_WIDTH,
  MEDIA_WIDTHS,
  buildSupabaseMediaUrl,
  parseMediaSegments,
} from "@/lib/utils/images";

const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif"]);
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const TRANSFORM_CACHE_CONTROL = "public, max-age=604800, stale-while-revalidate=86400";
const PASSTHROUGH_CACHE_CONTROL = "public, max-age=3600, stale-while-revalidate=86400";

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
  const cacheKey = new Request(`https://media-cache.internal/media/${parsed.bucket}/${parsed.segments.join("/")}?w=${width}&q=${quality}&a=${encodeURIComponent(accept.slice(0, 80))}`, {
    method: "GET",
  });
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
  let upstream: Response;
  try {
    upstream = await fetch(sourceUrl, {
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

  let bytes: ArrayBuffer;
  try {
    bytes = await upstream.arrayBuffer();
  } catch {
    return notFound();
  }
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return notFound();

  let response: Response;
  let transformed = false;
  if (env.IMAGES && typeof env.IMAGES.input === "function") {
    try {
      const format = negotiateImageFormat(accept, sourceType);
      const transformResult = await env.IMAGES.input(new Blob([bytes]).stream())
        .transform({ width })
        .output({ format, quality });
      const output = transformResult.response();
      const headers = imageHeaders(
        output.headers.get("content-type") || format,
        TRANSFORM_CACHE_CONTROL,
        true,
      );
      response = new Response(output.body ?? bytes, { status: 200, headers });
      transformed = true;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 160) : "transform_error";
      console.warn(JSON.stringify({ level: "warn", event: "image_transform_fallback", width, format: negotiateImageFormat(accept, sourceType), error: message }));
      response = new Response(bytes, {
        status: 200,
        headers: imageHeaders(sourceType, PASSTHROUGH_CACHE_CONTROL, true),
      });
    }
  } else {
    response = new Response(bytes, {
      status: 200,
      headers: imageHeaders(sourceType, PASSTHROUGH_CACHE_CONTROL, true),
    });
  }

  if (cacheStorage && transformed) {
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

import { NextResponse, type NextRequest } from "next/server";
import { buildSupabaseMediaUrl, parseMediaSegments } from "@/lib/utils/images";

export const dynamic = "force-dynamic";

const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif"]);
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

const NOT_FOUND = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

function storageBaseUrl(): string | null {
  const raw = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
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

/**
 * Node/local fallback for the `/media/...` public image proxy. On Cloudflare
 * Workers the Worker entry intercepts this route and transforms through the
 * Cloudflare Images binding; this handler keeps `next dev` and non-Workers
 * runtimes working with a safe passthrough. Only allowlisted public buckets
 * and safe object paths are fetched from the configured Supabase project.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const { path } = await params;
  const parsed = parseMediaSegments(path ?? []);
  if (!parsed) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NOT_FOUND });

  const base = storageBaseUrl();
  if (!base) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NOT_FOUND });
  const sourceUrl = buildSupabaseMediaUrl(base, parsed.bucket, parsed.segments);

  let upstream: Response;
  try {
    upstream = await fetch(sourceUrl, {
      method: "GET",
      headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" },
      redirect: "error",
      signal: request.signal,
    });
  } catch {
    return NextResponse.json({ error: "not_found" }, { status: 404, headers: NOT_FOUND });
  }

  const contentType = (upstream.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (!upstream.ok || !upstream.body || !ALLOWED_IMAGE_TYPES.has(contentType)) {
    upstream.body?.cancel().catch(() => {});
    return NextResponse.json({ error: "not_found" }, { status: 404, headers: NOT_FOUND });
  }

  const contentLength = Number(upstream.headers.get("content-length") ?? "");
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
    upstream.body.cancel().catch(() => {});
    return NextResponse.json({ error: "not_found" }, { status: 404, headers: NOT_FOUND });
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}

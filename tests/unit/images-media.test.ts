import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MEDIA_DEFAULT_QUALITY,
  MEDIA_DEFAULT_WIDTH,
  MEDIA_WIDTHS,
  buildMediaSrcSet,
  buildMediaVariantUrl,
  parseMediaSegments,
  toOptimizedImageSrc,
} from "@/lib/utils/images";
import { handleMediaRequest, type CloudflareImagesBinding, type MediaWorkerEnv } from "../../worker/media";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("image URL helpers", () => {
  it("rewrites public Supabase storage URLs to same-origin /media paths", () => {
    expect(
      toOptimizedImageSrc(
        "https://uyjtemlieyigayejfjkh.supabase.co/storage/v1/object/public/film-posters/abc/poster.png",
      ),
    ).toBe("/media/film-posters/abc/poster.png");
    expect(toOptimizedImageSrc("/media/film-posters/abc/poster.png")).toBe("/media/film-posters/abc/poster.png");
    expect(toOptimizedImageSrc("https://example.com/image.png")).toBe("https://example.com/image.png");
    expect(toOptimizedImageSrc(null)).toBeNull();
  });

  it("builds responsive width variants and srcsets only for media paths", () => {
    expect(buildMediaVariantUrl("/media/film-posters/abc/poster.png", 640)).toBe(
      `/media/film-posters/abc/poster.png?w=640&q=${MEDIA_DEFAULT_QUALITY}`,
    );
    expect(buildMediaVariantUrl("https://example.com/a.png", 640)).toBe("https://example.com/a.png");
    const srcSet = buildMediaSrcSet("/media/film-stills/abc/still.png");
    expect(srcSet).toContain("w=320");
    expect(srcSet).toContain("w=1920");
    expect(srcSet).toContain(`w=${MEDIA_DEFAULT_WIDTH}`);
    expect(MEDIA_WIDTHS).toContain(MEDIA_DEFAULT_WIDTH);
    expect(buildMediaSrcSet("https://example.com/a.png")).toBeUndefined();
  });

  it("validates allowlisted buckets and safe object paths", () => {
    expect(parseMediaSegments(["film-posters", "abc", "poster.png"])).toEqual({
      bucket: "film-posters",
      segments: ["abc", "poster.png"],
    });
    expect(parseMediaSegments(["avatars", "abc", "avatar.webp"])).toEqual({
      bucket: "avatars",
      segments: ["abc", "avatar.webp"],
    });
    expect(parseMediaSegments(["unknown", "a.png"])).toBeNull();
    expect(parseMediaSegments(["film-posters"])).toBeNull();
    expect(parseMediaSegments(["film-posters", "..", "secret.png"])).toBeNull();
    expect(parseMediaSegments(["film-posters", "abc%2Fdef", "poster.png"])).toBeNull();
    expect(parseMediaSegments(["film-posters", "abc", "poster.png%00"])).toBeNull();
  });
});

const PNG_HEADER_PLUS_DATA = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function jsonSourceResponse(init: ResponseInit = {}, body: BodyInit = PNG_HEADER_PLUS_DATA): Response {
  return new Response(body, {
    status: 200,
    ...init,
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600", ...(init.headers ?? {}) },
  });
}

function fakeImages(behaviour: "ok" | "throw"): CloudflareImagesBinding {
  return {
    input() {
      return {
        transform() {
          return {
            async output(options: { format: string; quality?: number }) {
              if (behaviour === "throw") throw new Error("quota exceeded 9422");
              return {
                response() {
                  return new Response(new Uint8Array([1, 2, 3]), {
                    status: 200,
                    headers: { "Content-Type": options.format },
                  });
                },
              };
            },
          };
        },
      };
    },
  } as unknown as CloudflareImagesBinding;
}

const baseEnv = (images?: CloudflareImagesBinding): MediaWorkerEnv => ({
  NEXT_PUBLIC_SUPABASE_URL: "https://uyjtemlieyigayejfjkh.supabase.co",
  IMAGES: images,
});

const ctx = { waitUntil: (p: Promise<unknown>) => void p.catch(() => {}) };

function fakeCache() {
  const entries = new Map<string, Response>();
  const cache = {
    match: vi.fn(async (request: Request) => entries.get(request.url)?.clone()),
    put: vi.fn(async (request: Request, response: Response) => {
      entries.set(request.url, response.clone());
    }),
  };
  vi.stubGlobal("caches", { default: cache });
  return cache;
}

describe("Cloudflare media handler", () => {
  it("reuses the original across widths and caches failed-transform fallbacks", async () => {
    fakeCache();
    const fetchMock = vi.fn(async () => jsonSourceResponse());
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const env = baseEnv(fakeImages("throw"));
    const url = "https://local.example/media/film-stills/abc/still.png";
    const first = await handleMediaRequest(new Request(`${url}?w=320`, { headers: { Accept: "image/webp,*/*" } }), env, ctx);
    const second = await handleMediaRequest(new Request(`${url}?w=640`, { headers: { Accept: "image/webp" } }), env, ctx);
    const repeat = await handleMediaRequest(new Request(`${url}?w=640&unused=1`, { headers: { Accept: "image/webp,image/png" } }), env, ctx);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(repeat.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never caches a private or no-store upstream response", async () => {
    const cache = fakeCache();
    const fetchMock = vi.fn(async () => jsonSourceResponse({ headers: { "Cache-Control": "private, no-store" } }));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://local.example/media/film-stills/abc/still.png?w=640");
    const response = await handleMediaRequest(request, baseEnv(fakeImages("ok")), ctx);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("keeps cached sources isolated between Supabase projects", async () => {
    fakeCache();
    const fetchMock = vi.fn(async () => jsonSourceResponse());
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://local.example/media/film-stills/abc/still.png?w=640");
    await handleMediaRequest(request, baseEnv(), ctx);
    await handleMediaRequest(request, { NEXT_PUBLIC_SUPABASE_URL: "https://other-dev.supabase.co" }, ctx);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("transforms allowed images with the Images binding and negotiates AVIF/WebP", async () => {
    const fetchMock = vi.fn(async () => jsonSourceResponse());
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request(
      "https://indiesociety.online/media/film-stills/abc/still.png?w=640&q=80",
      { headers: { Accept: "image/avif,image/webp,*/*" } },
    );
    const response = await handleMediaRequest(request, baseEnv(fakeImages("ok")), ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/avif");
    expect(response.headers.get("cache-control")).toContain("max-age=604800");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await response.arrayBuffer()).byteLength).toBe(3);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://uyjtemlieyigayejfjkh.supabase.co/storage/v1/object/public/film-stills/abc/still.png",
      expect.any(Object),
    );
  });

  it("accepts the default responsive width used by the image component", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonSourceResponse()));
    const request = new Request(
      `https://indiesociety.online/media/film-stills/abc/still.png?w=${MEDIA_DEFAULT_WIDTH}&q=75`,
      { headers: { Accept: "image/avif,image/webp,*/*" } },
    );
    const response = await handleMediaRequest(request, baseEnv(fakeImages("ok")), ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/avif");
  });

  it("falls back to original image bytes when the transform fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonSourceResponse()));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const request = new Request("https://indiesociety.online/media/film-stills/abc/still.png?w=640&q=80", {
      headers: { Accept: "image/avif" },
    });
    const response = await handleMediaRequest(request, baseEnv(fakeImages("throw")), ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toContain("max-age=3600");
    expect((await response.arrayBuffer()).byteLength).toBe(8);
  });

  it("serves passthrough when no Images binding is present", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonSourceResponse()));
    const request = new Request("https://indiesociety.online/media/avatars/u/avatar.png?w=160&q=75");
    const response = await handleMediaRequest(request, baseEnv(undefined), ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
  });

  it("rejects traversal, disallowed buckets, bad widths and non-image upstreams", async () => {
    const fetchMock = vi.fn(async () => jsonSourceResponse());
    vi.stubGlobal("fetch", fetchMock);
    const env = baseEnv(fakeImages("ok"));
    expect((await handleMediaRequest(new Request("https://x.test/media/other/a.png"), env, ctx)).status).toBe(404);
    expect(
      (await handleMediaRequest(new Request("https://x.test/media/film-posters/%2e%2e/a.png"), env, ctx)).status,
    ).toBe(404);
    expect(
      (await handleMediaRequest(new Request("https://x.test/media/film-posters/a.png?w=99999"), env, ctx)).status,
    ).toBe(404);
    expect(
      (await handleMediaRequest(new Request("https://x.test/media/film-posters/a.png?q=0"), env, ctx)).status,
    ).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>not image</html>", { status: 200, headers: { "Content-Type": "text/html" } })),
    );
    expect(
      (await handleMediaRequest(new Request("https://x.test/media/film-posters/a.png?w=640"), env, ctx)).status,
    ).toBe(404);
  });

  it("rejects payloads whose bytes do not match the declared image type", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonSourceResponse({}, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))),
    );
    const response = await handleMediaRequest(
      new Request("https://x.test/media/film-posters/a.png?w=640"),
      baseEnv(fakeImages("ok")),
      ctx,
    );
    expect(response.status).toBe(404);
  });

  it("rejects oversized declared and streamed upstreams without buffering unbounded data", async () => {
    const overLimit = 16 * 1024 * 1024;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonSourceResponse({ headers: { "Content-Length": String(overLimit) } }, new Uint8Array(8))),
    );
    expect(
      (
        await handleMediaRequest(
          new Request("https://x.test/media/film-posters/a.png?w=640"),
          baseEnv(fakeImages("ok")),
          ctx,
        )
      ).status,
    ).toBe(404);

    let cancelled = false;
    let pulls = 0;
    const chunk = new Uint8Array(8 * 1024 * 1024);
    chunk.set(PNG_HEADER_PLUS_DATA);
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => jsonSourceResponse({}, stream)));
    const streamed = await handleMediaRequest(
      new Request("https://x.test/media/film-posters/a.png?w=640"),
      baseEnv(fakeImages("ok")),
      ctx,
    );
    expect(streamed.status).toBe(404);
    expect(cancelled).toBe(true);
    expect(pulls).toBeLessThanOrEqual(3);
  });

  it("rejects upstream errors, unsafe storage origins and unsupported methods", async () => {
    const fetchMock = vi.fn(async () => new Response(PNG_HEADER_PLUS_DATA, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(
      (
        await handleMediaRequest(
          new Request("https://x.test/media/film-posters/a.png"),
          baseEnv(fakeImages("ok")),
          ctx,
        )
      ).status,
    ).toBe(404);

    const httpEnv = baseEnv(fakeImages("ok"));
    httpEnv.NEXT_PUBLIC_SUPABASE_URL = "http://example.com";
    expect(
      (await handleMediaRequest(new Request("https://x.test/media/film-posters/a.png"), httpEnv, ctx)).status,
    ).toBe(404);

    const missingEnv: MediaWorkerEnv = {};
    expect(
      (await handleMediaRequest(new Request("https://x.test/media/film-posters/a.png"), missingEnv, ctx)).status,
    ).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const methodResponse = await handleMediaRequest(
      new Request("https://x.test/media/film-posters/a.png", { method: "POST" }),
      baseEnv(fakeImages("ok")),
      ctx,
    );
    expect(methodResponse.status).toBe(405);
    expect(methodResponse.headers.get("allow")).toBe("GET, HEAD");
  });

  it("answers HEAD without a body and streams transformed images", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonSourceResponse()));
    const head = await handleMediaRequest(
      new Request("https://x.test/media/film-stills/abc/still.png?w=320", { method: "HEAD" }),
      baseEnv(fakeImages("ok")),
      ctx,
    );
    expect(head.status).toBe(200);
    expect(head.headers.get("content-type")).toBe("image/png");
    expect((await head.arrayBuffer()).byteLength).toBe(0);
  });
});

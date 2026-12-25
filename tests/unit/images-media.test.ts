import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MEDIA_DEFAULT_QUALITY,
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

function jsonSourceResponse(): Response {
  return new Response(new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]), {
    status: 200,
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" },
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

describe("Cloudflare media handler", () => {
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
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>not image</html>", { status: 200, headers: { "Content-Type": "text/html" } })),
    );
    expect(
      (await handleMediaRequest(new Request("https://x.test/media/film-posters/a.png?w=640"), env, ctx)).status,
    ).toBe(404);
  });
});

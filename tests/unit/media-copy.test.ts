import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";
import { copyVerifiedObject, eligibleObject, optimizePublicImage } from "../../scripts/media-copy.mjs";

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");
const owner = "12345678-1234-1234-1234-123456789abc";
const object = { bucket: "film-posters", path: `${owner}/poster.png`, key: `film-posters/${owner}/poster.png`, references: [{ table: "films", id: owner, column: "poster_public_path" }] };

describe("copy-only media migration", () => {
  it("decodes and resizes an actual PNG into WebP without cropping alpha", async () => {
    const png = await sharp({ create: { width: 1400, height: 2100, channels: 4, background: { r: 70, g: 0, b: 0, alpha: 0.5 } } }).png().toBuffer();
    const output = await optimizePublicImage(png, "film-posters");
    const metadata = await sharp(output).metadata();
    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBe(1000);
    expect(metadata.height).toBe(1500);
    expect(metadata.hasAlpha).toBe(true);
    expect(output.length).toBeLessThan(png.length);
  });

  it("checks the public delivery checksum and resumes without uploading twice", async () => {
    const png = await sharp({ create: { width: 40, height: 60, channels: 3, background: "red" } }).png().toBuffer();
    let stored: Buffer | undefined;
    const fetchMock = vi.fn(async (url: string) => url.includes("storage/v1/object/public")
      ? new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } })
      : stored ? new Response(new Uint8Array(stored), { headers: { "Content-Type": "image/webp" } }) : new Response(null, { status: 404 }));
    const put = vi.fn(async (_key: string, bytes: Buffer) => { stored = bytes; });
    const options = { fetch: fetchMock, put, optimize: optimizePublicImage, supabaseUrl: "https://isolated-dev.example", target: { origin: "https://staging-media.example" } };
    const first = await copyVerifiedObject(object, options);
    const second = await copyVerifiedObject(object, options);
    expect(first.reused).toBe(false);
    expect(second.reused).toBe(true);
    expect(first.newPath).toBe(second.newPath);
    expect(put).toHaveBeenCalledTimes(1);
    expect(first.references).toEqual(object.references);
  });

  it("retries transient 404 delivery after upload with bounded backoff", async () => {
    const png = await sharp({ create: { width: 40, height: 60, channels: 3, background: "red" } }).png().toBuffer();
    let stored: Buffer | undefined;
    let misses = 2;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("storage/v1/object/public")) return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
      if (!stored || misses > 0) {
        if (stored) misses -= 1;
        return new Response(null, { status: 404 });
      }
      return new Response(new Uint8Array(stored), { headers: { "Content-Type": "image/webp" } });
    });
    const put = vi.fn(async (_key: string, bytes: Buffer) => { stored = bytes; });
    const sleep = vi.fn((ms: number) => {
      void ms;
      return Promise.resolve();
    });
    const result = await copyVerifiedObject(object, {
      fetch: fetchMock,
      put,
      optimize: optimizePublicImage,
      supabaseUrl: "https://isolated-dev.example",
      target: { origin: "https://staging-media.example" },
      retryDelays: [1, 2, 4],
      sleep,
    });
    expect(result.reused).toBe(false);
    expect(put).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([1, 2]);
  });

  it("reports a missing post-upload delivery after exhausting bounded retries", async () => {
    const png = await sharp({ create: { width: 40, height: 60, channels: 3, background: "red" } }).png().toBuffer();
    const fetchMock = vi.fn(async (url: string) => url.includes("storage/v1/object/public")
      ? new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } })
      : new Response(null, { status: 404 }));
    const put = vi.fn(async () => {});
    const sleep = vi.fn(async () => {});
    await expect(copyVerifiedObject(object, {
      fetch: fetchMock,
      put,
      optimize: optimizePublicImage,
      supabaseUrl: "https://isolated-dev.example",
      target: { origin: "https://staging-media.example" },
      retryDelays: [1, 2],
      sleep,
    })).rejects.toThrow("delivery_not_found_after_upload");
    expect(put).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("does not request the clean public URL before upload, avoiding cached 404 poisoning", async () => {
    const png = await sharp({ create: { width: 40, height: 60, channels: 3, background: "red" } }).png().toBuffer();
    let stored: Buffer | undefined;
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes("storage/v1/object/public")) return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
      return stored
        ? new Response(new Uint8Array(stored), { headers: { "Content-Type": "image/webp" } })
        : new Response(null, { status: 404 });
    });
    const put = vi.fn(async (_key: string, bytes: Buffer) => { stored = bytes; });
    await copyVerifiedObject(object, {
      fetch: fetchMock,
      put,
      optimize: optimizePublicImage,
      supabaseUrl: "https://isolated-dev.example",
      target: { origin: "https://staging-media.example" },
    });
    const cleanUrl = calls.find((url) => url.startsWith("https://staging-media.example/") && !url.includes("probe="));
    const firstCleanIndex = calls.findIndex((url) => url === cleanUrl);
    const putIndex = fetchMock.mock.invocationCallOrder[0];
    expect(cleanUrl).toBeDefined();
    expect(calls.slice(0, firstCleanIndex).every((url) => !url.startsWith("https://staging-media.example/") || url.includes("probe="))).toBe(true);
    expect(firstCleanIndex).toBeGreaterThanOrEqual(2);
    expect(putIndex).toBeGreaterThan(0);
  });

  it("rejects private assets and a corrupted public delivery", async () => {
    expect(eligibleObject({ ...object, bucket: "submission-media" })).toBe(false);
    const png = await sharp({ create: { width: 40, height: 60, channels: 3, background: "red" } }).png().toBuffer();
    const fetchMock = vi.fn(async (url: string) => url.includes("storage/v1/object/public")
      ? new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } })
      : new Response("corrupt", { headers: { "Content-Type": "image/webp" } }));
    const put = vi.fn(async () => {});
    await expect(copyVerifiedObject(object, { fetch: fetchMock, put, optimize: optimizePublicImage, supabaseUrl: "https://isolated-dev.example", target: { origin: "https://staging-media.example" } })).rejects.toThrow("delivery_checksum_mismatch");
    expect(put).not.toHaveBeenCalled();
  });
});

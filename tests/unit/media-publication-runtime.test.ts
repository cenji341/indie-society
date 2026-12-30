import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEV_SUPABASE_URL, PRODUCTION_SUPABASE_URL } from "@/lib/config/environment";
import { copyPublishedArtwork, prepareAvatarPublication, removePublishedArtwork, withPublicMediaRuntime } from "@/lib/media/publication-runtime";
import type { PublicR2Bucket } from "@/lib/media/r2-provider";

const owner = "12345678-1234-1234-1234-123456789abc";
const source = `${owner}/${owner}/original.jpg`;
const legacy = `${owner}/poster.jpg`;
const webp = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]);

function fixture(count = 0) {
  const stored = new Map<string, { size: number; customMetadata: Record<string, string> }>();
  const bucket: PublicR2Bucket = {
    put: vi.fn(async (key, body, options) => { stored.set(key, { size: body.byteLength, customMetadata: options.customMetadata }); }),
    head: vi.fn(async (key) => stored.get(key) ?? null),
    delete: vi.fn(async (key) => { stored.delete(key); }),
  };
  const copy = vi.fn(async () => ({ error: null }));
  const download = vi.fn(async () => ({ error: null, data: new Blob([new Uint8Array([255, 216, 255, 0])], { type: "image/jpeg" }) }));
  const remove = vi.fn(async () => ({ error: null }));
  const eq = vi.fn(async () => ({ count, error: null }));
  const from = vi.fn(() => ({ select: vi.fn(() => ({ eq })) }));
  const client = { storage: { from: vi.fn(() => ({ copy, download, remove })) }, from } as unknown as SupabaseClient;
  const output = vi.fn(async () => ({ response: () => new Response(webp, { headers: { "Content-Type": "image/webp" } }) }));
  const env = { APP_ENV: "staging", NEXT_PUBLIC_SUPABASE_URL: DEV_SUPABASE_URL, PUBLIC_MEDIA_R2_WRITES: "true", PUBLIC_MEDIA: bucket, IMAGES: { input: () => ({ transform: () => ({ output }) }) }, MEDIA_PURGE_ZONE_ID: "a".repeat(32), MEDIA_PURGE_API_TOKEN: "test-only" };
  return { client, bucket, env, copy, download, remove, eq, output };
}

afterEach(() => vi.unstubAllGlobals());

describe("public media publication integration", () => {
  it("preserves the legacy path while the rollout flag is disabled", async () => {
    const f = fixture();
    const result = await withPublicMediaRuntime({ ...f.env, PUBLIC_MEDIA_R2_WRITES: "false" }, () => copyPublishedArtwork(f.client, source, "film-posters", legacy));
    expect(result).toBe(legacy);
    expect(f.copy).toHaveBeenCalledWith(source, legacy, { destinationBucket: "film-posters" });
    expect(f.bucket.put).not.toHaveBeenCalled();
  });

  it("transcodes approved publication and profile images into verified distinct R2 references", async () => {
    const f = fixture();
    const results = await withPublicMediaRuntime(f.env, () => Promise.all([
      copyPublishedArtwork(f.client, source, "film-posters", legacy),
      prepareAvatarPublication(f.client, `${owner}/avatar.jpg`, owner),
    ]));
    expect(results.every((value) => value?.startsWith(`${owner}/r2-`) && value.endsWith(".webp"))).toBe(true);
    expect(f.bucket.put).toHaveBeenCalledTimes(2);
    expect(f.copy).not.toHaveBeenCalled();
    expect(f.output).toHaveBeenCalledWith({ format: "image/webp", quality: 82 });
  });

  it("refuses a production URL in staging and fails closed if purge is not configured", async () => {
    const f = fixture();
    expect(await withPublicMediaRuntime({ ...f.env, NEXT_PUBLIC_SUPABASE_URL: PRODUCTION_SUPABASE_URL }, () => copyPublishedArtwork(f.client, source, "film-posters", legacy))).toBeNull();
    expect(await withPublicMediaRuntime({ ...f.env, MEDIA_PURGE_API_TOKEN: undefined }, () => copyPublishedArtwork(f.client, source, "film-posters", legacy))).toBeNull();
    expect(f.bucket.put).not.toHaveBeenCalled();
  });

  it("preserves shared references and purges the exact unreferenced R2 URL even with writes disabled", async () => {
    const f = fixture(1);
    const path = `${owner}/r2-${"a".repeat(64)}.webp`;
    const fetchMock = vi.fn(async () => Response.json({ success: true }));
    vi.stubGlobal("fetch", fetchMock);
    await withPublicMediaRuntime(f.env, () => removePublishedArtwork(f.client, "film-posters", [path]));
    expect(f.bucket.delete).not.toHaveBeenCalled();
    f.eq.mockResolvedValue({ count: 0, error: null });
    await withPublicMediaRuntime({ ...f.env, PUBLIC_MEDIA_R2_WRITES: "false" }, () => removePublishedArtwork(f.client, "film-posters", [path]));
    expect(f.bucket.delete).toHaveBeenCalledWith(`film-posters/${path}`);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/purge_cache"), expect.objectContaining({ body: JSON.stringify({ files: [`https://media-staging.indiesociety.online/film-posters/${path}`] }) }));
  });
});

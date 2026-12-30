import { describe, expect, it, vi } from "vitest";
import { deleteOwnedR2Image, putPublicR2Image, type PublicR2Bucket } from "@/lib/media/r2-provider";
import { isR2PublicPath, r2PublicUrl } from "@/lib/utils/public-media";

const ownerId = "12345678-1234-1234-1234-123456789abc";
const anotherOwner = "abcdef01-1234-1234-1234-123456789abc";
const jpeg = new Blob([new Uint8Array([255, 216, 255, 0])], { type: "image/jpeg" });
const webp = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]);
const encode = vi.fn(async () => new Response(webp, { headers: { "Content-Type": "image/webp" } }));

function mockBucket() {
  const objects = new Map<string, { size: number; customMetadata: Record<string, string> }>();
  const bucket: PublicR2Bucket = {
    put: vi.fn(async (key, bytes, options) => {
      objects.set(key, { size: bytes.byteLength, customMetadata: options.customMetadata });
    }),
    head: vi.fn(async (key) => objects.get(key) ?? null),
    delete: vi.fn(async (key) => { objects.delete(key); }),
  };
  return { bucket, objects };
}

describe("R2 public media provider", () => {
  it("produces content-hashed immutable WebP references, verifies writes and deduplicates", async () => {
    const { bucket } = mockBucket();
    const options = { bucket, mediaBucket: "film-posters" as const, ownerId, file: jpeg, process: encode };
    const first = await putPublicR2Image(options);
    const second = await putPublicR2Image(options);
    expect(first.reused).toBe(false);
    expect(second.reused).toBe(true);
    expect(first.key).toBe(second.key);
    expect(isR2PublicPath(first.path)).toBe(true);
    expect(bucket.put).toHaveBeenCalledTimes(1);
    expect(bucket.put).toHaveBeenCalledWith(first.key, expect.any(ArrayBuffer), expect.objectContaining({ httpMetadata: { contentType: "image/webp", cacheControl: "public, max-age=300, s-maxage=86400" } }));
    expect(encode).toHaveBeenCalledWith(expect.any(Uint8Array), { width: 1000, quality: 82 });
    expect(r2PublicUrl("film-posters", first.path, true)).toBe(`https://media.indiesociety.online/${first.key}`);
    expect(r2PublicUrl("film-posters", first.path, false)).toBe(`https://media-staging.indiesociety.online/${first.key}`);
  });

  it("uses distinct immutable version keys for concurrent publication attempts", async () => {
    const { bucket } = mockBucket();
    const options = { bucket, mediaBucket: "film-stills" as const, ownerId, file: jpeg, process: encode, unique: true };
    const [first, second] = await Promise.all([putPublicR2Image(options), putPublicR2Image(options)]);
    expect(first.key).not.toBe(second.key);
    expect(first.sha256).toBe(second.sha256);
    expect(isR2PublicPath(first.path)).toBe(true);
    expect(isR2PublicPath(second.path)).toBe(true);
  });

  it("rejects invalid input and output without writing any objects", async () => {
    const { bucket } = mockBucket();
    const base = { bucket, mediaBucket: "avatars" as const, ownerId, file: jpeg };
    await expect(putPublicR2Image({ ...base, file: new Blob(["not an image"], { type: "image/jpeg" }), process: encode })).rejects.toThrow("Invalid image bytes");
    await expect(putPublicR2Image({ ...base, process: async () => new Response("invalid", { headers: { "Content-Type": "image/webp" } }) })).rejects.toThrow("Invalid optimized image");
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it("prevents cross-owner deletion and permits exact owned objects", async () => {
    const { bucket } = mockBucket();
    const stored = await putPublicR2Image({ bucket, mediaBucket: "avatars", ownerId, file: jpeg, process: encode });
    await expect(deleteOwnedR2Image(bucket, "avatars", stored.path, anotherOwner)).rejects.toThrow("Invalid media ownership");
    expect(bucket.delete).not.toHaveBeenCalled();
    await deleteOwnedR2Image(bucket, "avatars", stored.path, ownerId);
    expect(bucket.delete).toHaveBeenCalledWith(stored.key);
  });
});

import type { MediaBucket } from "@/lib/utils/images";
import { looksLikeImage, readLimitedImageBody } from "@/lib/utils/image-bytes";
import { r2ObjectKey, r2PathOwner } from "@/lib/utils/public-media";

// Structural interface for the Workers R2 binding, also injectable in tests.
export interface PublicR2Bucket {
  put(key: string, body: ArrayBuffer, options: {
    httpMetadata: { contentType: string; cacheControl: string };
    customMetadata: { sha256: string };
  }): Promise<unknown>;
  head(key: string): Promise<{ size: number; customMetadata?: Record<string, string> } | null>;
  delete(key: string): Promise<void>;
}

export interface PublicMediaProcessor {
  (input: Uint8Array<ArrayBuffer>, options: { width: number; quality: number }): Promise<Response>;
}

const MAX_INPUT_BYTES = 10 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const INPUT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const OWNER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Browser copies are deliberately short lived so a removed film or avatar
// cannot remain browser-cached for a year. CDN copies are explicitly purged.
export const PUBLIC_CACHE_CONTROL = "public, max-age=300, s-maxage=86400";

export const PUBLIC_MEDIA_WIDTH: Record<MediaBucket, number> = {
  avatars: 512,
  "film-posters": 1000,
  "film-stills": 1920,
  "series-media": 1920,
};

async function digest(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Server-only storage primitive. Callers must authorize the publication or
 * profile ownership before invoking it. Private submissions are not a valid
 * destination. The processor must perform a real image decode/transcode.
 */
export async function putPublicR2Image(options: {
  bucket: PublicR2Bucket;
  mediaBucket: MediaBucket;
  ownerId: string;
  file: Blob;
  process: PublicMediaProcessor;
  quality?: number;
  unique?: boolean;
}): Promise<{ path: string; key: string; sha256: string; bytes: number; reused: boolean }> {
  const { bucket, mediaBucket, ownerId, file, process } = options;
  if (!OWNER.test(ownerId) || !Object.hasOwn(PUBLIC_MEDIA_WIDTH, mediaBucket)) throw new Error("Invalid public media destination.");
  if (!INPUT_TYPES.has(file.type) || file.size <= 0 || file.size > MAX_INPUT_BYTES) throw new Error("Invalid image upload.");
  const input = new Uint8Array(await file.arrayBuffer());
  if (!looksLikeImage(file.type, input)) throw new Error("Invalid image bytes.");
  const requestedQuality = options.quality ?? 82;
  if (!Number.isInteger(requestedQuality) || requestedQuality < 60 || requestedQuality > 90) throw new Error("Invalid image quality.");
  const response = await process(input, { width: PUBLIC_MEDIA_WIDTH[mediaBucket], quality: requestedQuality });
  const type = response.headers.get("content-type")?.split(";")[0]?.trim();
  if (!response.ok || type !== "image/webp") {
    await response.body?.cancel().catch(() => {});
    throw new Error("Image encoding failed.");
  }
  const output = await readLimitedImageBody(response, MAX_OUTPUT_BYTES);
  if (!output || !looksLikeImage("image/webp", output)) throw new Error("Invalid optimized image.");
  const sha256 = await digest(output);
  // New publication attempts use a unique version even for identical bytes.
  // Rollback must never delete another concurrent publication's shared key.
  const path = `${ownerId.toLowerCase()}/r2-${sha256}${options.unique ? `-${crypto.randomUUID()}` : ""}.webp`;
  const key = r2ObjectKey(mediaBucket, path);
  const matches = (object: Awaited<ReturnType<PublicR2Bucket["head"]>>) => object?.size === output.byteLength && object.customMetadata?.sha256 === sha256;
  const existing = await bucket.head(key);
  if (existing && !matches(existing)) throw new Error("Existing R2 object failed integrity verification.");
  if (!existing) {
    await bucket.put(key, output.buffer, {
      httpMetadata: { contentType: "image/webp", cacheControl: PUBLIC_CACHE_CONTROL },
      customMetadata: { sha256 },
    });
    if (!matches(await bucket.head(key))) throw new Error("R2 write could not be verified.");
  }
  return { path, key, sha256, bytes: output.byteLength, reused: Boolean(existing) };
}

/** Delete only an exact content-hashed object in the authorized owner prefix. */
export async function deleteOwnedR2Image(bucket: PublicR2Bucket, mediaBucket: MediaBucket, path: string, ownerId: string): Promise<void> {
  if (!OWNER.test(ownerId) || r2PathOwner(path)?.toLowerCase() !== ownerId.toLowerCase()) throw new Error("Invalid media ownership.");
  await bucket.delete(r2ObjectKey(mediaBucket, path));
}

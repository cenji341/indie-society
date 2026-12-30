import { isMediaBucket, type MediaBucket } from "./images";

const R2_PATH = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/r2-([a-f0-9]{64})(?:-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})?\.webp$/i;
export const PRODUCTION_MEDIA_ORIGIN = "https://media.indiesociety.online";
export const STAGING_MEDIA_ORIGIN = "https://media-staging.indiesociety.online";

export function isR2PublicPath(path: string): boolean {
  return R2_PATH.test(path);
}

export function r2ObjectKey(bucket: MediaBucket, path: string): string {
  if (!isMediaBucket(bucket) || !isR2PublicPath(path)) throw new Error("Invalid R2 public media reference.");
  return `${bucket}/${path}`;
}

export function r2PublicUrl(bucket: MediaBucket, path: string, production: boolean): string {
  return `${production ? PRODUCTION_MEDIA_ORIGIN : STAGING_MEDIA_ORIGIN}/${r2ObjectKey(bucket, path)}`;
}

export function r2PathOwner(path: string): string | null {
  return R2_PATH.exec(path)?.[1] ?? null;
}

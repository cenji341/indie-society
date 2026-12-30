import { PRODUCTION_SUPABASE_URL } from "@/lib/config/environment";
import { isR2PublicPath, r2PublicUrl } from "./public-media";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

function encodePath(path: string): string {
  return path
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

/** Builds the public URL for an object in a public storage bucket. */
export function publicStorageUrl(
  bucket: "avatars" | "film-posters" | "film-stills" | "series-media",
  path: string | null | undefined,
): string | null {
  if (!path) return null;
  if (!SUPABASE_URL) return null;
  if (isR2PublicPath(path)) return r2PublicUrl(bucket, path, SUPABASE_URL.replace(/\/+$/, "") === PRODUCTION_SUPABASE_URL.replace(/\/+$/, ""));
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${encodePath(path)}`;
}

export const STORAGE_BUCKETS = {
  avatars: "avatars",
  submission: "submission-media",
  posters: "film-posters",
  stills: "film-stills",
} as const;

export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageMime = (typeof IMAGE_MIME_TYPES)[number];

export const IMAGE_EXTENSIONS: Record<AllowedImageMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const MAX_STILLS = 8;

export function extensionOf(path: string): string {
  const clean = path.split("?")[0] ?? "";
  const idx = clean.lastIndexOf(".");
  return idx === -1 ? "" : clean.slice(idx + 1).toLowerCase();
}

export function isAllowedImageExtension(path: string): boolean {
  return ["jpg", "jpeg", "png", "webp"].includes(extensionOf(path));
}

/** Validates that a stored media path sits inside the user's own folder. */
export function isOwnedMediaPath(path: string, userId: string): boolean {
  if (!path || path.includes("..") || path.startsWith("/") || path.includes("\\")) return false;
  return path.startsWith(`${userId}/`) && isAllowedImageExtension(path);
}

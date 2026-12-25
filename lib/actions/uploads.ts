"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { canSubmitFilms } from "@/lib/permissions/roles";
import { imageBytesMatchPath } from "@/lib/utils/image";
import { isOwnedMediaPath, MAX_AVATAR_BYTES, MAX_IMAGE_BYTES } from "@/lib/utils/storage";

const uploadCheckSchema = z.object({
  bucket: z.enum(["avatars", "submission-media"]),
  path: z.string().trim().min(1).max(400),
});

export interface UploadVerificationResult {
  ok: boolean;
  error?: string;
}

/**
 * Server-side post-upload verification for direct-to-Storage image uploads.
 * Reads the stored object with the caller's own session (storage RLS still
 * applies), checks the real file signature against the path extension, and
 * removes the object if it is not a valid JPEG/PNG/WebP image. This avoids
 * trusting the browser-provided MIME type.
 */
export async function verifyUploadedImageAction(
  bucketInput: string,
  pathInput: string,
): Promise<UploadVerificationResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };

  const parsed = uploadCheckSchema.safeParse({ bucket: bucketInput, path: pathInput });
  if (!parsed.success) return { ok: false, error: "Invalid upload." };
  const { bucket, path } = parsed.data;

  if (!isOwnedMediaPath(path, ctx.user.id)) {
    return { ok: false, error: "Invalid upload path." };
  }
  if (bucket === "avatars") {
    if (!/^[0-9a-f-]{36}\/[a-z0-9-]+\.(jpg|jpeg|png|webp)$/i.test(path)) {
      return { ok: false, error: "Invalid upload path." };
    }
  } else {
    if (!canSubmitFilms(ctx.profile.role)) {
      return { ok: false, error: "Activate a filmmaker profile before uploading film artwork." };
    }
    // submission-media/<userId>/<filmId or curated>/<file>
    if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[a-z0-9-]+\.(jpg|jpeg|png|webp)$/i.test(path)) {
      return { ok: false, error: "Invalid upload path." };
    }
  }

  const supabase = await createClient();
  let data: Blob | null = null;
  let error: unknown = null;
  try {
    const download = await supabase.storage.from(bucket).download(path);
    data = download.data;
    error = download.error;
  } catch {
    error = new Error("download_failed");
  }
  if (error || !data) {
    return { ok: false, error: "We couldn't verify the uploaded image right now. Please try again." };
  }

  const maxBytes = bucket === "avatars" ? MAX_AVATAR_BYTES : MAX_IMAGE_BYTES;
  if (data.size <= 0 || data.size > maxBytes) {
    await supabase.storage.from(bucket).remove([path]);
    return { ok: false, error: "Image must be between 1 byte and the allowed size limit." };
  }

  const header = new Uint8Array(await data.slice(0, 16).arrayBuffer());
  if (!imageBytesMatchPath(header, path)) {
    await supabase.storage.from(bucket).remove([path]);
    return { ok: false, error: "That file is not a valid JPEG, PNG or WebP image. Please choose a real image file." };
  }

  return { ok: true };
}

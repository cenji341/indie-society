import { AsyncLocalStorage } from "node:async_hooks";
import type { CloudflareImagesBinding } from "@/worker/media";
import { PRODUCTION_SUPABASE_URL, DEV_SUPABASE_URL } from "@/lib/config/environment";
import { type PublicR2Bucket, putPublicR2Image } from "./r2-provider";
import { isR2PublicPath, r2ObjectKey, r2PublicUrl } from "@/lib/utils/public-media";
import type { MediaBucket } from "@/lib/utils/images";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface PublicMediaRuntimeEnv {
  APP_ENV?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  PUBLIC_MEDIA_R2_WRITES?: string;
  PUBLIC_MEDIA?: PublicR2Bucket;
  IMAGES?: CloudflareImagesBinding;
  MEDIA_PURGE_ZONE_ID?: string;
  MEDIA_PURGE_API_TOKEN?: string;
}

// vinext may instantiate server modules in more than one build layer. Use
// one named request-local store across layers, never a mutable global env.
const storeKey = Symbol.for("indiesociety.public-media.request-context.v1");
const globals = globalThis as typeof globalThis & { [storeKey]?: AsyncLocalStorage<PublicMediaRuntimeEnv> };
const storage = globals[storeKey] ??= new AsyncLocalStorage<PublicMediaRuntimeEnv>();

export function withPublicMediaRuntime<T>(env: PublicMediaRuntimeEnv, callback: () => T): T {
  return storage.run(env, callback);
}

function checkedRuntime() {
  const env = storage.getStore();
  if (!env) return null;
  const production = env.APP_ENV === "production";
  const expected = production ? PRODUCTION_SUPABASE_URL : DEV_SUPABASE_URL;
  if (env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "") !== expected.replace(/\/+$/, "")) throw new Error("Public media environment mismatch.");
  return { env, production };
}

function writableRuntime() {
  if (storage.getStore()?.PUBLIC_MEDIA_R2_WRITES !== "true") return null;
  const runtime = checkedRuntime();
  if (!runtime?.env.PUBLIC_MEDIA || !runtime.env.IMAGES || !/^[a-f0-9]{32}$/i.test(runtime.env.MEDIA_PURGE_ZONE_ID ?? "") || !runtime.env.MEDIA_PURGE_API_TOKEN) throw new Error("R2 publication is not configured.");
  return runtime;
}

export async function copyPublishedArtwork(client: SupabaseClient, source: string, bucket: MediaBucket, legacyPath: string): Promise<string | null> {
  try {
    const runtime = writableRuntime();
    if (!runtime) {
      const { error } = await client.storage.from("submission-media").copy(source, legacyPath, { destinationBucket: bucket });
      return error ? null : legacyPath;
    }
    const { data, error } = await client.storage.from("submission-media").download(source);
    if (error || !data) return null;
    return await optimizeForPublication(data, bucket, legacyPath.split("/")[0], runtime);
  } catch {
    return null;
  }
}

async function optimizeForPublication(file: Blob, bucket: MediaBucket, ownerId: string, runtime: NonNullable<ReturnType<typeof writableRuntime>>) {
  const result = await putPublicR2Image({
    bucket: runtime.env.PUBLIC_MEDIA!, mediaBucket: bucket, ownerId, file, unique: true,
    process: async (input, { width, quality }) => {
      const response = await runtime.env.IMAGES!.input(new Blob([input]).stream()).transform({ width }).output({ format: "image/webp", quality });
      return response.response();
    },
  });
  return result.path;
}

/** Avatar uploads retain the existing authenticated upload and validation flow;
 * convert the verified owned upload prior to making it the profile reference. */
export async function prepareAvatarPublication(client: SupabaseClient, source: string, ownerId: string): Promise<string | null> {
  try {
    if (!source.startsWith(`${ownerId}/`) || isR2PublicPath(source)) return null;
    const runtime = writableRuntime();
    if (!runtime) return source;
    const { data, error } = await client.storage.from("avatars").download(source);
    if (error || !data || data.size > 5 * 1024 * 1024) return null;
    return await optimizeForPublication(data, "avatars", ownerId, runtime);
  } catch { return null; }
}

// All R2 removals are guarded by a fresh reference check. For staff, RLS
// permits reading the film/series media rows; for avatars, the owner can read
// their own profile. No service role key is necessary. Any read failure blocks
// deletion. Unique new version keys eliminate publication-attempt aliasing.
async function hasReference(client: SupabaseClient, bucket: MediaBucket, path: string): Promise<boolean> {
  const targets = bucket === "film-posters" ? [["films", "poster_public_path"]]
    : bucket === "film-stills" ? [["film_media", "public_path"]]
      : bucket === "avatars" ? [["profiles", "avatar_path"]]
        : [["series", "poster_public_path"], ["series", "backdrop_public_path"], ["series_episodes", "thumbnail_public_path"]];
  for (const [table, column] of targets) {
    const { count, error } = await client.from(table).select("id", { count: "exact", head: true }).eq(column, path);
    if (error || count === null || count > 0) return true;
  }
  return false;
}

export async function removePublishedArtwork(client: SupabaseClient, bucket: MediaBucket, paths: string[]): Promise<void> {
  const legacy = paths.filter((path) => !isR2PublicPath(path));
  if (legacy.length) await client.storage.from(bucket).remove(legacy);
  for (const path of [...new Set(paths.filter(isR2PublicPath))]) {
    try {
      // Cleanup must not be gated by the write flag: rollback of the feature
      // must still allow removal of already-published R2 objects.
      const runtime = checkedRuntime();
      if (!runtime?.env.PUBLIC_MEDIA || !runtime.env.MEDIA_PURGE_API_TOKEN || !/^[a-f0-9]{32}$/i.test(runtime.env.MEDIA_PURGE_ZONE_ID ?? "")) throw new Error("missing_media_cleanup_config");
      if (await hasReference(client, bucket, path)) continue;
      await runtime.env.PUBLIC_MEDIA.delete(r2ObjectKey(bucket, path));
      const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${runtime.env.MEDIA_PURGE_ZONE_ID}/purge_cache`, {
        method: "POST", headers: { Authorization: `Bearer ${runtime.env.MEDIA_PURGE_API_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ files: [r2PublicUrl(bucket, path, runtime.production)] }), redirect: "error", signal: AbortSignal.timeout(10000),
      });
      if (!response.ok || (await response.json() as { success?: boolean }).success !== true) throw new Error("cdn_purge_failed");
    } catch {
      // Existing moderation actions intentionally use best-effort object cleanup.
      // Log the exact public key only (no credentials or private source paths).
      console.error(JSON.stringify({ event: "public_media_cleanup_failed", bucket, path }));
    }
  }
}

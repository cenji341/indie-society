import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";

export const PUBLIC_CONTENT_TAGS = {
  home: "public-home",
  films: "public-films",
  series: "public-series",
  filmmakers: "public-filmmakers",
} as const;

export type PublicContentTag = (typeof PUBLIC_CONTENT_TAGS)[keyof typeof PUBLIC_CONTENT_TAGS];

/**
 * Wrapper around Next's `unstable_cache` for public catalogue data.
 *
 * The isolated `test` environment (used by Playwright E2E and DB tests) reads
 * live data so tests that mutate the isolated dev database directly are
 * deterministic. Development, staging and production keep shared caching with
 * tag-based invalidation (KV adapter on Cloudflare Workers).
 */
export function cachedPublic<Args extends unknown[], Result>(
  fn: (...args: Args) => Promise<Result>,
  keyParts: string[],
  options: { revalidate: number; tags: string[] },
): (...args: Args) => Promise<Result> {
  if ((process.env.APP_ENV ?? "").trim().toLowerCase() === "test") return fn;
  return unstable_cache(fn, keyParts, options);
}

/**
 * Invalidates cached public catalogue/detail data immediately after a
 * publication, moderation, removal or public-profile change. `expire: 0`
 * prevents serving stale public data after a mutation while still allowing
 * `revalidatePath` to refresh rendered routes.
 */
export function revalidatePublicContent(tags?: readonly PublicContentTag[]): void {
  const selected = tags && tags.length > 0 ? tags : Object.values(PUBLIC_CONTENT_TAGS);
  for (const tag of new Set(selected)) {
    revalidateTag(tag, { expire: 0 });
  }
}

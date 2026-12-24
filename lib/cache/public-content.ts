import "server-only";
import { revalidateTag } from "next/cache";

export const PUBLIC_CONTENT_TAGS = {
  home: "public-home",
  films: "public-films",
  series: "public-series",
  filmmakers: "public-filmmakers",
} as const;

export type PublicContentTag = (typeof PUBLIC_CONTENT_TAGS)[keyof typeof PUBLIC_CONTENT_TAGS];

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

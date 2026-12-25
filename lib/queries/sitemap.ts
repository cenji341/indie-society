import "server-only";
import { cachedPublic } from "@/lib/cache/public-content";
import { createPublicClient } from "@/lib/supabase/public";

export interface SitemapData {
  films: Array<{ slug: string; published_at: string | null; created_at: string }>;
  filmmakers: Array<{ username: string; created_at: string }>;
}

const getSitemapDataCached = cachedPublic(
  async (): Promise<SitemapData> => {
    const supabase = createPublicClient();
    const [filmsRes, filmmakersRes, ownersRes] = await Promise.all([
      supabase
        .from("published_films")
        .select("slug, published_at, created_at, filmmaker_username")
        .order("published_at", { ascending: false })
        .limit(2000),
      supabase
        .from("filmmaker_directory")
        .select("username, created_at")
        .order("created_at", { ascending: false })
        .limit(2000),
      supabase.from("published_films").select("filmmaker_username").limit(2000),
    ]);

    const filmRows = (filmsRes.data ?? []) as Array<{
      slug: string;
      published_at: string | null;
      created_at: string;
      filmmaker_username: string | null;
    }>;
    const publishedUsernames = new Set<string>();
    for (const row of (ownersRes.data ?? []) as Array<{ filmmaker_username: string | null }>) {
      if (row.filmmaker_username) publishedUsernames.add(row.filmmaker_username);
    }
    const filmmakers = ((filmmakersRes.data ?? []) as Array<{ username: string; created_at: string }>).filter(
      (filmmaker) => publishedUsernames.has(filmmaker.username),
    );
    return {
      films: filmRows.map(({ slug, published_at, created_at }) => ({ slug, published_at, created_at })),
      filmmakers,
    };
  },
  ["public-sitemap-data"],
  {
    revalidate: 600,
    tags: ["public-films", "public-filmmakers"],
  },
);

export async function getSitemapData(): Promise<SitemapData> {
  return getSitemapDataCached();
}

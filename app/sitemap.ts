import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/supabase/env";
import { createPublicClient } from "@/lib/supabase/public";

// Sitemap is generated per request so newly published films appear immediately.
export const dynamic = "force-dynamic";

const STATIC_ROUTES: Array<{ path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }> = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/films", priority: 0.9, changeFrequency: "daily" },
  { path: "/filmmakers", priority: 0.8, changeFrequency: "weekly" },
  { path: "/about", priority: 0.5, changeFrequency: "monthly" },
  { path: "/submission-guidelines", priority: 0.6, changeFrequency: "monthly" },
  { path: "/guidelines", priority: 0.4, changeFrequency: "monthly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "monthly" },
  { path: "/terms", priority: 0.3, changeFrequency: "monthly" },
  { path: "/contact", priority: 0.3, changeFrequency: "monthly" },
  { path: "/feedback", priority: 0.3, changeFrequency: "monthly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = getSiteUrl();
  const now = new Date();

  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: `${site}${route.path}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  try {
    const supabase = createPublicClient();
    // published_films only contains approved + published films (enforced by view + RLS).
    const [filmsRes, filmmakersRes] = await Promise.all([
      supabase
        .from("published_films")
        .select("slug, published_at, created_at")
        .order("published_at", { ascending: false })
        .limit(2000),
      supabase
        .from("filmmaker_directory")
        .select("username, created_at")
        .order("created_at", { ascending: false })
        .limit(2000),
    ]);

    const publishedUsernames = new Set<string>();
    const filmRows = (filmsRes.data ?? []) as Array<{ slug: string; published_at: string | null; created_at: string }>;
    const { data: owners } = await supabase.from("published_films").select("filmmaker_username").limit(2000);
    for (const row of (owners ?? []) as Array<{ filmmaker_username: string }>) {
      publishedUsernames.add(row.filmmaker_username);
    }

    for (const film of filmRows) {
      entries.push({
        url: `${site}/films/${film.slug}`,
        lastModified: new Date(film.published_at ?? film.created_at),
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }

    // Only filmmakers with published work are included in the sitemap.
    for (const filmmaker of (filmmakersRes.data ?? []) as Array<{ username: string; created_at: string }>) {
      if (!publishedUsernames.has(filmmaker.username)) continue;
      entries.push({
        url: `${site}/filmmakers/${filmmaker.username}`,
        lastModified: new Date(filmmaker.created_at),
        changeFrequency: "weekly",
        priority: 0.6,
      });
    }
  } catch (error) {
    // A database hiccup should not take down the sitemap; static routes still resolve.
    console.error("Sitemap enrichment failed:", error);
  }

  return entries;
}

import "server-only";
import { cache } from "react";
import { cachedPublic } from "@/lib/cache/public-content";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { FILMMAKERS_PAGE_SIZE } from "@/lib/validation/queries";
import type { Profile, PublishedFilm, PublishedSeries } from "@/types/domain";

export interface FilmmakerDirectoryEntry {
  user_id: string;
  username: string;
  display_name: string;
  avatar_path: string | null;
  professional_name: string;
  biography: string;
  public_location: string | null;
  website_url: string | null;
  imdb_url?: string | null;
  created_at: string;
}

export interface FilmmakerListItem extends FilmmakerDirectoryEntry {
  publishedCount: number;
  publishedSeriesCount: number;
}

export interface FilmmakerListResult {
  filmmakers: FilmmakerListItem[];
  total: number;
  page: number;
  pageCount: number;
}

async function fetchFilmmakers(q: string, page: number): Promise<FilmmakerListResult> {
    const supabase = createPublicClient();
    const safePage = Math.max(1, page);
    const from = (safePage - 1) * FILMMAKERS_PAGE_SIZE;
    const to = from + FILMMAKERS_PAGE_SIZE - 1;

    let query = supabase.from("filmmaker_directory").select("*", { count: "exact" });
    if (q) {
      query = query.or(`professional_name.ilike.%${q}%,display_name.ilike.%${q}%,username.ilike.%${q}%`);
    }
    const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, to);
    if (error) throw new Error("Unable to load filmmakers right now.");

    const entries = (data ?? []) as unknown as FilmmakerDirectoryEntry[];
    const counts = new Map<string, number>();
    const seriesCounts = new Map<string, number>();
    if (entries.length > 0) {
      const { data: filmRows } = await supabase
        .from("published_films")
        .select("filmmaker_username")
        .in(
          "filmmaker_username",
          entries.map((entry) => entry.username),
        );
      const { data: seriesRows } = await supabase
        .from("published_series")
        .select("filmmaker_username")
        .in("filmmaker_username", entries.map((entry) => entry.username));
      for (const row of (seriesRows ?? []) as Array<{ filmmaker_username: string | null }>) {
        if (row.filmmaker_username) {
          seriesCounts.set(row.filmmaker_username, (seriesCounts.get(row.filmmaker_username) ?? 0) + 1);
        }
      }
      for (const row of (filmRows ?? []) as Array<{ filmmaker_username: string | null }>) {
        if (row.filmmaker_username) {
          counts.set(row.filmmaker_username, (counts.get(row.filmmaker_username) ?? 0) + 1);
        }
      }
    }

    const total = count ?? 0;
    return {
      filmmakers: entries.map((entry) => ({
        ...entry,
        publishedCount: counts.get(entry.username) ?? 0,
        publishedSeriesCount: seriesCounts.get(entry.username) ?? 0,
      })),
      total,
      page: safePage,
      pageCount: Math.max(1, Math.ceil(total / FILMMAKERS_PAGE_SIZE)),
    };
}

const listFilmmakersCached = cachedPublic(
  fetchFilmmakers,
  ["public-filmmakers-list"],
  { revalidate: 120, tags: ["public-filmmakers", "public-films", "public-series"] },
);

export async function listFilmmakers(q: string, page: number): Promise<FilmmakerListResult> {
  if (q.trim()) return fetchFilmmakers(q, page);
  return listFilmmakersCached(q, page);
}

export interface FilmmakerProfilePageData {
  profile: Profile;
  filmmaker: FilmmakerDirectoryEntry;
  films: PublishedFilm[];
  series: PublishedSeries[];
  otherCredits: Array<{
    id: string;
    film_id: string;
    credit_type: string;
    person_name: string;
    slug: string;
    title: string;
    release_year: number | null;
    poster_public_path: string | null;
  }>;
}

const getFilmmakerByUsernameCached = cachedPublic(
  async (username: string): Promise<FilmmakerProfilePageData | null> => {
    if (!/^[a-z0-9_]{3,30}$/.test(username)) return null;
    const supabase = createPublicClient();
    const { data: profileRow } = await supabase
      .from("profiles")
      .select("id, username, display_name, bio, avatar_path, location, website_url, social_links, role, created_at, updated_at")
      .eq("username", username)
      .maybeSingle();
    if (!profileRow) return null;
    const profile = profileRow as unknown as Profile;
    if (profile.role !== "filmmaker") return null;

    const { data: filmmakerRow } = await supabase
      .from("filmmaker_directory")
      .select("*")
      .eq("username", username)
      .maybeSingle();
    if (!filmmakerRow) return null;

    const [filmsRes, seriesRes, creditsRes] = await Promise.all([
      supabase
        .from("published_films")
        .select("*")
        .eq("filmmaker_username", username)
        .order("published_at", { ascending: false }),
      supabase
        .from("published_series")
        .select("*")
        .eq("filmmaker_username", username)
        .order("published_at", { ascending: false }),
      supabase
        .from("published_film_credits")
        .select("id, film_id, credit_type, person_name, slug, title, release_year, poster_public_path")
        .eq("profile_id", profile.id)
        .order("release_year", { ascending: false })
        .limit(24),
    ]);

    const films = (filmsRes.data ?? []) as unknown as PublishedFilm[];
    const ownedFilmIds = new Set(films.map((film) => film.id));
    const otherCredits = (
      (creditsRes.data ?? []) as unknown as FilmmakerProfilePageData["otherCredits"]
    ).filter((credit) => !ownedFilmIds.has(credit.film_id));

    return {
      profile,
      filmmaker: filmmakerRow as unknown as FilmmakerDirectoryEntry,
      films,
      series: (seriesRes.data ?? []) as unknown as PublishedSeries[],
      otherCredits,
    };
  },
  ["public-filmmaker-by-username"],
  { revalidate: 120, tags: ["public-filmmakers", "public-films", "public-series"] },
);

export const getFilmmakerByUsername = cache(
  async (username: string): Promise<FilmmakerProfilePageData | null> => {
    const data = await getFilmmakerByUsernameCached(username);
    if (!data) return null;
    // A cached catalogue entry may outlive a ban, deletion or username change.
    const { data: current, error } = await createPublicClient().from("filmmaker_directory")
      .select("user_id").eq("user_id", data.profile.id).eq("username", username).maybeSingle();
    if (error) throw new Error("Unable to check filmmaker availability.");
    return current ? data : null;
  },
);

export async function listAllFilmmakersForSelect(): Promise<
  Array<{ user_id: string; username: string; professional_name: string; display_name: string }>
> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("filmmaker_directory")
    .select("user_id, username, professional_name, display_name")
    .order("professional_name", { ascending: true })
    .limit(500);
  return (data ?? []) as unknown as Array<{
    user_id: string;
    username: string;
    professional_name: string;
    display_name: string;
  }>;
}

import "server-only";
import { cache } from "react";
import { cachedPublic } from "@/lib/cache/public-content";
import { createPublicClient } from "@/lib/supabase/public";
import type {
  CuratedFilmMetadata,
  FilmCredit,
  FilmMediaRow,
  Genre,
  PublishedFilm,
} from "@/types/domain";
import type { FilmSort, RuntimeBucket } from "@/lib/validation/queries";

export interface FilmListParams {
  q?: string;
  genre?: string;
  country?: string;
  language?: string;
  year?: number;
  runtime?: RuntimeBucket;
  sort?: FilmSort;
  page?: number;
  perPage?: number;
}

export interface FilmListResult {
  films: PublishedFilm[];
  total: number;
  page: number;
  pageCount: number;
}

const PUBLIC_CACHE_TAGS = ["public-films"];

async function fetchPublishedFilms(params: FilmListParams): Promise<FilmListResult> {
    const supabase = createPublicClient();
    const page = Math.max(1, params.page ?? 1);
    const perPage = Math.min(48, Math.max(1, params.perPage ?? 12));
    const from = (page - 1) * perPage;
    const to = from + perPage - 1;

    let query = supabase.from("published_films").select("*", { count: "exact" });

    if (params.q) {
      // search_text (published_films view) contains title, tagline, synopsis,
      // creator/filmmaker names, credits/cast, country, language and studio.
      query = query.ilike("search_text", `%${params.q}%`);
    }
    if (params.genre) query = query.contains("genre_slugs", [params.genre]);
    if (params.country) query = query.eq("country", params.country);
    if (params.language) query = query.eq("language", params.language);
    if (params.year) query = query.eq("release_year", params.year);
    if (params.runtime === "under10") query = query.lt("runtime_minutes", 10);
    if (params.runtime === "short") query = query.lt("runtime_minutes", 20);
    if (params.runtime === "mid") query = query.gte("runtime_minutes", 20).lt("runtime_minutes", 60);
    if (params.runtime === "feature") query = query.gte("runtime_minutes", 60);

    switch (params.sort ?? "recent") {
      case "oldest":
        query = query.order("published_at", { ascending: true }).order("created_at", { ascending: true });
        break;
      case "year_desc":
        query = query.order("release_year", { ascending: false, nullsFirst: false }).order("published_at", { ascending: false });
        break;
      case "year_asc":
        query = query.order("release_year", { ascending: true, nullsFirst: false }).order("published_at", { ascending: false });
        break;
      case "title_asc":
        query = query.order("title", { ascending: true });
        break;
      case "recent":
      default:
        query = query.order("published_at", { ascending: false }).order("created_at", { ascending: false });
        break;
    }

    const { data, count, error } = await query.order("id", { ascending: true }).range(from, to);
    if (error) throw new Error("Unable to load the film catalogue right now.");

    const total = count ?? 0;
    return {
      films: (data ?? []) as unknown as PublishedFilm[],
      total,
      page,
      pageCount: Math.max(1, Math.ceil(total / perPage)),
    };
}

const listPublishedFilmsCached = cachedPublic(
  fetchPublishedFilms,
  ["public-films-list"],
  { revalidate: 60, tags: PUBLIC_CACHE_TAGS },
);

export async function listPublishedFilms(params: FilmListParams): Promise<FilmListResult> {
  // Arbitrary search terms must not pollute the shared data cache.
  if (params.q?.trim()) return fetchPublishedFilms(params);
  return listPublishedFilmsCached(params);
}

const listPublishedYearsCached = cachedPublic(
  async (): Promise<number[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_films")
      .select("release_year")
      .not("release_year", "is", null)
      .order("release_year", { ascending: false })
      .limit(500);
    const years = new Set<number>();
    for (const row of (data ?? []) as Array<{ release_year: number | null }>) {
      if (typeof row.release_year === "number") years.add(row.release_year);
    }
    return [...years].sort((a, b) => b - a);
  },
  ["public-films-years"],
  { revalidate: 300, tags: PUBLIC_CACHE_TAGS },
);

export async function listPublishedYears(): Promise<number[]> {
  return listPublishedYearsCached();
}

const listPublishedCountriesCached = cachedPublic(
  async (): Promise<string[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_films")
      .select("country")
      .not("country", "is", null)
      .order("country", { ascending: true })
      .limit(1000);
    const values = new Set<string>();
    for (const row of (data ?? []) as Array<{ country: string | null }>) {
      const value = row.country?.trim();
      if (value) values.add(value);
    }
    return [...values].sort((a, b) => a.localeCompare(b));
  },
  ["public-films-countries"],
  { revalidate: 300, tags: PUBLIC_CACHE_TAGS },
);

export async function listPublishedCountries(): Promise<string[]> {
  return listPublishedCountriesCached();
}

const listPublishedLanguagesCached = cachedPublic(
  async (): Promise<string[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_films")
      .select("language")
      .not("language", "is", null)
      .order("language", { ascending: true })
      .limit(1000);
    const values = new Set<string>();
    for (const row of (data ?? []) as Array<{ language: string | null }>) {
      const value = row.language?.trim();
      if (value) values.add(value);
    }
    return [...values].sort((a, b) => a.localeCompare(b));
  },
  ["public-films-languages"],
  { revalidate: 300, tags: PUBLIC_CACHE_TAGS },
);

export async function listPublishedLanguages(): Promise<string[]> {
  return listPublishedLanguagesCached();
}

const listGenresCached = cachedPublic(
  async (): Promise<Genre[]> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("genres")
      .select("id, name, slug, display_order")
      .order("display_order", { ascending: true });
    if (error) throw new Error("Unable to load genres right now.");
    return (data ?? []) as unknown as Genre[];
  },
  ["public-genres"],
  { revalidate: 3600, tags: PUBLIC_CACHE_TAGS },
);

export async function listGenres(): Promise<Genre[]> {
  return listGenresCached();
}

export interface PublishedFilmDetail {
  film: PublishedFilm;
  credits: FilmCredit[];
  media: FilmMediaRow[];
  curated: CuratedFilmMetadata | null;
  filmmakerNote: string | null;
  creatorLinks: {
    websiteUrl: string | null;
    socialLinks: Record<string, string>;
  };
}

const getPublishedFilmCached = cachedPublic(
  async (slug: string): Promise<PublishedFilmDetail | null> => {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
    const supabase = createPublicClient();
    const { data: film, error } = await supabase
      .from("published_films")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (error || !film) return null;

    const typedFilm = film as unknown as PublishedFilm;
    const [creditsRes, mediaRes, curatedRes, creatorRes, noteRes] = await Promise.all([
      supabase
        .from("credits")
        .select("id, film_id, profile_id, person_name, credit_type, display_order, created_at")
        .eq("film_id", typedFilm.id)
        .order("display_order", { ascending: true }),
      supabase
        .from("film_media")
        .select("id, film_id, storage_path, public_path, media_type, alt_text, display_order, created_at")
        .eq("film_id", typedFilm.id)
        .order("display_order", { ascending: true }),
      supabase.from("curated_film_metadata").select("*").eq("film_id", typedFilm.id).maybeSingle(),
      typedFilm.filmmaker_id && typedFilm.source_type === "filmmaker_submission"
        ? supabase.from("profiles").select("website_url, social_links").eq("id", typedFilm.filmmaker_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from("films").select("filmmaker_note").eq("id", typedFilm.id).maybeSingle(),
    ]);

    const credits = ((creditsRes.data ?? []) as unknown as FilmCredit[]).sort((a, b) => {
      const order = ["director", "writer", "producer", "cast", "other"];
      const diff = order.indexOf(a.credit_type) - order.indexOf(b.credit_type);
      return diff !== 0 ? diff : a.display_order - b.display_order;
    });

    const creator = creatorRes.data as { website_url?: string | null; social_links?: Record<string, string> | null } | null;
    return {
      film: typedFilm,
      filmmakerNote: (noteRes.data as { filmmaker_note?: string | null } | null)?.filmmaker_note ?? null,
      credits,
      media: (mediaRes.data ?? []) as unknown as FilmMediaRow[],
      curated: (curatedRes.data ?? null) as unknown as CuratedFilmMetadata | null,
      creatorLinks: {
        websiteUrl: typedFilm.official_website_url ?? creator?.website_url ?? null,
        socialLinks: creator?.social_links ?? {},
      },
    };
  },
  ["public-film-by-slug"],
  { revalidate: 60, tags: PUBLIC_CACHE_TAGS },
);

/** React cache deduplicates metadata + page calls within one render. */
export const getPublishedFilmBySlug = cache(
  async (slug: string): Promise<PublishedFilmDetail | null> => getPublishedFilmCached(slug),
);

const getRelatedPublishedFilmsCached = cachedPublic(
  async (filmId: string, genreSlugs: string[], limit: number): Promise<PublishedFilm[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_films")
      .select("*")
      .neq("id", filmId)
      .overlaps("genre_slugs", genreSlugs)
      .order("published_at", { ascending: false })
      .limit(limit);
    return (data ?? []) as unknown as PublishedFilm[];
  },
  ["public-related-films"],
  { revalidate: 120, tags: PUBLIC_CACHE_TAGS },
);

export async function getRelatedPublishedFilms(film: PublishedFilm, limit = 4): Promise<PublishedFilm[]> {
  if (!film.genre_slugs || film.genre_slugs.length === 0) return [];
  return getRelatedPublishedFilmsCached(film.id, film.genre_slugs, limit);
}

const getMoreFromFilmmakerCached = cachedPublic(
  async (username: string, filmId: string, limit: number): Promise<PublishedFilm[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_films")
      .select("*")
      .eq("filmmaker_username", username)
      .neq("id", filmId)
      .order("published_at", { ascending: false })
      .limit(limit);
    return (data ?? []) as unknown as PublishedFilm[];
  },
  ["public-more-from-filmmaker"],
  { revalidate: 120, tags: PUBLIC_CACHE_TAGS },
);

export async function getMoreFromFilmmaker(film: PublishedFilm, limit = 4): Promise<PublishedFilm[]> {
  if (film.source_type === "curated_open_license" || film.filmmaker_role !== "filmmaker" || !film.filmmaker_username) return [];
  return getMoreFromFilmmakerCached(film.filmmaker_username, film.id, limit);
}

const listFeaturedFilmsCached = cachedPublic(
  async (limit: number): Promise<PublishedFilm[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_films")
      .select("*")
      .eq("is_featured", true)
      .order("featured_order", { ascending: true, nullsFirst: false })
      .order("published_at", { ascending: false })
      .limit(limit);
    return (data ?? []) as unknown as PublishedFilm[];
  },
  ["public-featured-films"],
  { revalidate: 60, tags: PUBLIC_CACHE_TAGS },
);

export async function listFeaturedFilms(limit = 6): Promise<PublishedFilm[]> {
  return listFeaturedFilmsCached(limit);
}

const listRecentFilmsCached = cachedPublic(
  async (limit: number): Promise<PublishedFilm[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_films")
      .select("*")
      .order("published_at", { ascending: false })
      .limit(limit);
    return (data ?? []) as unknown as PublishedFilm[];
  },
  ["public-recent-films"],
  { revalidate: 60, tags: PUBLIC_CACHE_TAGS },
);

export async function listRecentFilms(limit = 8): Promise<PublishedFilm[]> {
  return listRecentFilmsCached(limit);
}

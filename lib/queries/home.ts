import "server-only";
import { cachedPublic } from "@/lib/cache/public-content";
import { createPublicClient } from "@/lib/supabase/public";
import { listFeaturedFilms, listGenres } from "./films";
import { listFeaturedSeries, listNewEpisodes, listRecentSeries } from "./series";
import type { FilmmakerDirectoryEntry, FilmmakerListItem } from "./filmmakers";
import type { Genre, PublishedEpisode, PublishedFilm, PublishedSeries } from "@/types/domain";

export interface SpotlightFilmmaker {
  filmmaker: FilmmakerDirectoryEntry;
  films: PublishedFilm[];
}

export interface GenreFilmRow {
  genre: Genre;
  films: PublishedFilm[];
}

export interface HomeData {
  featured: PublishedFilm[];
  recent: PublishedFilm[];
  shortFilms: PublishedFilm[];
  quickFilms: PublishedFilm[];
  featuredSeries: PublishedSeries[];
  recentSeries: PublishedSeries[];
  newEpisodes: PublishedEpisode[];
  genres: Genre[];
  genreRows: GenreFilmRow[];
  featuredFilmmakers: FilmmakerListItem[];
  /** film_id -> public still object path (inside film-stills) when one exists */
  backdrops: Record<string, string>;
  spotlight: SpotlightFilmmaker | null;
}

const getHomeDataCached = cachedPublic(
  async (): Promise<HomeData> => {
    const supabase = createPublicClient();

  const [featured, genres, allRes, filmmakerRowsRes, ownerRowsRes, seriesOwnerRowsRes, featuredSeries, recentSeries, newEpisodes] = await Promise.all([
    listFeaturedFilms(12),
    listGenres(),
    supabase
      .from("published_films")
      .select("*")
      .order("published_at", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(80),
    supabase.from("filmmaker_directory").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("published_films").select("filmmaker_username"),
    supabase.from("published_series").select("filmmaker_username"),
    listFeaturedSeries(8),
    listRecentSeries(8),
    listNewEpisodes(10),
  ]);

  const allFilms = (allRes.data ?? []) as unknown as PublishedFilm[];
  const recent = allFilms.slice(0, 12);

  // Short Films row: only render when it adds real value. If every published
  // film is already a short, this row would simply duplicate "Recently Added",
  // so omit it until the catalogue also contains longer films.
  const allShort = allFilms.filter(
    (film) => typeof film.runtime_minutes === "number" && film.runtime_minutes < 20,
  );
  const allAreShort = allFilms.length > 0 && allShort.length === allFilms.length;
  const shortFilms = allAreShort || allShort.length < 2 ? [] : allShort.slice(0, 12);
  const underTen = allFilms.filter(
    (film) => typeof film.runtime_minutes === "number" && film.runtime_minutes < 10,
  ).slice(0, 12);
  const filmSet = (films: PublishedFilm[]) => films.map((film) => film.id).sort().join(",");
  const quickFilms = underTen.length >= 2 &&
    filmSet(underTen) !== filmSet(recent) &&
    filmSet(underTen) !== filmSet(shortFilms)
      ? underTen
      : [];

  // Genre rows only from real published films; omit genres that cover (almost)
  // the whole catalogue, require at least two titles, avoid duplicate sets and
  // cap the number of rows for a small catalogue.
  const seenGenreSets = new Set<string>();
  const recentSetKey = recent
    .map((film) => film.id)
    .sort()
    .join(",");
  const genreRows: GenreFilmRow[] = [];
  for (const genre of genres) {
    const films = allFilms
      .filter((film) => film.genre_slugs?.includes(genre.slug))
      .slice(0, 12);
    if (films.length < 2) continue;
    if (allFilms.length >= 4 && films.length >= Math.ceil(allFilms.length * 0.75)) continue;
    const setKey = films
      .map((film) => film.id)
      .sort()
      .join(",");
    if (setKey === recentSetKey || seenGenreSets.has(setKey)) continue;
    seenGenreSets.add(setKey);
    genreRows.push({ genre, films });
    if (genreRows.length >= 3) break;
  }

  // Real still artwork for the first hero slides (falls back to the poster).
  const heroCandidates = (featured.length > 0 ? featured : recent).slice(0, 4);
  const backdrops: Record<string, string> = {};
  if (heroCandidates.length > 0) {
    const { data: stillRows } = await supabase
      .from("film_media")
      .select("film_id, public_path, display_order")
      .in(
        "film_id",
        heroCandidates.map((film) => film.id),
      )
      .not("public_path", "is", null)
      .order("display_order", { ascending: true });
    for (const row of (stillRows ?? []) as Array<{ film_id: string; public_path: string | null }>) {
      if (row.public_path && !backdrops[row.film_id]) backdrops[row.film_id] = row.public_path;
    }
  }

  // Featured filmmakers are real active filmmaker profiles with published work,
  // ordered by published work count (no invented rankings/labels).
  const counts = new Map<string, number>();
  for (const row of (ownerRowsRes.data ?? []) as Array<{ filmmaker_username: string | null }>) {
    if (!row.filmmaker_username) continue;
    counts.set(row.filmmaker_username, (counts.get(row.filmmaker_username) ?? 0) + 1);
  }
  const seriesCounts = new Map<string, number>();
  for (const row of (seriesOwnerRowsRes.data ?? []) as Array<{ filmmaker_username: string | null }>) {
    if (!row.filmmaker_username) continue;
    seriesCounts.set(row.filmmaker_username, (seriesCounts.get(row.filmmaker_username) ?? 0) + 1);
  }
  const featuredFilmmakers: FilmmakerListItem[] = (
    ((filmmakerRowsRes.data ?? []) as unknown as FilmmakerDirectoryEntry[]).map((entry) => ({
      ...entry,
      publishedCount: counts.get(entry.username) ?? 0,
      publishedSeriesCount: seriesCounts.get(entry.username) ?? 0,
    }))
  )
    .filter((entry) => entry.publishedCount + entry.publishedSeriesCount > 0)
    .sort((a, b) => (b.publishedCount + b.publishedSeriesCount) - (a.publishedCount + a.publishedSeriesCount) || a.professional_name.localeCompare(b.professional_name))
    .slice(0, 4);

  let spotlight: SpotlightFilmmaker | null = null;
  const { data: settingData } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", "featured_filmmaker")
    .maybeSingle();
  const setting = (settingData ?? null) as { value?: unknown } | null;

  const userId =
    setting && setting.value && typeof setting.value === "object"
      ? (setting.value as Record<string, unknown>).user_id
      : null;

  if (typeof userId === "string") {
    const { data: filmmaker } = await supabase
      .from("filmmaker_directory")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (filmmaker) {
      const entry = filmmaker as unknown as FilmmakerDirectoryEntry;
      const { data: films } = await supabase
        .from("published_films")
        .select("*")
        .eq("filmmaker_username", entry.username)
        .order("published_at", { ascending: false })
        .limit(3);
      spotlight = { filmmaker: entry, films: (films ?? []) as unknown as PublishedFilm[] };
    }
  }

  return {
    featured,
    recent,
    shortFilms,
    quickFilms,
    featuredSeries,
    recentSeries,
    newEpisodes,
    genres,
    genreRows,
    featuredFilmmakers,
    backdrops,
    spotlight,
  };
  },
  ["public-home-data"],
  { revalidate: 60, tags: ["public-home", "public-films", "public-series", "public-filmmakers"] },
);

export async function getHomeData(): Promise<HomeData> {
  return getHomeDataCached();
}

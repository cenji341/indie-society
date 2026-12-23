import "server-only";
import { createClient } from "@/lib/supabase/server";
import { listFeaturedFilms, listGenres, listRecentFilms } from "./films";
import type { FilmmakerDirectoryEntry } from "./filmmakers";
import type { Genre, PublishedFilm } from "@/types/domain";

export interface SpotlightFilmmaker {
  filmmaker: FilmmakerDirectoryEntry;
  films: PublishedFilm[];
}

export interface HomeData {
  featured: PublishedFilm[];
  recent: PublishedFilm[];
  genres: Genre[];
  spotlight: SpotlightFilmmaker | null;
}

export async function getHomeData(): Promise<HomeData> {
  const supabase = await createClient();

  const [featured, recent, genres] = await Promise.all([
    listFeaturedFilms(6),
    listRecentFilms(8),
    listGenres(),
  ]);

  let spotlight: SpotlightFilmmaker | null = null;
  const { data: setting } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", "featured_filmmaker")
    .maybeSingle();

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

  return { featured, recent, genres, spotlight };
}

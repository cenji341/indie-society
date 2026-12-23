import "server-only";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/utils/storage";
import type { CuratedFilmMetadata, FilmCredit, FilmMediaRow, FilmRow, Genre } from "@/types/domain";

export interface AdminCuratedListItem {
  id: string;
  title: string;
  slug: string | null;
  moderation_status: FilmRow["moderation_status"];
  publication_status: FilmRow["publication_status"];
  is_featured: boolean;
  created_at: string;
  updated_at: string;
  poster_path: string | null;
  poster_public_path: string | null;
  poster_url: string | null;
  license_name: string | null;
  creator_name: string | null;
  verified_on: string | null;
}

export async function listAdminCuratedFilms(): Promise<AdminCuratedListItem[]> {
  const supabase = await createClient();
  const { data: films, error } = await supabase
    .from("films")
    .select(
      "id, title, slug, moderation_status, publication_status, is_featured, created_at, updated_at, poster_path, poster_public_path",
    )
    .eq("source_type", "curated_open_license")
    .order("created_at", { ascending: false });
  if (error || !films) throw new Error("Unable to load curated films.");

  const ids = (films as Array<{ id: string }>).map((row) => row.id);
  const metaByFilm = new Map<string, { license_name: string; creator_name: string; verified_on: string }>();
  if (ids.length > 0) {
    const { data: metas } = await supabase
      .from("curated_film_metadata")
      .select("film_id, license_name, creator_name, verified_on")
      .in("film_id", ids);
    for (const meta of (metas ?? []) as Array<{ film_id: string; license_name: string; creator_name: string; verified_on: string }>) {
      metaByFilm.set(meta.film_id, meta);
    }
  }

  const privatePaths = Array.from(
    new Set(
      (films as Array<{ poster_path: string | null; poster_public_path: string | null }>)
        .filter((row) => row.poster_path && !row.poster_public_path)
        .map((row) => row.poster_path as string),
    ),
  );
  const signedMap = new Map<string, string>();
  if (privatePaths.length > 0) {
    const { data: signed } = await supabase.storage.from("submission-media").createSignedUrls(privatePaths, 3600);
    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) signedMap.set(item.path, item.signedUrl);
    }
  }

  return (films as Array<Record<string, unknown>>).map((row) => {
    const id = String(row.id);
    const meta = metaByFilm.get(id);
    const posterPath = (row.poster_path as string | null) ?? null;
    const posterPublicPath = (row.poster_public_path as string | null) ?? null;
    const posterUrl = posterPublicPath
      ? publicStorageUrl("film-posters", posterPublicPath)
      : posterPath
        ? signedMap.get(posterPath) ?? null
        : null;
    return {
      id,
      title: String(row.title),
      slug: (row.slug as string | null) ?? null,
      moderation_status: row.moderation_status as FilmRow["moderation_status"],
      publication_status: row.publication_status as FilmRow["publication_status"],
      is_featured: Boolean(row.is_featured),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      poster_path: posterPath,
      poster_public_path: posterPublicPath,
      poster_url: posterUrl,
      license_name: meta?.license_name ?? null,
      creator_name: meta?.creator_name ?? null,
      verified_on: meta?.verified_on ?? null,
    };
  });
}

export interface AdminCuratedRecord {
  film: FilmRow;
  curated: CuratedFilmMetadata | null;
  credits: FilmCredit[];
  media: FilmMediaRow[];
  genres: Genre[];
  genreIds: string[];
  posterUrl: string | null;
  stillUrls: Record<string, string>;
}

export async function getAdminCuratedFilm(id: string): Promise<AdminCuratedRecord | null> {
  const supabase = await createClient();
  const { data: filmRow } = await supabase
    .from("films")
    .select("*")
    .eq("id", id)
    .eq("source_type", "curated_open_license")
    .maybeSingle();
  if (!filmRow) return null;
  const film = filmRow as unknown as FilmRow;

  const [metaRes, creditsRes, mediaRes, genresRes, filmGenresRes] = await Promise.all([
    supabase.from("curated_film_metadata").select("*").eq("film_id", id).maybeSingle(),
    supabase
      .from("credits")
      .select("id, film_id, profile_id, person_name, credit_type, display_order, created_at")
      .eq("film_id", id)
      .order("display_order", { ascending: true }),
    supabase
      .from("film_media")
      .select("id, film_id, storage_path, public_path, media_type, alt_text, display_order, created_at")
      .eq("film_id", id)
      .order("display_order", { ascending: true }),
    supabase.from("genres").select("id, name, slug, display_order").order("display_order", { ascending: true }),
    supabase.from("film_genres").select("genre_id").eq("film_id", id),
  ]);

  const media = (mediaRes.data ?? []) as unknown as FilmMediaRow[];
  const paths = [film.poster_path, ...media.map((item) => item.storage_path)].filter(
    (path): path is string => Boolean(path),
  );
  const signedMap = new Map<string, string>();
  if (paths.length > 0) {
    const { data: signed } = await supabase.storage.from("submission-media").createSignedUrls(paths, 3600);
    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) signedMap.set(item.path, item.signedUrl);
    }
  }

  const posterUrl = film.poster_public_path
    ? publicStorageUrl("film-posters", film.poster_public_path)
    : film.poster_path
      ? signedMap.get(film.poster_path) ?? null
      : null;
  const stillUrls: Record<string, string> = {};
  for (const item of media) {
    const url = item.public_path
      ? publicStorageUrl("film-stills", item.public_path)
      : signedMap.get(item.storage_path) ?? null;
    if (url) stillUrls[item.storage_path] = url;
  }

  return {
    film,
    curated: (metaRes.data ?? null) as unknown as CuratedFilmMetadata | null,
    credits: (creditsRes.data ?? []) as unknown as FilmCredit[],
    media,
    genres: (genresRes.data ?? []) as unknown as Genre[],
    genreIds: ((filmGenresRes.data ?? []) as Array<{ genre_id: string }>).map((row) => row.genre_id),
    posterUrl,
    stillUrls,
  };
}

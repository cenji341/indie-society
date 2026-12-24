import "server-only";
import { createClient } from "@/lib/supabase/server";
import { listOwnerSeries, type OwnerSeriesListItem } from "@/lib/queries/series";
import type {
  FilmCredit,
  FilmFeedbackRow,
  FilmMediaRow,
  FilmRevisionRow,
  FilmRow,
  FilmmakerProfile,
  Genre,
  NotificationRow,
  PublishedFilm,
} from "@/types/domain";

export interface OwnerFilmListItem {
  id: string;
  title: string;
  slug: string | null;
  poster_path: string | null;
  poster_public_path: string | null;
  release_year: number | null;
  runtime_minutes: number | null;
  moderation_status: FilmRow["moderation_status"];
  publication_status: FilmRow["publication_status"];
  is_featured: boolean;
  submitted_at: string | null;
  approved_at: string | null;
  published_at: string | null;
  updated_at: string;
  created_at: string;
  primary_genre_name: string | null;
  pending_revision: boolean;
}

export interface DashboardOverview {
  filmmakerProfile: FilmmakerProfile | null;
  films: OwnerFilmListItem[];
  series: OwnerSeriesListItem[];
  counts: {
    total: number;
    draft: number;
    pending: number;
    changes: number;
    approved: number;
    rejected: number;
    published: number;
    seriesTotal: number;
    seriesPublished: number;
    episodesTotal: number;
  };
  recentFeedback: FilmFeedbackRow[];
  unreadNotifications: number;
  watchlistCount: number;
  completion: { percent: number; items: Array<{ label: string; done: boolean; href: string }> };
}

interface RawOwnerFilm {
  id: string;
  title: string;
  slug: string | null;
  poster_path: string | null;
  poster_public_path: string | null;
  release_year: number | null;
  runtime_minutes: number | null;
  moderation_status: FilmRow["moderation_status"];
  publication_status: FilmRow["publication_status"];
  is_featured: boolean;
  submitted_at: string | null;
  approved_at: string | null;
  published_at: string | null;
  updated_at: string;
  created_at: string;
  primary_genre: { name: string } | { name: string }[] | null;
}

function genreName(value: RawOwnerFilm["primary_genre"]): string | null {
  if (!value) return null;
  if (Array.isArray(value)) return value[0]?.name ?? null;
  return value.name ?? null;
}

export async function getDashboardOverview(
  userId: string,
  profile: {
    display_name: string;
    username: string;
    bio: string | null;
    avatar_path: string | null;
    location: string | null;
    website_url: string | null;
    social_links: Record<string, string>;
  },
): Promise<DashboardOverview> {
  const supabase = await createClient();

  const [filmmakerRes, filmsRes, feedbackRes, notificationsRes, favoritesRes, revisionsRes, series, seriesFavoritesRes] =
    await Promise.all([
      supabase
        .from("filmmaker_profiles")
        .select("user_id, professional_name, biography, public_location, website_url, created_at, updated_at")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("films")
        .select(
          "id, title, slug, poster_path, poster_public_path, release_year, runtime_minutes, moderation_status, publication_status, is_featured, submitted_at, approved_at, published_at, updated_at, created_at, primary_genre:genres!films_primary_genre_id_fkey(name)",
        )
        .eq("owner_id", userId)
        .order("updated_at", { ascending: false }),
      supabase
        .from("my_film_feedback")
        .select("id, film_id, revision_id, decision, filmmaker_feedback, violation_category, created_at")
        .order("created_at", { ascending: false })
        .limit(40),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("read_at", null),
      supabase.from("user_favorites").select("film_id", { count: "exact", head: true }).eq("user_id", userId),
      supabase.from("film_revisions").select("film_id").eq("submitted_by", userId).eq("status", "pending"),
      listOwnerSeries(userId),
      supabase.from("user_series_favorites").select("series_id", { count: "exact", head: true }).eq("user_id", userId),
    ]);

  const filmmakerProfile = (filmmakerRes.data ?? null) as unknown as FilmmakerProfile | null;
  const pendingRevisionFilms = new Set(
    ((revisionsRes.data ?? []) as Array<{ film_id: string }>).map((row) => row.film_id),
  );
  const rawFilms = (filmsRes.data ?? []) as unknown as RawOwnerFilm[];
  const films: OwnerFilmListItem[] = rawFilms.map((film) => ({
    ...film,
    primary_genre_name: genreName(film.primary_genre),
    pending_revision: pendingRevisionFilms.has(film.id),
  }));

  const counts = {
    total: films.length,
    draft: films.filter((f) => f.moderation_status === "draft").length,
    pending: films.filter((f) => f.moderation_status === "pending_review").length,
    changes: films.filter((f) => f.moderation_status === "changes_requested").length,
    approved: films.filter((f) => f.moderation_status === "approved").length,
    rejected: films.filter((f) => f.moderation_status === "rejected").length,
    published: films.filter((f) => f.publication_status === "published").length,
    seriesTotal: series.length,
    seriesPublished: series.filter((s) => s.publication_status === "published").length,
    episodesTotal: series.reduce((total, item) => total + item.episode_count, 0),
  };

  const allFeedback = (feedbackRes.data ?? []) as unknown as FilmFeedbackRow[];

  const items = [
    { label: "Add a display name", done: Boolean(profile.display_name), href: "/dashboard/settings" },
    { label: "Write a short bio", done: Boolean(profile.bio && profile.bio.length >= 20), href: "/dashboard/settings" },
    { label: "Upload a profile photo", done: Boolean(profile.avatar_path), href: "/dashboard/settings" },
    { label: "Add a location or website", done: Boolean(profile.location || profile.website_url), href: "/dashboard/settings" },
    { label: "Activate your filmmaker profile", done: Boolean(filmmakerProfile), href: "/dashboard/filmmaker" },
    {
      label: "Publish your filmmaker biography",
      done: Boolean(filmmakerProfile && filmmakerProfile.biography.length >= 20),
      href: "/dashboard/filmmaker",
    },
  ];
  const doneCount = items.filter((item) => item.done).length;
  const completion = { percent: Math.round((doneCount / items.length) * 100), items };

  return {
    filmmakerProfile,
    films,
    series,
    counts,
    recentFeedback: allFeedback.slice(0, 5),
    unreadNotifications: notificationsRes.count ?? 0,
    watchlistCount: (favoritesRes.count ?? 0) + (seriesFavoritesRes.count ?? 0),
    completion,
  };
}

export interface OwnerFilmDetailData {
  film: FilmRow;
  credits: FilmCredit[];
  media: FilmMediaRow[];
  genreIds: string[];
  genres: Genre[];
  pendingRevision: FilmRevisionRow | null;
  feedback: FilmFeedbackRow[];
  previewUrls: Record<string, string>;
  publishedFilm: PublishedFilm | null;
}

async function signedMediaMap(
  supabase: Awaited<ReturnType<typeof createClient>>,
  paths: string[],
): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  const map: Record<string, string> = {};
  if (unique.length === 0) return map;
  const { data } = await supabase.storage.from("submission-media").createSignedUrls(unique, 3600);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) map[item.path] = item.signedUrl;
  }
  return map;
}

export async function getOwnerFilmDetail(filmId: string, userId: string): Promise<OwnerFilmDetailData | null> {
  const supabase = await createClient();
  const { data: filmRow } = await supabase.from("films").select("*").eq("id", filmId).maybeSingle();
  if (!filmRow) return null;
  const film = filmRow as unknown as FilmRow;
  if (film.owner_id !== userId) return null;

  const [creditsRes, mediaRes, genresRes, filmGenresRes, revisionRes, feedbackRes, publishedRes] =
    await Promise.all([
      supabase
        .from("credits")
        .select("id, film_id, profile_id, person_name, credit_type, display_order, created_at")
        .eq("film_id", filmId)
        .order("display_order", { ascending: true }),
      supabase
        .from("film_media")
        .select("id, film_id, storage_path, public_path, media_type, alt_text, display_order, created_at")
        .eq("film_id", filmId)
        .order("display_order", { ascending: true }),
      supabase.from("genres").select("id, name, slug, display_order").order("display_order", { ascending: true }),
      supabase.from("film_genres").select("genre_id").eq("film_id", filmId),
      supabase
        .from("film_revisions")
        .select("*")
        .eq("film_id", filmId)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("my_film_feedback")
        .select("id, film_id, revision_id, decision, filmmaker_feedback, violation_category, created_at")
        .eq("film_id", filmId)
        .order("created_at", { ascending: false }),
      film.publication_status === "published" && film.slug
        ? supabase.from("published_films").select("*").eq("id", filmId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const media = (mediaRes.data ?? []) as unknown as FilmMediaRow[];
  const pendingRevision = (revisionRes.data ?? null) as unknown as FilmRevisionRow | null;
  const paths: string[] = [];
  if (film.poster_path) paths.push(film.poster_path);
  for (const item of media) paths.push(item.storage_path);
  if (pendingRevision?.proposed_data) {
    const data = pendingRevision.proposed_data as Record<string, unknown>;
    if (typeof data.poster_path === "string") paths.push(data.poster_path);
    if (Array.isArray(data.media)) {
      for (const entry of data.media) {
        if (entry && typeof entry === "object" && typeof (entry as Record<string, unknown>).storage_path === "string") {
          paths.push((entry as Record<string, unknown>).storage_path as string);
        }
      }
    }
  }
  const previewUrls = await signedMediaMap(supabase, paths);

  return {
    film,
    credits: (creditsRes.data ?? []) as unknown as FilmCredit[],
    media,
    genreIds: ((filmGenresRes.data ?? []) as Array<{ genre_id: string }>).map((row) => row.genre_id),
    genres: (genresRes.data ?? []) as unknown as Genre[],
    pendingRevision,
    feedback: (feedbackRes.data ?? []) as unknown as FilmFeedbackRow[],
    previewUrls,
    publishedFilm: ((publishedRes as { data: unknown }).data ?? null) as PublishedFilm | null,
  };
}

export async function listNotifications(userId: string, limit = 50): Promise<NotificationRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, user_id, type, title, body, link_path, metadata, read_at, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as NotificationRow[];
}

export async function listWatchlist(): Promise<PublishedFilm[]> {
  const supabase = await createClient();
  const { data: favs } = await supabase
    .from("user_favorites")
    .select("film_id, created_at")
    .order("created_at", { ascending: false });
  const ids = ((favs ?? []) as Array<{ film_id: string }>).map((row) => row.film_id);
  if (ids.length === 0) return [];
  const { data: films } = await supabase.from("published_films").select("*").in("id", ids);
  const byId = new Map(((films ?? []) as unknown as PublishedFilm[]).map((film) => [film.id, film]));
  return ids.map((id) => byId.get(id)).filter((film): film is PublishedFilm => Boolean(film));
}

export async function listWatchlistSeries() {
  const supabase = await createClient();
  const { data: favs } = await supabase
    .from("user_series_favorites")
    .select("series_id, created_at")
    .order("created_at", { ascending: false });
  const ids = ((favs ?? []) as Array<{ series_id: string }>).map((row) => row.series_id);
  if (ids.length === 0) return [];
  const { data: series } = await supabase.from("published_series").select("*").in("id", ids);
  const byId = new Map(((series ?? []) as Array<{ id: string }>).map((item) => [item.id, item]));
  return ids.map((id) => byId.get(id)).filter(Boolean) as import("@/types/domain").PublishedSeries[];
}

export async function getFavoriteFilmIds(userId: string): Promise<Set<string>> {
  const supabase = await createClient();
  const { data } = await supabase.from("user_favorites").select("film_id").eq("user_id", userId);
  return new Set(((data ?? []) as Array<{ film_id: string }>).map((row) => row.film_id));
}

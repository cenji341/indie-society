import "server-only";
import { createClient } from "@/lib/supabase/server";
import type {
  AccountDeletionRequestRow,
  FeedbackSubmissionRow,
  PlaybackProgress,
  PublishedFilm,
} from "@/types/domain";

export interface ContinueWatchingItem {
  film: PublishedFilm;
  progress: PlaybackProgress;
  percent: number;
}

export async function getFilmProgress(userId: string, filmId: string): Promise<PlaybackProgress | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("user_film_progress")
    .select("user_id, film_id, position_seconds, duration_seconds, completed, created_at, updated_at")
    .eq("user_id", userId)
    .eq("film_id", filmId)
    .maybeSingle();
  return (data as unknown as PlaybackProgress | null) ?? null;
}

/**
 * In-progress published films for a signed-in viewer, most recently watched
 * first. Completed films and unpublished/removed films are excluded.
 */
export async function listContinueWatching(userId: string, limit = 12): Promise<ContinueWatchingItem[]> {
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("user_film_progress")
    .select("user_id, film_id, position_seconds, duration_seconds, completed, created_at, updated_at")
    .eq("user_id", userId)
    .eq("completed", false)
    .gte("position_seconds", 5)
    .order("updated_at", { ascending: false })
    .limit(limit);
  const progressRows = (rows ?? []) as unknown as PlaybackProgress[];
  if (progressRows.length === 0) return [];

  const ids = progressRows.map((row) => row.film_id);
  const { data: filmRows } = await supabase.from("published_films").select("*").in("id", ids);
  const byId = new Map(((filmRows ?? []) as unknown as PublishedFilm[]).map((film) => [film.id, film]));

  const items: ContinueWatchingItem[] = [];
  for (const progress of progressRows) {
    const film = byId.get(progress.film_id);
    if (!film) continue;
    // The published view already excludes drafted/unpublished films, so a
    // missing film here means it was unpublished or removed.
    const percent =
      progress.duration_seconds > 0
        ? Math.min(100, Math.round((progress.position_seconds / progress.duration_seconds) * 100))
        : 0;
    items.push({ film, progress, percent });
  }
  return items;
}

/** Progress map keyed by film id for rendering resume bars. */
export async function getProgressMap(userId: string): Promise<Map<string, PlaybackProgress>> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("user_film_progress")
    .select("user_id, film_id, position_seconds, duration_seconds, completed, created_at, updated_at")
    .eq("user_id", userId)
    .eq("completed", false)
    .gte("position_seconds", 5)
    .limit(200);
  return new Map(
    ((data ?? []) as unknown as PlaybackProgress[]).map((row) => [row.film_id, row]),
  );
}

export interface StaffFeedbackItem extends FeedbackSubmissionRow {
  film_slug: string | null;
  film_title: string | null;
  handler_name: string | null;
}

export async function listFeedbackForStaff(limit = 200): Promise<StaffFeedbackItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("feedback_submissions")
    .select(
      "id, user_id, category, subject, message, reply_email, page_path, film_id, status, resolution_notes, handled_by, created_at, updated_at, film:films(id, slug, title), handler:profiles!feedback_submissions_handled_by_fkey(display_name)",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  type Raw = FeedbackSubmissionRow & {
    film?: { slug: string | null; title: string } | Array<{ slug: string | null; title: string }> | null;
    handler?: { display_name: string } | Array<{ display_name: string }> | null;
  };
  const first = <T,>(value: T | T[] | null | undefined): T | null =>
    !value ? null : Array.isArray(value) ? (value[0] ?? null) : value;
  return ((data ?? []) as unknown as Raw[]).map((row) => {
    const film = first(row.film);
    const handler = first(row.handler);
    return {
      id: row.id,
      user_id: row.user_id,
      category: row.category,
      subject: row.subject,
      message: row.message,
      reply_email: row.reply_email,
      page_path: row.page_path,
      film_id: row.film_id,
      status: row.status,
      resolution_notes: row.resolution_notes,
      handled_by: row.handled_by,
      created_at: row.created_at,
      updated_at: row.updated_at,
      film_slug: film?.slug ?? null,
      film_title: film?.title ?? null,
      handler_name: handler?.display_name ?? null,
    };
  });
}

export interface StaffDeletionRequest extends AccountDeletionRequestRow {
  username: string;
  display_name: string;
  email: string | null;
}

export async function listDeletionRequestsForAdmin(): Promise<StaffDeletionRequest[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("account_deletion_requests")
    .select(
      "id, user_id, reason, status, resolution_notes, resolved_by, resolved_at, created_at, updated_at, profile:profiles!account_deletion_requests_user_id_fkey(username, display_name)",
    )
    .order("created_at", { ascending: false })
    .limit(100);
  type Raw = AccountDeletionRequestRow & {
    profile?: { username: string; display_name: string } | Array<{ username: string; display_name: string }> | null;
  };
  return ((data ?? []) as unknown as Raw[]).map((row) => {
    const profile = Array.isArray(row.profile) ? row.profile[0] : row.profile;
    return {
      id: row.id,
      user_id: row.user_id,
      reason: row.reason,
      status: row.status,
      resolution_notes: row.resolution_notes,
      resolved_by: row.resolved_by,
      resolved_at: row.resolved_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
      username: profile?.username ?? "unknown",
      display_name: profile?.display_name ?? "Unknown member",
      // Email is intentionally not fetched into the admin UI; staff process
      // deletion in Supabase Auth/database tooling after verifying identity.
      email: null,
    };
  });
}

export async function getUserDeletionRequest(userId: string): Promise<AccountDeletionRequestRow | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("account_deletion_requests")
    .select("id, user_id, reason, status, resolution_notes, resolved_by, resolved_at, created_at, updated_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as unknown as AccountDeletionRequestRow | null) ?? null;
}

export interface AnalyticsSummary {
  totals: { last7Days: number; last30Days: number };
  byType: Array<{ type: string; count30: number; count7: number }>;
  topFilms: Array<{ filmId: string; title: string; slug: string; views30: number; plays30: number; completions30: number }>;
}

export async function getAnalyticsSummary(): Promise<AnalyticsSummary> {
  const supabase = await createClient();
  const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const since7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data } = await supabase
    .from("platform_events")
    .select("event_type, film_id, created_at")
    .gte("created_at", since30)
    .order("created_at", { ascending: false })
    .limit(20000);
  const rows = (data ?? []) as Array<{ event_type: string; film_id: string | null; created_at: string }>;

  const typeCounts = new Map<string, { count30: number; count7: number }>();
  const filmCounts = new Map<string, { views: number; plays: number; completions: number }>();
  let last7 = 0;
  for (const row of rows) {
    const bucket = typeCounts.get(row.event_type) ?? { count30: 0, count7: 0 };
    bucket.count30 += 1;
    const in7 = row.created_at >= since7;
    if (in7) {
      bucket.count7 += 1;
      last7 += 1;
    }
    typeCounts.set(row.event_type, bucket);
    if (row.film_id) {
      const filmBucket = filmCounts.get(row.film_id) ?? { views: 0, plays: 0, completions: 0 };
      if (row.event_type === "film_view") filmBucket.views += 1;
      if (row.event_type === "playback_start") filmBucket.plays += 1;
      if (row.event_type === "playback_complete") filmBucket.completions += 1;
      filmCounts.set(row.film_id, filmBucket);
    }
  }

  const filmIds = [...filmCounts.keys()];
  const filmsById = new Map<string, { title: string; slug: string }>();
  if (filmIds.length > 0) {
    const { data: films } = await supabase.from("films").select("id, title, slug").in("id", filmIds);
    for (const film of (films ?? []) as Array<{ id: string; title: string; slug: string | null }>) {
      filmsById.set(film.id, { title: film.title, slug: film.slug ?? "" });
    }
  }

  const topFilms = [...filmCounts.entries()]
    .map(([filmId, counts]) => {
      const film = filmsById.get(filmId);
      return {
        filmId,
        title: film?.title ?? "Unknown film",
        slug: film?.slug ?? "",
        views30: counts.views,
        plays30: counts.plays,
        completions30: counts.completions,
      };
    })
    .sort((a, b) => b.views30 + b.plays30 - (a.views30 + a.plays30))
    .slice(0, 12);

  return {
    totals: { last7Days: last7, last30Days: rows.length },
    byType: [...typeCounts.entries()]
      .map(([type, counts]) => ({ type, ...counts }))
      .sort((a, b) => b.count30 - a.count30),
    topFilms,
  };
}

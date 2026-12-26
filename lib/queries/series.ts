import "server-only";
import { cache } from "react";
import { cachedPublic } from "@/lib/cache/public-content";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { YOUTUBE_AGREEMENT_VERSION } from "@/lib/policy/youtube-distribution";
import { publicStorageUrl } from "@/lib/utils/storage";
import type {
  DistributionAuthorizationRow,
  DistributionRemovalRequestRow,
  FilmCredit,
  Genre,
  PublishedEpisode,
  PublishedFilm,
  PublishedSeries,
  SeriesEpisodeRow,
  SeriesRow,
  SeriesSeasonRow,
  WebsiteOnlyExceptionRow,
  WebsiteOnlyExceptionWithActors,
  YoutubeUploadRow,
} from "@/types/domain";

export interface SeriesListParams {
  q?: string;
  genre?: string;
  page?: number;
  perPage?: number;
  sort?: "recent" | "title_asc" | "year_desc";
}

export interface SeriesListResult {
  series: PublishedSeries[];
  total: number;
  page: number;
  pageCount: number;
}

async function fetchPublishedSeries(params: SeriesListParams): Promise<SeriesListResult> {
    const supabase = createPublicClient();
    const page = Math.max(1, params.page ?? 1);
    const perPage = Math.min(48, Math.max(1, params.perPage ?? 24));
    const from = (page - 1) * perPage;
    const to = from + perPage - 1;
    let query = supabase.from("published_series").select("*", { count: "exact" });
    if (params.q?.trim()) query = query.ilike("search_text", `%${params.q.trim()}%`);
    if (params.genre) query = query.contains("genre_slugs", [params.genre]);
    if (params.sort === "title_asc") query = query.order("title", { ascending: true });
    else if (params.sort === "year_desc") query = query.order("release_year", { ascending: false, nullsFirst: false });
    else query = query.order("published_at", { ascending: false }).order("created_at", { ascending: false });
    const { data, count, error } = await query.order("id", { ascending: true }).range(from, to);
    if (error) throw new Error("Unable to load the series catalogue right now.");
    const total = count ?? 0;
    return {
      series: (data ?? []) as unknown as PublishedSeries[],
      total,
      page,
      pageCount: Math.max(1, Math.ceil(total / perPage)),
    };
}

const listPublishedSeriesCached = cachedPublic(
  fetchPublishedSeries,
  ["public-series-list"],
  { revalidate: 60, tags: ["public-series"] },
);

export async function listPublishedSeries(params: SeriesListParams = {}): Promise<SeriesListResult> {
  if (params.q?.trim()) return fetchPublishedSeries(params);
  return listPublishedSeriesCached(params);
}

const listFeaturedSeriesCached = cachedPublic(
  async (limit: number): Promise<PublishedSeries[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_series")
      .select("*")
      .eq("is_featured", true)
      .order("featured_order", { ascending: true, nullsFirst: false })
      .order("published_at", { ascending: false })
      .limit(limit);
    return (data ?? []) as unknown as PublishedSeries[];
  },
  ["public-featured-series"],
  { revalidate: 60, tags: ["public-series"] },
);

export async function listFeaturedSeries(limit = 8): Promise<PublishedSeries[]> {
  return listFeaturedSeriesCached(limit);
}

const listRecentSeriesCached = cachedPublic(
  async (limit: number): Promise<PublishedSeries[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_series")
      .select("*")
      .order("published_at", { ascending: false })
      .limit(limit);
    return (data ?? []) as unknown as PublishedSeries[];
  },
  ["public-recent-series"],
  { revalidate: 60, tags: ["public-series"] },
);

export async function listRecentSeries(limit = 8): Promise<PublishedSeries[]> {
  return listRecentSeriesCached(limit);
}

const listNewEpisodesCached = cachedPublic(
  async (limit: number): Promise<PublishedEpisode[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_episodes")
      .select("*")
      .order("published_at", { ascending: false })
      .limit(limit);
    return (data ?? []) as unknown as PublishedEpisode[];
  },
  ["public-new-episodes"],
  { revalidate: 60, tags: ["public-series"] },
);

export async function listNewEpisodes(limit = 10): Promise<PublishedEpisode[]> {
  return listNewEpisodesCached(limit);
}

type PublishedSeriesDetail = {
  series: PublishedSeries;
  seasons: Array<SeriesSeasonRow & { episodes: PublishedEpisode[] }>;
  credits: FilmCredit[];
  youtubeUploadIds: string[];
};

const getPublishedSeriesBySlugCached = cachedPublic(
  async (slug: string): Promise<PublishedSeriesDetail | null> => {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
    const supabase = createPublicClient();
    const { data: seriesRow } = await supabase.from("published_series").select("*").eq("slug", slug).maybeSingle();
    if (!seriesRow) return null;
    const series = seriesRow as unknown as PublishedSeries;
    const [seasonsRes, episodesRes, creditsRes] = await Promise.all([
      supabase.from("series_seasons").select("*").eq("series_id", series.id).order("season_number", { ascending: true }),
      supabase.from("published_episodes").select("*").eq("series_id", series.id).order("season_number", { ascending: true }).order("episode_number", { ascending: true }),
      supabase.from("series_credits").select("id, series_id, profile_id, person_name, credit_type, display_order, created_at").eq("series_id", series.id).order("display_order", { ascending: true }),
    ]);
    const episodes = (episodesRes.data ?? []) as unknown as PublishedEpisode[];
    if (episodes.length === 0) return null;
    const seasons = ((seasonsRes.data ?? []) as unknown as SeriesSeasonRow[])
      .map((season) => ({
        ...season,
        episodes: episodes.filter((episode) => episode.season_id === season.id),
      }))
      .filter((season) => season.episodes.length > 0);
    for (const episode of episodes) {
      if (!seasons.some((season) => season.id === episode.season_id)) {
        seasons.push({
          id: episode.season_id,
          series_id: series.id,
          season_number: episode.season_number,
          title: episode.season_title,
          description: episode.season_description,
          artwork_path: null,
          created_at: episode.created_at,
          updated_at: episode.created_at,
          episodes: [episode],
        });
      }
    }
    seasons.sort((a, b) => a.season_number - b.season_number);
    const credits = ((creditsRes.data ?? []) as unknown as Array<FilmCredit & { series_id: string }>).map((credit) => ({
      ...credit,
      film_id: series.id,
    }));
    return { series, seasons, credits, youtubeUploadIds: episodes.map((episode) => episode.id) };
  },
  ["public-series-by-slug"],
  { revalidate: 60, tags: ["public-series"] },
);

export const getPublishedSeriesBySlug = cache(
  async (slug: string): Promise<PublishedSeriesDetail | null> => getPublishedSeriesBySlugCached(slug),
);

const getPublishedEpisodeCached = cachedPublic(
  async (
    seriesSlug: string,
    seasonNumber: number,
    episodeNumber: number,
  ): Promise<{
    series: PublishedSeries;
    episode: PublishedEpisode;
    season: SeriesSeasonRow | null;
    credits: FilmCredit[];
    seasons: Array<SeriesSeasonRow & { episodes: PublishedEpisode[] }>;
    prev: PublishedEpisode | null;
    next: PublishedEpisode | null;
    youtubeVideoId: string | null;
  } | null> => {
    const detail = await getPublishedSeriesBySlugCached(seriesSlug);
    if (!detail) return null;
    const allEpisodes = detail.seasons.flatMap((season) => season.episodes);
    const episode = allEpisodes.find(
      (item) => item.season_number === seasonNumber && item.episode_number === episodeNumber,
    );
    if (!episode) return null;
    const supabase = createPublicClient();
    const [creditsRes, uploadRes] = await Promise.all([
      supabase
        .from("episode_credits")
        .select("id, episode_id, profile_id, person_name, credit_type, display_order, created_at")
        .eq("episode_id", episode.id)
        .order("display_order", { ascending: true }),
      supabase
        .from("published_youtube_uploads")
        .select("video_id")
        .eq("work_type", "episode")
        .eq("episode_id", episode.id)
        .maybeSingle(),
    ]);
    const credits = ((creditsRes.data ?? []) as unknown as Array<FilmCredit & { episode_id: string }>).map((credit) => ({
      ...credit,
      film_id: episode.id,
    }));
    const index = allEpisodes.findIndex((item) => item.id === episode.id);
    const season = detail.seasons.find((item) => item.id === episode.season_id) ?? null;
    return {
      series: detail.series,
      episode,
      season,
      credits,
      seasons: detail.seasons,
      prev: index > 0 ? allEpisodes[index - 1] : null,
      next: index >= 0 && index < allEpisodes.length - 1 ? allEpisodes[index + 1] : null,
      youtubeVideoId: ((uploadRes.data as { video_id?: string } | null)?.video_id) ?? null,
    };
  },
  ["public-episode-by-number"],
  { revalidate: 60, tags: ["public-series"] },
);

export const getPublishedEpisode = cache(
  async (
    seriesSlug: string,
    seasonNumber: number,
    episodeNumber: number,
  ): ReturnType<typeof getPublishedEpisodeCached> => {
    return getPublishedEpisodeCached(seriesSlug, seasonNumber, episodeNumber);
  },
);

const getPublishedYoutubeVideoForFilmCached = cachedPublic(
  async (filmId: string): Promise<string | null> => {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_youtube_uploads")
      .select("video_id")
      .eq("work_type", "film")
      .eq("film_id", filmId)
      .maybeSingle();
    return ((data as { video_id?: string } | null)?.video_id) ?? null;
  },
  ["public-film-youtube-video"],
  { revalidate: 120, tags: ["public-films"] },
);

export async function getPublishedYoutubeVideoForFilm(filmId: string): Promise<string | null> {
  return getPublishedYoutubeVideoForFilmCached(filmId);
}

export async function getSeriesFavoriteIds(userId: string): Promise<Set<string>> {
  const supabase = await createClient();
  const { data } = await supabase.from("user_series_favorites").select("series_id").eq("user_id", userId);
  return new Set(((data ?? []) as Array<{ series_id: string }>).map((row) => row.series_id));
}

export async function getEpisodeProgress(userId: string, episodeId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("user_episode_progress")
    .select("position_seconds, duration_seconds, completed, updated_at")
    .eq("user_id", userId)
    .eq("episode_id", episodeId)
    .maybeSingle();
  return (data as { position_seconds: number; duration_seconds: number; completed: boolean; updated_at: string } | null) ?? null;
}

export interface ContinueWatchingEpisodeItem {
  episode: PublishedEpisode;
  positionSeconds: number;
  durationSeconds: number;
  percent: number;
  updatedAt: string;
}

export async function listContinueWatchingEpisodes(userId: string, limit = 8): Promise<ContinueWatchingEpisodeItem[]> {
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("user_episode_progress")
    .select("episode_id, position_seconds, duration_seconds, completed, updated_at")
    .eq("user_id", userId)
    .eq("completed", false)
    .gte("position_seconds", 5)
    .order("updated_at", { ascending: false })
    .limit(limit);
  const progressRows = (rows ?? []) as unknown as Array<{
    episode_id: string;
    position_seconds: number;
    duration_seconds: number;
    updated_at: string;
  }>;
  if (progressRows.length === 0) return [];
  const { data: episodes } = await supabase
    .from("published_episodes")
    .select("*")
    .in("id", progressRows.map((row) => row.episode_id));
  const byId = new Map(((episodes ?? []) as unknown as PublishedEpisode[]).map((episode) => [episode.id, episode]));
  const items: ContinueWatchingEpisodeItem[] = [];
  for (const row of progressRows) {
    const episode = byId.get(row.episode_id);
    if (!episode) continue;
    items.push({
      episode,
      positionSeconds: row.position_seconds,
      durationSeconds: row.duration_seconds,
      percent:
        row.duration_seconds > 0
          ? Math.min(100, Math.round((row.position_seconds / row.duration_seconds) * 100))
          : 0,
      updatedAt: row.updated_at,
    });
  }
  return items;
}

const listSeriesGenresCached = cachedPublic(
  async (): Promise<Genre[]> => {
    const supabase = createPublicClient();
    const { data } = await supabase.from("genres").select("id, name, slug, display_order").order("display_order", { ascending: true });
    return (data ?? []) as unknown as Genre[];
  },
  ["public-series-genres"],
  { revalidate: 3600, tags: ["public-series", "public-films"] },
);

export async function listSeriesGenres(): Promise<Genre[]> {
  return listSeriesGenresCached();
}

export interface OwnerSeriesListItem extends SeriesRow {
  season_count: number;
  episode_count: number;
  published_episode_count: number;
  draft_episode_count: number;
  primary_genre_name: string | null;
}

export async function listOwnerSeries(userId: string): Promise<OwnerSeriesListItem[]> {
  const supabase = await createClient();
  const [seriesRes, seasonsRes, episodesRes, genresRes] = await Promise.all([
    supabase.from("series").select("*").eq("owner_id", userId).order("updated_at", { ascending: false }),
    supabase.from("series_seasons").select("id, series_id").order("id"),
    supabase.from("series_episodes").select("id, series_id, season_id, moderation_status, publication_status"),
    supabase.from("genres").select("id, name"),
  ]);
  const seriesRows = (seriesRes.data ?? []) as unknown as SeriesRow[];
  if (seriesRows.length === 0) return [];
  const ids = new Set(seriesRows.map((series) => series.id));
  const seasons = ((seasonsRes.data ?? []) as Array<{ id: string; series_id: string }>).filter((row) => ids.has(row.series_id));
  const episodes = ((episodesRes.data ?? []) as Array<{
    id: string;
    series_id: string;
    season_id: string;
    moderation_status: string;
    publication_status: string;
  }>).filter((row) => ids.has(row.series_id));
  const genreMap = new Map(((genresRes.data ?? []) as Array<{ id: string; name: string }>).map((g) => [g.id, g.name]));
  return seriesRows.map((series) => {
    const seriesEpisodes = episodes.filter((episode) => episode.series_id === series.id);
    return {
      ...series,
      season_count: seasons.filter((season) => season.series_id === series.id).length,
      episode_count: seriesEpisodes.length,
      published_episode_count: seriesEpisodes.filter((e) => e.publication_status === "published").length,
      draft_episode_count: seriesEpisodes.filter((e) => e.moderation_status === "draft").length,
      primary_genre_name: series.primary_genre_id ? (genreMap.get(series.primary_genre_id) ?? null) : null,
    };
  });
}

export interface OwnerSeriesDetailData {
  series: SeriesRow;
  seasons: SeriesSeasonRow[];
  episodes: Array<SeriesEpisodeRow & { credits: FilmCredit[] }>;
  credits: FilmCredit[];
  genreIds: string[];
  genres: Genre[];
  previewUrls: Record<string, string>;
  authorizations: DistributionAuthorizationRow[];
  removalRequests: DistributionRemovalRequestRow[];
  reviews: Array<{
    id: string;
    episode_id: string | null;
    decision: string;
    filmmaker_feedback: string | null;
    violation_category: string | null;
    created_at: string;
  }>;
}

export async function getOwnerSeriesDetail(seriesId: string, userId: string): Promise<OwnerSeriesDetailData | null> {
  const supabase = await createClient();
  const { data: seriesRow } = await supabase.from("series").select("*").eq("id", seriesId).maybeSingle();
  if (!seriesRow) return null;
  const series = seriesRow as unknown as SeriesRow;
  if (series.owner_id !== userId) return null;
  const [seasonsRes, episodesRes, creditsRes, genresRes, genreRowsRes, authRes, removalRes, reviewsRes] =
    await Promise.all([
      supabase.from("series_seasons").select("*").eq("series_id", seriesId).order("season_number", { ascending: true }),
      supabase.from("series_episodes").select("*").eq("series_id", seriesId).order("season_id").order("episode_number"),
      supabase.from("series_credits").select("*").eq("series_id", seriesId).order("display_order"),
      supabase.from("series_genres").select("genre_id").eq("series_id", seriesId),
      supabase.from("genres").select("id, name, slug, display_order").order("display_order"),
      supabase.from("distribution_authorizations").select("*").eq("user_id", userId).eq("work_type", "episode").order("accepted_at", { ascending: false }),
      supabase.from("distribution_removal_requests").select("*").eq("requester_id", userId).order("created_at", { ascending: false }),
      supabase.from("my_series_feedback").select("id, episode_id, decision, filmmaker_feedback, violation_category, created_at").eq("series_id", seriesId).order("created_at", { ascending: false }),
    ]);
  const episodes = (episodesRes.data ?? []) as unknown as SeriesEpisodeRow[];
  const episodeIds = episodes.map((episode) => episode.id);
  const creditsRows = (creditsRes.data ?? []) as unknown as Array<FilmCredit & { series_id: string }>;
  const episodeCreditsRes = episodeIds.length
    ? await supabase.from("episode_credits").select("id, episode_id, profile_id, person_name, credit_type, display_order, created_at").in("episode_id", episodeIds).order("display_order")
    : { data: [] };
  const episodeCredits = (episodeCreditsRes.data ?? []) as unknown as Array<FilmCredit & { episode_id: string }>;
  const seasons = (seasonsRes.data ?? []) as unknown as SeriesSeasonRow[];
  const paths = new Set<string>();
  if (series.poster_path) paths.add(series.poster_path);
  if (series.backdrop_path) paths.add(series.backdrop_path);
  for (const season of seasons) if (season.artwork_path) paths.add(season.artwork_path);
  for (const episode of episodes) if (episode.thumbnail_path) paths.add(episode.thumbnail_path);
  const previewUrls: Record<string, string> = {};
  if (paths.size > 0) {
    const { data: signed } = await supabase.storage.from("submission-media").createSignedUrls([...paths], 3600);
    for (const item of signed ?? []) if (item.path && item.signedUrl) previewUrls[item.path] = item.signedUrl;
  }
  const authorizations = ((authRes.data ?? []) as unknown as DistributionAuthorizationRow[]).filter(
    (auth) => auth.episode_id && episodeIds.includes(auth.episode_id),
  );
  return {
    series,
    seasons,
    episodes: episodes.map((episode) => ({
      ...episode,
      credits: episodeCredits
        .filter((credit) => credit.episode_id === episode.id)
        .map((credit) => ({ ...credit, film_id: episode.id })),
    })),
    credits: creditsRows.map((credit) => ({ ...credit, film_id: seriesId })),
    genreIds: ((genresRes.data ?? []) as Array<{ genre_id: string }>).map((row) => row.genre_id),
    genres: (genreRowsRes.data ?? []) as unknown as Genre[],
    previewUrls,
    authorizations,
    removalRequests: ((removalRes.data ?? []) as unknown as DistributionRemovalRequestRow[]).filter(
      (request) => request.series_id === seriesId || (request.episode_id && episodeIds.includes(request.episode_id)),
    ),
    reviews: (reviewsRes.data ?? []) as unknown as OwnerSeriesDetailData["reviews"],
  };
}

export interface StaffAuthorizationListItem extends DistributionAuthorizationRow {
  creator_username: string | null;
  creator_display_name: string | null;
  upload_count: number;
}

export async function listAuthorizationsForStaff(): Promise<StaffAuthorizationListItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("distribution_authorizations")
    .select("*")
    .order("accepted_at", { ascending: false })
    .limit(300);
  const rows = (data ?? []) as unknown as DistributionAuthorizationRow[];
  if (rows.length === 0) return [];
  const userIds = [...new Set(rows.map((row) => row.user_id))];
  const [profilesRes, uploadsRes] = await Promise.all([
    supabase.from("profiles").select("id, username, display_name").in("id", userIds),
    supabase.from("youtube_uploads").select("authorization_id").not("authorization_id", "is", null),
  ]);
  const profileMap = new Map(
    ((profilesRes.data ?? []) as Array<{ id: string; username: string; display_name: string }>).map((p) => [p.id, p]),
  );
  const uploadCounts = new Map<string, number>();
  for (const row of (uploadsRes.data ?? []) as Array<{ authorization_id: string }>) {
    uploadCounts.set(row.authorization_id, (uploadCounts.get(row.authorization_id) ?? 0) + 1);
  }
  return rows.map((row) => ({
    ...row,
    creator_username: profileMap.get(row.user_id)?.username ?? null,
    creator_display_name: profileMap.get(row.user_id)?.display_name ?? null,
    upload_count: uploadCounts.get(row.id) ?? 0,
  }));
}

export interface AuthorizationEvidenceData {
  authorization: DistributionAuthorizationRow;
  creator: { id: string; username: string; display_name: string } | null;
  events: Array<{ id: string; event_type: string; actor_id: string | null; actor_role: string | null; notes: string | null; metadata: Record<string, unknown>; created_at: string }>;
  uploads: YoutubeUploadRow[];
  publicationEvents: Array<{ id: string; upload_id: string | null; event_type: string; metadata: Record<string, unknown>; created_at: string }>;
  removalRequests: DistributionRemovalRequestRow[];
}

export async function getAuthorizationEvidence(id: string): Promise<AuthorizationEvidenceData | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("distribution_authorizations").select("*").eq("id", id).maybeSingle();
  if (!data) return null;
  const authorization = data as unknown as DistributionAuthorizationRow;
  const [eventsRes, profileRes, removalRes] = await Promise.all([
    supabase.from("distribution_authorization_events").select("id, event_type, actor_id, actor_role, notes, metadata, created_at").eq("authorization_id", id).order("created_at", { ascending: true }),
    supabase.from("profiles").select("id, username, display_name").eq("id", authorization.user_id).maybeSingle(),
    supabase.from("distribution_removal_requests").select("*").order("created_at", { ascending: false }).limit(100),
  ]);
  const workMatches = (row: { work_type: string; film_id: string | null; episode_id: string | null }) =>
    row.work_type === authorization.work_type &&
    ((authorization.work_type === "film" && row.film_id === authorization.film_id) ||
      (authorization.work_type === "episode" && row.episode_id === authorization.episode_id));
  const uploadsRes = await supabase.from("youtube_uploads").select("*").order("created_at", { ascending: false }).limit(100);
  const uploads = ((uploadsRes.data ?? []) as unknown as YoutubeUploadRow[]).filter(workMatches);
  const uploadIds = uploads.map((upload) => upload.id);
  const publicationRes = uploadIds.length
    ? await supabase.from("youtube_publication_events").select("id, upload_id, event_type, metadata, created_at").in("upload_id", uploadIds).order("created_at", { ascending: true })
    : { data: [] };
  return {
    authorization,
    creator: (profileRes.data ?? null) as { id: string; username: string; display_name: string } | null,
    events: (eventsRes.data ?? []) as unknown as AuthorizationEvidenceData["events"],
    uploads,
    publicationEvents: (publicationRes.data ?? []) as unknown as AuthorizationEvidenceData["publicationEvents"],
    removalRequests: ((removalRes.data ?? []) as unknown as DistributionRemovalRequestRow[]).filter(workMatches),
  };
}

export async function listRemovalRequestsForStaff(): Promise<
  Array<DistributionRemovalRequestRow & { requester_name: string | null; requester_username: string | null }>
> {
  const supabase = await createClient();
  const { data } = await supabase.from("distribution_removal_requests").select("*").order("created_at", { ascending: false }).limit(200);
  const rows = (data ?? []) as unknown as DistributionRemovalRequestRow[];
  if (rows.length === 0) return [];
  const requesterIds = [...new Set(rows.map((row) => row.requester_id))];
  const { data: profiles } = await supabase.from("profiles").select("id, username, display_name").in("id", requesterIds);
  const map = new Map(((profiles ?? []) as Array<{ id: string; username: string; display_name: string }>).map((p) => [p.id, p]));
  return rows.map((row) => ({
    ...row,
    requester_name: map.get(row.requester_id)?.display_name ?? null,
    requester_username: map.get(row.requester_id)?.username ?? null,
  }));
}

export interface StaffYoutubeUploadItem extends YoutubeUploadRow {
  creator_username: string | null;
  creator_display_name: string | null;
  removal_open: boolean;
  /** Approved public artwork URL staff can reference in YouTube Studio (never a private upload path). */
  approved_thumbnail_url: string | null;
  /** True when the upload's film or parent series has an active website-only exception. */
  website_only: boolean;
}

export async function listYoutubeUploadsForStaff(): Promise<StaffYoutubeUploadItem[]> {
  const supabase = await createClient();
  const [uploadsRes, requestsRes, exceptionsRes] = await Promise.all([
    supabase.from("youtube_uploads").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("distribution_removal_requests").select("work_type, film_id, episode_id, status, scope").in("status", ["open", "under_review"]),
    supabase.from("website_only_exceptions").select("work_type, film_id, series_id").is("removed_at", null),
  ]);
  const uploads = (uploadsRes.data ?? []) as unknown as YoutubeUploadRow[];
  if (uploads.length === 0) return [];
  const activeExceptions = (exceptionsRes.data ?? []) as Array<{
    work_type: string;
    film_id: string | null;
    series_id: string | null;
  }>;
  const websiteOnlyFilmIds = new Set(
    activeExceptions
      .filter((row) => row.work_type === "film" && row.film_id)
      .map((row) => row.film_id as string),
  );
  const websiteOnlySeriesIds = new Set(
    activeExceptions
      .filter((row) => row.work_type === "series" && row.series_id)
      .map((row) => row.series_id as string),
  );
  const ownerIds = [...new Set(uploads.map((upload) => upload.owner_id).filter((id): id is string => Boolean(id)))];
  const { data: profiles } = ownerIds.length
    ? await supabase.from("profiles").select("id, username, display_name").in("id", ownerIds)
    : { data: [] };
  const map = new Map(((profiles ?? []) as Array<{ id: string; username: string; display_name: string }>).map((p) => [p.id, p]));
  const openRequests = (requestsRes.data ?? []) as Array<{ work_type: string; film_id: string | null; episode_id: string | null; status: string; scope: string }>;

  const filmIds = [...new Set(uploads.filter((u) => u.work_type === "film" && u.film_id).map((u) => u.film_id as string))];
  const episodeIds = [...new Set(uploads.filter((u) => u.work_type === "episode" && u.episode_id).map((u) => u.episode_id as string))];
  const [filmArtworkRes, episodeArtworkRes] = await Promise.all([
    filmIds.length > 0
      ? supabase.from("films").select("id, poster_public_path").in("id", filmIds)
      : Promise.resolve({ data: [] as Array<{ id: string; poster_public_path: string | null }> }),
    episodeIds.length > 0
      ? supabase.from("series_episodes").select("id, thumbnail_public_path, series_id").in("id", episodeIds)
      : Promise.resolve({ data: [] as Array<{ id: string; thumbnail_public_path: string | null; series_id: string }> }),
  ]);
  const filmArtwork = new Map(
    ((filmArtworkRes.data ?? []) as Array<{ id: string; poster_public_path: string | null }>).map((row) => [row.id, row.poster_public_path]),
  );
  const episodeRows = (episodeArtworkRes.data ?? []) as Array<{ id: string; thumbnail_public_path: string | null; series_id: string }>;
  const episodeSeriesMap = new Map(episodeRows.map((row) => [row.id, row.series_id]));
  const episodeSeriesIds = [...new Set(episodeRows.map((row) => row.series_id))];
  const { data: seriesArtworkRows } = episodeSeriesIds.length > 0
    ? await supabase.from("series").select("id, poster_public_path").in("id", episodeSeriesIds)
    : { data: [] as Array<{ id: string; poster_public_path: string | null }> };
  const seriesArtwork = new Map(
    ((seriesArtworkRows ?? []) as Array<{ id: string; poster_public_path: string | null }>).map((row) => [row.id, row.poster_public_path]),
  );
  const episodeArtwork = new Map(
    episodeRows.map((row) => [
      row.id,
      publicStorageUrl("series-media", row.thumbnail_public_path) ??
        publicStorageUrl("series-media", seriesArtwork.get(row.series_id)),
    ]),
  );

  return uploads.map((upload) => {
    const approvedThumbnail =
      upload.work_type === "film" && upload.film_id
        ? publicStorageUrl("film-posters", filmArtwork.get(upload.film_id))
        : upload.work_type === "episode" && upload.episode_id
          ? (episodeArtwork.get(upload.episode_id) ?? null)
          : null;
    const uploadSeriesId =
      upload.work_type === "episode" && upload.episode_id
        ? (episodeSeriesMap.get(upload.episode_id) ?? upload.series_id)
        : upload.series_id;
    const websiteOnly =
      upload.work_type === "film"
        ? Boolean(upload.film_id && websiteOnlyFilmIds.has(upload.film_id))
        : Boolean(uploadSeriesId && websiteOnlySeriesIds.has(uploadSeriesId));
    return {
      ...upload,
      creator_username: upload.owner_id ? (map.get(upload.owner_id)?.username ?? null) : null,
      creator_display_name: upload.owner_id ? (map.get(upload.owner_id)?.display_name ?? null) : null,
      removal_open: openRequests.some(
        (request) =>
          request.work_type === upload.work_type &&
          request.scope !== "website_only" &&
          ((upload.work_type === "film" && request.film_id === upload.film_id) ||
            (upload.work_type === "episode" && request.episode_id === upload.episode_id)),
      ),
      approved_thumbnail_url: approvedThumbnail,
      website_only: websiteOnly,
    };
  });
}

export async function listQueueableWorksForStaff(): Promise<
  Array<{
    workType: "film" | "episode";
    id: string;
    title: string;
    creatorUsername: string | null;
    approvedAt: string | null;
    sourceUrl: string | null;
  }>
> {
  const supabase = await createClient();
  const [filmsRes, episodesRes, uploadsRes, authRes, disputesRes, exceptionsRes] = await Promise.all([
    supabase.from("films").select("id, title, owner_id, approved_at, viewing_url").eq("moderation_status", "approved").not("owner_id", "is", null).order("approved_at", { ascending: false }).limit(100),
    supabase.from("series_episodes").select("id, title, series_id, approved_at, viewing_url").eq("moderation_status", "approved").order("approved_at", { ascending: false }).limit(100),
    supabase.from("youtube_uploads").select("work_type, film_id, episode_id, status").in("status", ["queued", "uploading", "private_uploaded", "ready_for_publication", "publishing", "published"]),
    supabase.from("distribution_authorizations").select("work_type, film_id, episode_id").eq("status", "active").eq("agreement_version", YOUTUBE_AGREEMENT_VERSION).eq("checkbox_1_accepted", true).eq("checkbox_2_accepted", true),
    supabase.from("distribution_removal_requests").select("work_type, film_id, episode_id").in("status", ["open", "under_review"]).in("scope", ["youtube_only", "both"]),
    supabase.from("website_only_exceptions").select("work_type, film_id, series_id").is("removed_at", null),
  ]);
  const filmRows = (filmsRes.data ?? []) as Array<{ id: string; title: string; owner_id: string; approved_at: string | null; viewing_url: string | null }>;
  const episodeRows = (episodesRes.data ?? []) as Array<{ id: string; title: string; series_id: string; approved_at: string | null; viewing_url: string | null }>;
  const activeExceptions = (exceptionsRes.data ?? []) as Array<{
    work_type: string;
    film_id: string | null;
    series_id: string | null;
  }>;
  const websiteOnlyFilmIds = new Set(
    activeExceptions
      .filter((row) => row.work_type === "film" && row.film_id)
      .map((row) => row.film_id as string),
  );
  const websiteOnlySeriesIds = new Set(
    activeExceptions
      .filter((row) => row.work_type === "series" && row.series_id)
      .map((row) => row.series_id as string),
  );
  const ownerIds = new Set<string>(filmRows.map((film) => film.owner_id));
  const seriesIds = [...new Set(episodeRows.map((episode) => episode.series_id))];
  const seriesOwnerMap = new Map<string, string>();
  if (seriesIds.length > 0) {
    const { data: seriesRows } = await supabase.from("series").select("id, owner_id").in("id", seriesIds);
    for (const series of (seriesRows ?? []) as Array<{ id: string; owner_id: string }>) {
      seriesOwnerMap.set(series.id, series.owner_id);
      ownerIds.add(series.owner_id);
    }
  }
  const usernames = new Map<string, string>();
  if (ownerIds.size > 0) {
    const { data: profiles } = await supabase.from("profiles").select("id, username").in("id", [...ownerIds]);
    for (const profile of (profiles ?? []) as Array<{ id: string; username: string }>) usernames.set(profile.id, profile.username);
  }
  const active = (uploadsRes.data ?? []) as Array<{ work_type: string; film_id: string | null; episode_id: string | null; status: string }>;
  const activeAuth = (authRes.data ?? []) as Array<{ work_type: string; film_id: string | null; episode_id: string | null }>;
  const openDisputes = (disputesRes.data ?? []) as Array<{ work_type: string; film_id: string | null; episode_id: string | null }>;
  const matchesWork = (
    row: { work_type: string; film_id: string | null; episode_id: string | null },
    type: "film" | "episode",
    id: string,
  ) => row.work_type === type && (type === "film" ? row.film_id === id : row.episode_id === id);
  const isQueued = (type: "film" | "episode", id: string) =>
    active.some((upload) => matchesWork(upload, type, id));
  const isAuthorized = (type: "film" | "episode", id: string) =>
    activeAuth.some((auth) => matchesWork(auth, type, id)) &&
    !openDisputes.some((dispute) => matchesWork(dispute, type, id));
  const out: Array<{
    workType: "film" | "episode";
    id: string;
    title: string;
    creatorUsername: string | null;
    approvedAt: string | null;
    sourceUrl: string | null;
  }> = [];
  for (const film of filmRows) {
    if (websiteOnlyFilmIds.has(film.id) || isQueued("film", film.id) || !isAuthorized("film", film.id)) continue;
    out.push({
      workType: "film",
      id: film.id,
      title: film.title,
      creatorUsername: usernames.get(film.owner_id) ?? null,
      approvedAt: film.approved_at,
      sourceUrl: film.viewing_url,
    });
  }
  for (const episode of episodeRows) {
    if (
      websiteOnlySeriesIds.has(episode.series_id) ||
      isQueued("episode", episode.id) ||
      !isAuthorized("episode", episode.id)
    ) {
      continue;
    }
    const ownerId = seriesOwnerMap.get(episode.series_id);
    out.push({
      workType: "episode",
      id: episode.id,
      title: episode.title,
      creatorUsername: ownerId ? (usernames.get(ownerId) ?? null) : null,
      approvedAt: episode.approved_at,
      sourceUrl: episode.viewing_url,
    });
  }
  return out;
}

export async function listOwnerRemoveableWorks(userId: string): Promise<Array<{ workType: "film" | "episode"; id: string; title: string; status: string }>> {
  const supabase = await createClient();
  const [filmsRes, seriesRes] = await Promise.all([
    supabase.from("films").select("id, title, moderation_status, publication_status").eq("owner_id", userId).neq("moderation_status", "draft"),
    supabase.from("series").select("id").eq("owner_id", userId),
  ]);
  const seriesIds = ((seriesRes.data ?? []) as Array<{ id: string }>).map((row) => row.id);
  const episodesRes = seriesIds.length > 0
    ? await supabase.from("series_episodes").select("id, title, moderation_status, publication_status").in("series_id", seriesIds).neq("moderation_status", "draft")
    : { data: [] };
  const out: Array<{ workType: "film" | "episode"; id: string; title: string; status: string }> = [];
  for (const film of (filmsRes.data ?? []) as Array<{ id: string; title: string; moderation_status: string; publication_status: string }>) {
    out.push({ workType: "film", id: film.id, title: film.title, status: `${film.moderation_status}/${film.publication_status}` });
  }
  for (const ep of (episodesRes.data ?? []) as Array<{ id: string; title: string; moderation_status: string; publication_status: string }>) {
    out.push({ workType: "episode", id: ep.id, title: ep.title, status: `${ep.moderation_status}/${ep.publication_status}` });
  }
  return out;
}

export interface StaffSeriesListItem extends SeriesRow {
  owner_username: string;
  owner_display_name: string;
  season_count: number;
  episode_count: number;
  pending_episode_count: number;
  website_only: boolean;
  website_only_note: string | null;
}

export async function listStaffSeries(): Promise<StaffSeriesListItem[]> {
  const supabase = await createClient();
  const [seriesRes, episodesRes, seasonsRes, exceptionsRes] = await Promise.all([
    supabase.from("series").select("*").order("submitted_at", { ascending: false, nullsFirst: false }).order("updated_at", { ascending: false }).limit(200),
    supabase.from("series_episodes").select("id, series_id, season_id, moderation_status"),
    supabase.from("series_seasons").select("id, series_id"),
    supabase.from("website_only_exceptions").select("series_id, internal_note").eq("work_type", "series").is("removed_at", null),
  ]);
  const rows = (seriesRes.data ?? []) as unknown as SeriesRow[];
  if (rows.length === 0) return [];
  const ownerIds = [...new Set(rows.map((row) => row.owner_id))];
  const { data: profiles } = await supabase.from("profiles").select("id, username, display_name").in("id", ownerIds);
  const profileMap = new Map(((profiles ?? []) as Array<{ id: string; username: string; display_name: string }>).map((p) => [p.id, p]));
  const episodes = (episodesRes.data ?? []) as Array<{ id: string; series_id: string; season_id: string; moderation_status: string }>;
  const seasons = (seasonsRes.data ?? []) as Array<{ id: string; series_id: string }>;
  const exceptionMap = new Map(
    ((exceptionsRes.data ?? []) as Array<{ series_id: string | null; internal_note: string }>)
      .filter((row): row is { series_id: string; internal_note: string } => Boolean(row.series_id))
      .map((row) => [row.series_id, row.internal_note]),
  );
  return rows.map((series) => {
    const eps = episodes.filter((ep) => ep.series_id === series.id);
    return {
      ...series,
      owner_username: profileMap.get(series.owner_id)?.username ?? "unknown",
      owner_display_name: profileMap.get(series.owner_id)?.display_name ?? "Unknown creator",
      season_count: seasons.filter((s) => s.series_id === series.id).length,
      episode_count: eps.length,
      pending_episode_count: eps.filter((e) => e.moderation_status === "pending_review").length,
      website_only: exceptionMap.has(series.id),
      website_only_note: exceptionMap.get(series.id) ?? null,
    };
  });
}

export interface StaffSeriesUploadSummary {
  id: string;
  work_type: "film" | "episode";
  episode_id: string | null;
  series_id: string | null;
  title: string;
  status: string;
  upload_method: "manual" | "automatic";
  video_id: string | null;
  created_at: string;
  published_at: string | null;
}

export interface StaffSeriesDetail extends OwnerSeriesDetailData {
  owner_username: string;
  owner_display_name: string;
  websiteOnlyException: WebsiteOnlyExceptionWithActors | null;
  websiteOnlyUploads: StaffSeriesUploadSummary[];
}

export async function getStaffSeriesDetail(seriesId: string): Promise<StaffSeriesDetail | null> {
  const supabase = await createClient();
  const { data: series } = await supabase.from("series").select("*").eq("id", seriesId).maybeSingle();
  if (!series) return null;
  const typed = series as unknown as SeriesRow;
  const detail = await getOwnerSeriesDetail(seriesId, typed.owner_id);
  if (!detail) return null;
  const episodeIds = detail.episodes.map((episode) => episode.id);
  const uploadFilter = `series_id.eq.${seriesId}${
    episodeIds.length > 0 ? `,episode_id.in.(${episodeIds.join(",")})` : ""
  }`;
  const [profileRes, exceptionRes, uploadsRes] = await Promise.all([
    supabase.from("profiles").select("username, display_name").eq("id", typed.owner_id).maybeSingle(),
    supabase
      .from("website_only_exceptions")
      .select("*")
      .eq("work_type", "series")
      .eq("series_id", seriesId)
      .is("removed_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("youtube_uploads")
      .select("id, work_type, episode_id, series_id, title, status, upload_method, video_id, created_at, published_at")
      .or(uploadFilter)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  const exceptionRow = (exceptionRes.data ?? null) as unknown as WebsiteOnlyExceptionRow | null;
  let websiteOnlyException: WebsiteOnlyExceptionWithActors | null = null;
  if (exceptionRow) {
    const actorIds = [exceptionRow.created_by, exceptionRow.updated_by].filter(
      (id): id is string => Boolean(id),
    );
    const { data: actors } =
      actorIds.length > 0
        ? await supabase.from("profiles").select("id, display_name").in("id", [...new Set(actorIds)])
        : { data: [] as Array<{ id: string; display_name: string }> };
    const actorMap = new Map(
      ((actors ?? []) as Array<{ id: string; display_name: string }>).map((actor) => [actor.id, actor.display_name]),
    );
    websiteOnlyException = {
      ...exceptionRow,
      created_by_name: exceptionRow.created_by ? (actorMap.get(exceptionRow.created_by) ?? null) : null,
      updated_by_name: exceptionRow.updated_by ? (actorMap.get(exceptionRow.updated_by) ?? null) : null,
    };
  }
  return {
    ...detail,
    owner_username: (profileRes.data as { username?: string } | null)?.username ?? "unknown",
    owner_display_name: (profileRes.data as { display_name?: string } | null)?.display_name ?? "Unknown creator",
    websiteOnlyException,
    websiteOnlyUploads: (uploadsRes.data ?? []) as unknown as StaffSeriesUploadSummary[],
  };
}

export interface StaffWebsiteOnlyExceptionItem {
  id: string;
  workType: "film" | "series";
  workId: string;
  title: string;
  slug: string | null;
  internalNote: string;
  permissionReference: string | null;
  websitePermissionDetails: string;
  updatedAt: string;
  updatedByName: string | null;
}

export async function listWebsiteOnlyExceptionsForStaff(): Promise<StaffWebsiteOnlyExceptionItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("website_only_exceptions")
    .select("*")
    .is("removed_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as unknown as WebsiteOnlyExceptionRow[];
  if (rows.length === 0) return [];
  const filmIds = [
    ...new Set(
      rows
        .filter((row) => row.work_type === "film" && row.film_id)
        .map((row) => row.film_id as string),
    ),
  ];
  const seriesIds = [
    ...new Set(
      rows
        .filter((row) => row.work_type === "series" && row.series_id)
        .map((row) => row.series_id as string),
    ),
  ];
  const actorIds = [
    ...new Set(rows.map((row) => row.updated_by).filter((id): id is string => Boolean(id))),
  ];
  const [filmsRes, seriesRes, profilesRes] = await Promise.all([
    filmIds.length > 0
      ? supabase.from("films").select("id, title, slug").in("id", filmIds)
      : Promise.resolve({ data: [] as Array<{ id: string; title: string; slug: string | null }> }),
    seriesIds.length > 0
      ? supabase.from("series").select("id, title, slug").in("id", seriesIds)
      : Promise.resolve({ data: [] as Array<{ id: string; title: string; slug: string | null }> }),
    actorIds.length > 0
      ? supabase.from("profiles").select("id, display_name").in("id", actorIds)
      : Promise.resolve({ data: [] as Array<{ id: string; display_name: string }> }),
  ]);
  const filmMap = new Map(
    ((filmsRes.data ?? []) as Array<{ id: string; title: string; slug: string | null }>).map((film) => [
      film.id,
      film,
    ]),
  );
  const seriesMap = new Map(
    ((seriesRes.data ?? []) as Array<{ id: string; title: string; slug: string | null }>).map((series) => [
      series.id,
      series,
    ]),
  );
  const actorMap = new Map(
    ((profilesRes.data ?? []) as Array<{ id: string; display_name: string }>).map((actor) => [
      actor.id,
      actor.display_name,
    ]),
  );
  return rows.flatMap((row) => {
    const workId = row.work_type === "film" ? row.film_id : row.series_id;
    if (!workId) return [];
    const target = row.work_type === "film" ? filmMap.get(workId) : seriesMap.get(workId);
    if (!target) return [];
    return [
      {
        id: row.id,
        workType: row.work_type,
        workId,
        title: target.title,
        slug: target.slug,
        internalNote: row.internal_note,
        permissionReference: row.permission_reference,
        websitePermissionDetails: row.website_permission_details,
        updatedAt: row.updated_at,
        updatedByName: row.updated_by ? (actorMap.get(row.updated_by) ?? null) : null,
      },
    ];
  });
}

export interface StaffPendingEpisodeItem {
  id: string;
  series_id: string;
  series_slug: string | null;
  series_title: string;
  season_number: number;
  episode_number: number;
  title: string;
  submitted_at: string | null;
  owner_username: string;
}

export async function listStaffPendingEpisodes(): Promise<StaffPendingEpisodeItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("series_episodes")
    .select("id, series_id, episode_number, title, submitted_at, season:series_seasons!inner(season_number), series:series!inner(slug, title, owner:profiles!series_owner_id_fkey(username))")
    .eq("moderation_status", "pending_review")
    .order("submitted_at", { ascending: true })
    .limit(100);
  type Raw = {
    id: string;
    series_id: string;
    episode_number: number;
    title: string;
    submitted_at: string | null;
    season: { season_number: number } | Array<{ season_number: number }> | null;
    series:
      | { slug: string | null; title: string; owner: { username: string } | Array<{ username: string }> | null }
      | Array<{ slug: string | null; title: string; owner: { username: string } | Array<{ username: string }> | null }>
      | null;
  };
  return ((data ?? []) as unknown as Raw[]).map((row) => {
    const season = Array.isArray(row.season) ? row.season[0] : row.season;
    const series = Array.isArray(row.series) ? row.series[0] : row.series;
    const owner = Array.isArray(series?.owner) ? series?.owner[0] : series?.owner;
    return {
      id: row.id,
      series_id: row.series_id,
      series_slug: series?.slug ?? null,
      series_title: series?.title ?? "Unknown series",
      season_number: season?.season_number ?? 1,
      episode_number: row.episode_number,
      title: row.title,
      submitted_at: row.submitted_at,
      owner_username: owner?.username ?? "unknown",
    };
  });
}

export type { PublishedSeries, PublishedEpisode, SeriesRow, SeriesEpisodeRow, SeriesSeasonRow, YoutubeUploadRow, DistributionAuthorizationRow, DistributionRemovalRequestRow };
export type { PublishedFilm };

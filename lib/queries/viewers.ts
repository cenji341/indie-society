import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  VIEWER_DIRECTORY_PAGE_SIZE,
  isViewerAccountStatus,
  type ViewerAccountStatus,
  type ViewerSort,
  type ViewerStatusFilter,
} from "@/lib/validation/viewers";

export interface ViewerStats {
  totalViewers: number;
  newViewers7d: number;
  newViewers30d: number;
}

export interface ViewerDirectoryItem {
  id: string;
  username: string;
  display_name: string;
  avatar_path: string | null;
  email: string | null;
  created_at: string;
  account_status: ViewerAccountStatus;
  last_sign_in_at: string | null;
}

export interface ViewerDirectoryResult {
  items: ViewerDirectoryItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ViewerRatingActivity {
  film_id: string;
  title: string;
  slug: string | null;
  score: number;
  rated_at: string;
  is_public: boolean;
}

export interface ViewerWatchlistActivity {
  film_id: string;
  title: string;
  slug: string | null;
  added_at: string;
  is_public: boolean;
}

export interface ViewerReportActivity {
  id: string;
  target_type: string;
  target_id: string;
  target_label: string;
  reason: string;
  status: string;
  created_at: string;
}

export interface ViewerDetail {
  id: string;
  username: string;
  display_name: string;
  bio: string | null;
  avatar_path: string | null;
  location: string | null;
  website_url: string | null;
  created_at: string;
  email: string | null;
  last_sign_in_at: string | null;
  email_confirmed_at: string | null;
  banned_until: string | null;
  account_status: ViewerAccountStatus;
  counts: {
    films_rated: number;
    watchlist_films: number;
    reports_submitted: number;
  };
  recent_ratings: ViewerRatingActivity[];
  recent_watchlist: ViewerWatchlistActivity[];
  recent_reports: ViewerReportActivity[];
}

const viewerIdSchema = z.uuid();

function toNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export async function getViewerStats(): Promise<ViewerStats> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_viewer_stats");
  if (error) throw new Error("Unable to load viewer statistics.");

  const rows = Array.isArray(data) ? data : data ? [data] : [];
  const row = asRecord(rows[0]);
  return {
    totalViewers: toNumber(row?.total_viewers),
    newViewers7d: toNumber(row?.new_viewers_7d),
    newViewers30d: toNumber(row?.new_viewers_30d),
  };
}

function parseDirectoryItem(value: unknown): ViewerDirectoryItem | null {
  const row = asRecord(value);
  if (!row || typeof row.id !== "string" || typeof row.username !== "string") return null;
  return {
    id: row.id,
    username: row.username,
    display_name: typeof row.display_name === "string" ? row.display_name : row.username,
    avatar_path: asString(row.avatar_path),
    email: asString(row.email),
    created_at: typeof row.created_at === "string" ? row.created_at : new Date(0).toISOString(),
    account_status: isViewerAccountStatus(row.account_status) ? row.account_status : "active",
    last_sign_in_at: asString(row.last_sign_in_at),
  };
}

export async function listViewers(params: {
  search: string;
  status: ViewerStatusFilter;
  sort: ViewerSort;
  page: number;
}): Promise<ViewerDirectoryResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_list_viewers", {
    p_search: params.search || null,
    p_status: params.status,
    p_sort: params.sort,
    p_page: params.page,
    p_page_size: VIEWER_DIRECTORY_PAGE_SIZE,
  });
  if (error) throw new Error("Unable to load viewers.");

  const payload = asRecord(data);
  const items = asArray<unknown>(payload?.items)
    .map(parseDirectoryItem)
    .filter((item): item is ViewerDirectoryItem => item !== null);

  return {
    items,
    total: toNumber(payload?.total),
    page: params.page,
    pageSize: VIEWER_DIRECTORY_PAGE_SIZE,
  };
}

export async function getViewerDetail(viewerId: string): Promise<ViewerDetail | null> {
  const parsed = viewerIdSchema.safeParse(viewerId);
  if (!parsed.success) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_get_viewer", {
    p_user_id: parsed.data,
  });
  if (error) throw new Error("Unable to load the viewer profile.");

  const row = asRecord(data);
  if (!row || typeof row.id !== "string" || typeof row.username !== "string") return null;
  const counts = asRecord(row.counts);

  return {
    id: row.id,
    username: row.username,
    display_name: typeof row.display_name === "string" ? row.display_name : row.username,
    bio: asString(row.bio),
    avatar_path: asString(row.avatar_path),
    location: asString(row.location),
    website_url: asString(row.website_url),
    created_at: typeof row.created_at === "string" ? row.created_at : new Date(0).toISOString(),
    email: asString(row.email),
    last_sign_in_at: asString(row.last_sign_in_at),
    email_confirmed_at: asString(row.email_confirmed_at),
    banned_until: asString(row.banned_until),
    account_status: isViewerAccountStatus(row.account_status) ? row.account_status : "active",
    counts: {
      films_rated: toNumber(counts?.films_rated),
      watchlist_films: toNumber(counts?.watchlist_films),
      reports_submitted: toNumber(counts?.reports_submitted),
    },
    recent_ratings: asArray<ViewerRatingActivity>(row.recent_ratings),
    recent_watchlist: asArray<ViewerWatchlistActivity>(row.recent_watchlist),
    recent_reports: asArray<ViewerReportActivity>(row.recent_reports),
  };
}

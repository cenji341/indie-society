import { firstParam, type RawSearchParams } from "@/lib/validation/queries";

export const VIEWER_STATUS_FILTERS = ["all", "active", "unverified", "suspended"] as const;
export type ViewerStatusFilter = (typeof VIEWER_STATUS_FILTERS)[number];

export const VIEWER_ACCOUNT_STATUSES = ["active", "unverified", "suspended"] as const;
export type ViewerAccountStatus = (typeof VIEWER_ACCOUNT_STATUSES)[number];

export const VIEWER_STATUS_LABELS: Record<ViewerStatusFilter, string> = {
  all: "All statuses",
  active: "Active",
  unverified: "Unverified",
  suspended: "Suspended",
};

export const VIEWER_ACCOUNT_STATUS_DESCRIPTIONS: Record<ViewerAccountStatus, string> = {
  active: "Email confirmed and no active Supabase Auth suspension.",
  unverified: "Email address has not been confirmed yet.",
  suspended: "Currently banned in Supabase Auth.",
};

export const VIEWER_SORTS = ["newest", "oldest"] as const;
export type ViewerSort = (typeof VIEWER_SORTS)[number];

export const VIEWER_SORT_LABELS: Record<ViewerSort, string> = {
  newest: "Newest accounts first",
  oldest: "Oldest accounts first",
};

export const VIEWER_DIRECTORY_PAGE_SIZE = 25;
export const VIEWER_SEARCH_MAX_LENGTH = 100;
const VIEWER_MAX_PAGE = 5000;

export interface ViewerDirectoryParams {
  search: string;
  status: ViewerStatusFilter;
  sort: ViewerSort;
  page: number;
}

export function isViewerAccountStatus(value: unknown): value is ViewerAccountStatus {
  return (
    typeof value === "string" &&
    (VIEWER_ACCOUNT_STATUSES as readonly string[]).includes(value)
  );
}

export function isViewerStatusFilter(value: unknown): value is ViewerStatusFilter {
  return (
    typeof value === "string" &&
    (VIEWER_STATUS_FILTERS as readonly string[]).includes(value)
  );
}

function normalizeViewerSearch(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, VIEWER_SEARCH_MAX_LENGTH);
}

/** Builds a shareable directory URL while preserving active filters. */
export function viewerDirectoryHref(params: ViewerDirectoryParams, page: number): string {
  const query = new URLSearchParams();
  if (params.search) query.set("q", params.search);
  if (params.status !== "all") query.set("status", params.status);
  if (params.sort !== "newest") query.set("sort", params.sort);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `/admin/viewers?${qs}` : "/admin/viewers";
}

export function parseViewerDirectoryParams(raw: RawSearchParams): ViewerDirectoryParams {
  const search = normalizeViewerSearch(firstParam(raw.q) ?? "");
  const statusRaw = firstParam(raw.status);
  const status = isViewerStatusFilter(statusRaw) ? statusRaw : "all";
  const sortRaw = firstParam(raw.sort);
  const sort: ViewerSort = VIEWER_SORTS.includes(sortRaw as ViewerSort)
    ? (sortRaw as ViewerSort)
    : "newest";
  const rawPage = Number(firstParam(raw.page) ?? "1");
  const page =
    Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= VIEWER_MAX_PAGE ? rawPage : 1;
  return { search, status, sort, page };
}

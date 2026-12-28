import { z } from "zod";
import { MODERATION_STATUSES } from "@/lib/permissions/status";
import { sanitizeSearchTerm } from "@/lib/utils/format";

export type RawSearchParams = Record<string, string | string[] | undefined>;

export function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export const FILM_SORTS = ["recent", "oldest", "year_desc", "year_asc", "title_asc"] as const;
export type FilmSort = (typeof FILM_SORTS)[number];

export const FILM_SORT_LABELS: Record<FilmSort, string> = {
  recent: "Recently added",
  oldest: "Oldest added",
  year_desc: "Release year: newest",
  year_asc: "Release year: oldest",
  title_asc: "Title A–Z",
};

export const RUNTIME_BUCKETS = ["under10", "short", "mid", "feature"] as const;
export type RuntimeBucket = (typeof RUNTIME_BUCKETS)[number];

export const RUNTIME_BUCKET_LABELS: Record<RuntimeBucket, string> = {
  under10: "Under 10 min",
  short: "Under 20 min",
  mid: "20–59 min",
  feature: "60 min and over",
};

export const FILMS_PAGE_SIZE = 12;

const filterText = (maxLength = 80) =>
  z
    .string()
    .optional()
    .transform((value) => {
      const cleaned = (value ?? "")
        .normalize("NFKC")
        .replace(/[\u0000-\u001f\u007f<>]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, maxLength);
      return cleaned || undefined;
    });

export const filmSearchParamsSchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => sanitizeSearchTerm(value ?? "")),
  genre: z
    .string()
    .optional()
    .transform((value) => (value && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) ? value : undefined)),
  country: filterText(80),
  language: filterText(80),
  year: z
    .string()
    .optional()
    .transform((value) => {
      if (!value || !/^\d{4}$/.test(value)) return undefined;
      const n = Number(value);
      return n >= 1888 && n <= 2100 ? n : undefined;
    }),
  runtime: z
    .string()
    .optional()
    .transform((value) => (RUNTIME_BUCKETS.includes(value as RuntimeBucket) ? (value as RuntimeBucket) : undefined)),
  sort: z
    .string()
    .optional()
    .transform((value) => (FILM_SORTS.includes(value as FilmSort) ? (value as FilmSort) : "recent")),
  page: z
    .string()
    .optional()
    .transform((value) => {
      const n = Number(value ?? "1");
      return Number.isFinite(n) && Number.isInteger(n) && n >= 1 && n <= 500 ? n : 1;
    }),
});

export type FilmSearchParams = z.infer<typeof filmSearchParamsSchema>;

export function parseFilmSearchParams(raw: RawSearchParams): FilmSearchParams {
  return filmSearchParamsSchema.parse({
    q: firstParam(raw.q),
    genre: firstParam(raw.genre),
    country: firstParam(raw.country),
    language: firstParam(raw.language),
    year: firstParam(raw.year),
    runtime: firstParam(raw.runtime),
    sort: firstParam(raw.sort),
    page: firstParam(raw.page),
  });
}

export const FILMMAKERS_PAGE_SIZE = 12;

export const filmmakerSearchParamsSchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => sanitizeSearchTerm(value ?? "")),
  page: z
    .string()
    .optional()
    .transform((value) => {
      const n = Number(value ?? "1");
      return Number.isFinite(n) && Number.isInteger(n) && n >= 1 && n <= 500 ? n : 1;
    }),
});
export type FilmmakerSearchParams = z.infer<typeof filmmakerSearchParamsSchema>;

export function parseFilmmakerSearchParams(raw: RawSearchParams): FilmmakerSearchParams {
  return filmmakerSearchParamsSchema.parse({ q: firstParam(raw.q), page: firstParam(raw.page) });
}

export const ADMIN_QUEUE_FILTERS = [...MODERATION_STATUSES, "all"] as const;
export type AdminQueueFilter = (typeof ADMIN_QUEUE_FILTERS)[number];
export const ADMIN_PAGE_SIZE = 20;

export const adminQueueParamsSchema = z.object({
  status: z
    .string()
    .optional()
    .transform((value) => (ADMIN_QUEUE_FILTERS.includes(value as AdminQueueFilter) ? (value as AdminQueueFilter) : "pending_review")),
  page: z
    .string()
    .optional()
    .transform((value) => {
      const n = Number(value ?? "1");
      return Number.isFinite(n) && Number.isInteger(n) && n >= 1 && n <= 500 ? n : 1;
    }),
});
export type AdminQueueParams = z.infer<typeof adminQueueParamsSchema>;

export function parseAdminQueueParams(raw: RawSearchParams): AdminQueueParams {
  return adminQueueParamsSchema.parse({ status: firstParam(raw.status), page: firstParam(raw.page) });
}

/** Builds a /films URL preserving current filters, overriding some values. */
export function buildFilmsHref(
  current: Partial<FilmSearchParams>,
  overrides: Partial<Record<keyof FilmSearchParams, string | number | undefined>>,
): string {
  const merged: Record<string, string | number | undefined> = { ...current, ...overrides };
  const params = new URLSearchParams();
  if (merged.q) params.set("q", String(merged.q));
  if (merged.genre) params.set("genre", String(merged.genre));
  if (merged.country) params.set("country", String(merged.country));
  if (merged.language) params.set("language", String(merged.language));
  if (merged.year) params.set("year", String(merged.year));
  if (merged.runtime) params.set("runtime", String(merged.runtime));
  if (merged.sort && merged.sort !== "recent") params.set("sort", String(merged.sort));
  const page = Number(merged.page ?? 1);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/films?${query}` : "/films";
}

export const GENRE_ICON_INDEX: Record<string, string> = {
  drama: "01",
  comedy: "02",
  horror: "03",
  thriller: "04",
  documentary: "05",
  animation: "06",
  experimental: "07",
  "science-fiction": "08",
  romance: "09",
  action: "10",
};

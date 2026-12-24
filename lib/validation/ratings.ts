import { z } from "zod";

export const RATING_TARGET_TYPES = ["film", "series"] as const;
export type RatingTargetType = (typeof RATING_TARGET_TYPES)[number];

export const RATING_MIN = 0;
export const RATING_MAX = 5;
export const RATING_STEP = 0.5;

/**
 * Every selectable rating, including an explicit zero. Values use exact
 * half-integer arithmetic (multiples of 0.5 are exactly representable in JS).
 */
export const RATING_VALUES: readonly number[] = Array.from({ length: 11 }, (_, index) => index / 2);

export function isValidRatingScore(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= RATING_MIN &&
    value <= RATING_MAX &&
    Number.isInteger(value * 2)
  );
}

export function normalizeRatingScore(value: unknown): number | null {
  if (!isValidRatingScore(value)) return null;
  return value === 0 ? 0 : value;
}

export const ratingValueSchema = z
  .number()
  .finite("Choose a rating between 0 and 5.")
  .min(RATING_MIN, "Rating must be between 0 and 5.")
  .max(RATING_MAX, "Rating must be between 0 and 5.")
  .refine((value) => Number.isInteger(value * 2), "Ratings must be in half-star increments.");

export const ratingTargetSchema = z.object({
  targetType: z.enum(RATING_TARGET_TYPES),
  targetId: z.uuid("Invalid rating target."),
});

export const ratingSaveSchema = ratingTargetSchema.extend({
  score: ratingValueSchema,
  slug: z.string().trim().max(180).optional(),
});
export type RatingSaveInput = z.infer<typeof ratingSaveSchema>;

export const ratingRemoveSchema = ratingTargetSchema.extend({
  slug: z.string().trim().max(180).optional(),
});
export type RatingRemoveInput = z.infer<typeof ratingRemoveSchema>;

/** Formats an aggregate to exactly one decimal place (for example "4.7", "0.0"). */
export function formatRatingAverage(value: number | null | undefined): string {
  const numeric = Number(value);
  if (value === null || value === undefined || !Number.isFinite(numeric)) return "0.0";
  const rounded = Math.round(numeric * 10) / 10;
  return (rounded === 0 ? 0 : rounded).toFixed(1);
}

export function formatRatingCount(count: number | null | undefined): string {
  const safe = Math.max(0, Math.floor(Number(count) || 0));
  return `${safe} ${safe === 1 ? "rating" : "ratings"}`;
}

/**
 * Normalizes summary values coming from PostgREST (numeric values may arrive
 * as numbers or numeric strings). A count of zero means "Not yet rated" and
 * must be distinguished from a submitted 0.0 rating (count > 0).
 */
export function normalizeRatingSummary(
  average: unknown,
  count: unknown,
): { average: number | null; count: number } {
  const safeCount = Math.max(0, Math.floor(Number(count) || 0));
  if (safeCount === 0) return { average: null, count: 0 };
  const numeric = Number(average);
  return {
    average: Number.isFinite(numeric) ? Math.min(RATING_MAX, Math.max(RATING_MIN, numeric)) : 0,
    count: safeCount,
  };
}

export function normalizeRatingSlug(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(trimmed) && trimmed.length <= 180 ? trimmed : null;
}

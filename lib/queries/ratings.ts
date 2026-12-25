import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { normalizeRatingScore, normalizeRatingSummary } from "@/lib/validation/ratings";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Live aggregate rating summary for a film detail page. Rating counts are
 * small and expected to update right after a member rates; reading this
 * outside the shared catalogue data cache guarantees the displayed aggregate
 * is current even if another process updated the database directly.
 */
export async function getLiveFilmRatingSummary(
  filmId: string,
): Promise<{ average: number | null; count: number } | null> {
  if (!UUID_RE.test(filmId)) return null;
  try {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_films")
      .select("rating_average, rating_count")
      .eq("id", filmId)
      .maybeSingle();
    const row = data as { rating_average?: unknown; rating_count?: unknown } | null;
    return normalizeRatingSummary(row?.rating_average, row?.rating_count);
  } catch {
    return null;
  }
}

export async function getLiveSeriesRatingSummary(
  seriesId: string,
): Promise<{ average: number | null; count: number } | null> {
  if (!UUID_RE.test(seriesId)) return null;
  try {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("published_series")
      .select("rating_average, rating_count")
      .eq("id", seriesId)
      .maybeSingle();
    const row = data as { rating_average?: unknown; rating_count?: unknown } | null;
    return normalizeRatingSummary(row?.rating_average, row?.rating_count);
  } catch {
    return null;
  }
}

/** Returns the signed-in member's own film rating (0 is a valid rating). */
export async function getUserFilmRating(userId: string, filmId: string): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ratings")
    .select("score")
    .eq("user_id", userId)
    .eq("film_id", filmId)
    .maybeSingle();
  if (error || !data) return null;
  return normalizeRatingScore(Number((data as { score?: unknown }).score));
}

/** Returns the signed-in member's own series rating (0 is a valid rating). */
export async function getUserSeriesRating(userId: string, seriesId: string): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ratings")
    .select("score")
    .eq("user_id", userId)
    .eq("series_id", seriesId)
    .maybeSingle();
  if (error || !data) return null;
  return normalizeRatingScore(Number((data as { score?: unknown }).score));
}

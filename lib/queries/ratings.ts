import "server-only";
import { createClient } from "@/lib/supabase/server";
import { normalizeRatingScore } from "@/lib/validation/ratings";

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

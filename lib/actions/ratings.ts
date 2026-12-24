"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { revalidatePublicContent } from "@/lib/cache/public-content";
import {
  normalizeRatingSlug,
  normalizeRatingSummary,
  ratingRemoveSchema,
  ratingSaveSchema,
  type RatingRemoveInput,
  type RatingSaveInput,
} from "@/lib/validation/ratings";

export interface RatingActionResult {
  ok: boolean;
  requiresAuth?: boolean;
  error?: string;
  /** The member's stored rating, or null after removal. 0 is a valid rating. */
  score?: number | null;
  average?: number | null;
  count?: number;
}

interface DatabaseErrorLike {
  code?: string;
  message?: string;
}

function describeRatingError(error: DatabaseErrorLike): string {
  const message = (error.message ?? "").toLowerCase();
  if (
    error.code === "23514" ||
    message.includes("ratings_score_check") ||
    message.includes("ratings_target_check") ||
    message.includes("check constraint")
  ) {
    return "Ratings must be between 0 and 5 in half-star steps.";
  }
  if (
    error.code === "42501" ||
    error.code === "23503" ||
    message.includes("row-level security") ||
    message.includes("permission denied")
  ) {
    return "This title isn't available for rating right now. Only published titles can be rated.";
  }
  return "We couldn't save your rating right now. Please try again.";
}

function targetColumn(targetType: "film" | "series"): "film_id" | "series_id" {
  return targetType === "film" ? "film_id" : "series_id";
}

function revalidateRatings(targetType: "film" | "series", slug: string | null) {
  // Root layout revalidation invalidates public catalogue pages, search,
  // homepage rows, filmmaker profiles and watchlists consistently.
  revalidatePublicContent();
  revalidatePath("/", "layout");
  if (slug) revalidatePath(targetType === "film" ? `/films/${slug}` : `/series/${slug}`);
}

export async function setRatingAction(input: RatingSaveInput): Promise<RatingActionResult> {
  const parsed = ratingSaveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Choose a valid rating from 0 to 5 in half-star steps." };
  }

  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, requiresAuth: true, error: "Sign in to rate films and series." };

  const { targetType, targetId, score } = parsed.data;
  const supabase = await createClient();
  const column = targetColumn(targetType);

  // Update first, then insert + retry update on unique violation. This is
  // concurrency-safe with the database unique constraints without granting
  // table-wide UPDATE privileges (members may only change score).
  const { data: updatedRows, error: updateError } = await supabase
    .from("ratings")
    .update({ score })
    .eq("user_id", ctx.user.id)
    .eq(column, targetId)
    .select("id");

  let writeError: DatabaseErrorLike | null = updateError;
  const updatedExisting = !updateError && Array.isArray(updatedRows) && updatedRows.length > 0;

  if (!writeError && !updatedExisting) {
    const payload: {
      user_id: string;
      film_id: string | null;
      series_id: string | null;
      score: number;
    } =
      targetType === "film"
        ? { user_id: ctx.user.id, film_id: targetId, series_id: null, score }
        : { user_id: ctx.user.id, film_id: null, series_id: targetId, score };
    const { data: insertedRows, error: insertError } = await supabase
      .from("ratings")
      .insert(payload)
      .select("id");

    if (insertError) {
      if (insertError.code === "23505") {
        const { data: retriedRows, error: retryError } = await supabase
          .from("ratings")
          .update({ score })
          .eq("user_id", ctx.user.id)
          .eq(column, targetId)
          .select("id");
        if (retryError) {
          writeError = retryError;
        } else if (!Array.isArray(retriedRows) || retriedRows.length === 0) {
          writeError = { message: "Rating update did not apply." };
        }
      } else {
        writeError = insertError;
      }
    } else if (!Array.isArray(insertedRows) || insertedRows.length === 0) {
      writeError = { message: "Rating insert did not apply." };
    }
  }

  if (writeError) {
    return { ok: false, error: describeRatingError(writeError) };
  }

  const view = targetType === "film" ? "published_films" : "published_series";
  const { data: summaryRow } = await supabase
    .from(view)
    .select("slug, rating_average, rating_count")
    .eq("id", targetId)
    .maybeSingle();
  const summary = summaryRow as
    | { slug?: string | null; rating_average?: unknown; rating_count?: unknown }
    | null;
  const normalized = normalizeRatingSummary(summary?.rating_average, summary?.rating_count);
  const slug = normalizeRatingSlug(summary?.slug) ?? normalizeRatingSlug(parsed.data.slug);
  revalidateRatings(targetType, slug);

  return {
    ok: true,
    score,
    average: normalized.average,
    count: normalized.count,
  };
}

export async function removeRatingAction(input: RatingRemoveInput): Promise<RatingActionResult> {
  const parsed = ratingRemoveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid rating." };
  }

  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, requiresAuth: true, error: "Sign in to remove your rating." };

  const { targetType, targetId } = parsed.data;
  const supabase = await createClient();
  const column = targetColumn(targetType);

  const { error: deleteError } = await supabase
    .from("ratings")
    .delete()
    .eq("user_id", ctx.user.id)
    .eq(column, targetId);
  if (deleteError) {
    return { ok: false, error: describeRatingError(deleteError) };
  }

  const view = targetType === "film" ? "published_films" : "published_series";
  const { data: summaryRow } = await supabase
    .from(view)
    .select("slug, rating_average, rating_count")
    .eq("id", targetId)
    .maybeSingle();
  const summary = summaryRow as
    | { slug?: string | null; rating_average?: unknown; rating_count?: unknown }
    | null;
  const normalized = normalizeRatingSummary(summary?.rating_average, summary?.rating_count);
  const slug = normalizeRatingSlug(summary?.slug) ?? normalizeRatingSlug(parsed.data.slug);
  revalidateRatings(targetType, slug);

  return {
    ok: true,
    score: null,
    average: normalized.average,
    count: normalized.count,
  };
}

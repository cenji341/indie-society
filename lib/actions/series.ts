"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { canSubmitFilms } from "@/lib/permissions/roles";
import {
  episodeSchema,
  seasonSchema,
  seriesDraftSaveSchema,
  type EpisodeInput,
  type SeasonInput,
} from "@/lib/validation/series";
import { isOwnedMediaPath } from "@/lib/utils/storage";
import { revalidatePublicContent } from "@/lib/cache/public-content";
import type { ActionResult } from "@/types/domain";

export interface SeriesSaveResult {
  ok: boolean;
  seriesId?: string;
  seasonId?: string;
  episodeId?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

function zodFieldErrors(error: z.ZodError): Record<string, string[]> {
  const flat = z.flattenError(error) as { fieldErrors: Record<string, string[] | undefined> };
  const out: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(flat.fieldErrors)) {
    if (value && value.length > 0) out[key] = value;
  }
  return out;
}

function normalizeError(error: { message?: string; code?: string }, fallback: string): string {
  const message = (error.message ?? "").trim();
  if (error.code === "42501") {
    if (message === "authentication required") return "Your session has expired. Please sign in again.";
    console.error(JSON.stringify({ event: "series_action_permission_denied", operation: fallback, code: error.code }));
    return `${fallback} The server rejected this operation. If it persists, contact Indie Society support.`;
  }
  if (error.code === "23505") return "That season or episode number already exists.";
  if (
    message &&
    !message.toLowerCase().includes("row-level security") &&
    !message.toLowerCase().includes("duplicate key") &&
    !message.toLowerCase().includes("violates") &&
    message.length < 300
  ) {
    return message;
  }
  return fallback;
}

function revalidateSeries(seriesId?: string, slug?: string | null) {
  revalidatePublicContent();
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/films");
  revalidatePath("/dashboard/series");
  revalidatePath("/series");
  revalidatePath("/browse");
  revalidatePath("/");
  if (seriesId) revalidatePath(`/dashboard/series/${seriesId}`);
  if (slug) revalidatePath(`/series/${slug}`);
  revalidatePath("/", "layout");
}

const seriesDraftPayloadSchema = seriesDraftSaveSchema.extend({
  seriesId: z.uuid().optional(),
});

export async function saveSeriesDraftAction(input: unknown): Promise<SeriesSaveResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };
  if (!canSubmitFilms(ctx.profile.role)) return { ok: false, error: "Activate a filmmaker profile first." };
  const parsed = seriesDraftPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error) };
  }
  const data = parsed.data;
  for (const path of [data.posterPath, data.backdropPath].filter(Boolean)) {
    if (!isOwnedMediaPath(path, ctx.user.id)) return { ok: false, error: "Invalid artwork upload path." };
  }
  const supabase = await createClient();
  const requestedGenreIds = [data.primaryGenreId, ...data.additionalGenreIds].filter((id): id is string => Boolean(id));
  const genreIds = [...new Set(requestedGenreIds)];
  let validGenreIds = new Set<string>();
  if (genreIds.length > 0) {
    const { data: genreRows } = await supabase.from("genres").select("id").in("id", genreIds);
    validGenreIds = new Set(((genreRows ?? []) as Array<{ id: string }>).map((row) => row.id));
  }
  if (data.primaryGenreId && !validGenreIds.has(data.primaryGenreId)) {
    return { ok: false, error: "Choose a valid primary genre." };
  }

  const fields = {
    title: data.title,
    tagline: data.tagline || null,
    synopsis: data.synopsis || "",
    description: data.description || null,
    release_year: data.releaseYear ?? null,
    primary_genre_id: data.primaryGenreId && validGenreIds.has(data.primaryGenreId) ? data.primaryGenreId : null,
    country: data.country || null,
    language: data.language || null,
    production_company: data.productionCompany || null,
    official_website_url: data.officialWebsiteUrl || null,
    trailer_url: data.trailerUrl || null,
    poster_path: data.posterPath || null,
    backdrop_path: data.backdropPath || null,
  };
  let seriesId = data.seriesId;
  if (seriesId) {
    const { data: existing } = await supabase
      .from("series")
      .select("id, owner_id, moderation_status, slug")
      .eq("id", seriesId)
      .maybeSingle();
    if (!existing || existing.owner_id !== ctx.user.id) return { ok: false, error: "Series not found." };
    if (existing.moderation_status !== "draft" && existing.moderation_status !== "changes_requested") {
      return { ok: false, error: "Series details can only be edited while in draft or changes requested." };
    }
    const { error } = await supabase.from("series").update(fields).eq("id", seriesId).eq("owner_id", ctx.user.id);
    if (error) return { ok: false, error: normalizeError(error, "We couldn't save the series draft.") };
  } else {
    const { data: created, error } = await supabase
      .from("series")
      .insert({ owner_id: ctx.user.id, ...fields })
      .select("id")
      .single();
    if (error || !created) return { ok: false, error: normalizeError(error ?? {}, "We couldn't create the series draft.") };
    seriesId = created.id as string;
  }
  const { error: seriesGenresDeleteError } = await supabase.from("series_genres").delete().eq("series_id", seriesId);
  if (seriesGenresDeleteError) return { ok: false, seriesId, error: normalizeError(seriesGenresDeleteError, "We couldn't save series genres.") };
  const genreRowsToInsert = genreIds.filter((id) => validGenreIds.has(id)).map((genreId) => ({ series_id: seriesId, genre_id: genreId }));
  if (genreRowsToInsert.length > 0) {
    const { error } = await supabase.from("series_genres").insert(genreRowsToInsert);
    if (error) return { ok: false, seriesId, error: normalizeError(error, "We couldn't save genres.") };
  }
  const { error: seriesCreditsDeleteError } = await supabase.from("series_credits").delete().eq("series_id", seriesId);
  if (seriesCreditsDeleteError) return { ok: false, seriesId, error: normalizeError(seriesCreditsDeleteError, "We couldn't save series credits.") };
  const creators = data.creators.map((name) => name.trim()).filter(Boolean);
  if (creators.length > 0) {
    const { error } = await supabase.from("series_credits").insert(
      creators.map((person_name, index) => ({
        series_id: seriesId as string,
        person_name,
        credit_type: "director",
        display_order: index,
        profile_id: index === 0 ? ctx.user.id : null,
      })),
    );
    if (error) return { ok: false, seriesId, error: normalizeError(error, "We couldn't save series credits.") };
  }
  revalidateSeries(seriesId);
  return { ok: true, seriesId };
}

export async function deleteSeriesDraftAction(seriesId: string): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Sign in again." };
  const id = z.uuid().safeParse(seriesId);
  if (!id.success) return { ok: false, message: "Invalid series." };
  const supabase = await createClient();
  const { data: row } = await supabase.from("series").select("id, owner_id, moderation_status").eq("id", id.data).maybeSingle();
  if (!row || row.owner_id !== ctx.user.id) return { ok: false, message: "Series not found." };
  if (row.moderation_status !== "draft") return { ok: false, message: "Only draft series can be deleted." };
  const { error } = await supabase.from("series").delete().eq("id", id.data).eq("owner_id", ctx.user.id);
  if (error) return { ok: false, message: normalizeError(error, "We couldn't delete that draft.") };
  revalidateSeries(id.data);
  return { ok: true };
}

export async function saveSeasonAction(seriesId: string, input: SeasonInput): Promise<SeriesSaveResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Sign in again." };
  const sid = z.uuid().safeParse(seriesId);
  const parsed = seasonSchema.safeParse(input);
  if (!sid.success) return { ok: false, error: "Invalid series." };
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  if (parsed.data.artworkPath && !isOwnedMediaPath(parsed.data.artworkPath, ctx.user.id)) {
    return { ok: false, error: "Invalid artwork path." };
  }
  const supabase = await createClient();
  const { data: series } = await supabase.from("series").select("id, owner_id, moderation_status").eq("id", sid.data).maybeSingle();
  if (!series || series.owner_id !== ctx.user.id) return { ok: false, error: "Series not found." };
  const data = parsed.data;
  const fields = {
    season_number: data.seasonNumber,
    title: data.title || null,
    description: data.description || null,
    artwork_path: data.artworkPath || null,
  };
  if (data.id) {
    const { data: existing } = await supabase.from("series_seasons").select("id, series_id").eq("id", data.id).maybeSingle();
    if (!existing || existing.series_id !== sid.data) return { ok: false, error: "Season not found." };
    const { error } = await supabase.from("series_seasons").update(fields).eq("id", data.id);
    if (error) return { ok: false, error: normalizeError(error, "We couldn't save the season.") };
    revalidateSeries(sid.data);
    return { ok: true, seriesId: sid.data, seasonId: data.id };
  }
  const { data: upserted, error } = await supabase
    .from("series_seasons")
    .upsert({ series_id: sid.data, ...fields }, { onConflict: "series_id,season_number" })
    .select("id")
    .single();
  if (error || !upserted) return { ok: false, error: normalizeError(error ?? {}, "We couldn't save the season.") };
  revalidateSeries(sid.data);
  return { ok: true, seriesId: sid.data, seasonId: upserted.id as string };
}

export async function deleteSeasonAction(seriesId: string, seasonId: string): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Sign in again." };
  const supabase = await createClient();
  const { data: season } = await supabase
    .from("series_seasons")
    .select("id, series_id, series:series!inner(owner_id)")
    .eq("id", seasonId)
    .maybeSingle();
  type SeasonJoin = { id: string; series_id: string; series: { owner_id: string } | Array<{ owner_id: string }> | null };
  const row = season as unknown as SeasonJoin | null;
  const ownerId = Array.isArray(row?.series) ? row?.series[0]?.owner_id : row?.series?.owner_id;
  if (!row || row.series_id !== seriesId || ownerId !== ctx.user.id) return { ok: false, message: "Season not found." };
  const { data: nonDraft } = await supabase
    .from("series_episodes")
    .select("id")
    .eq("season_id", seasonId)
    .neq("moderation_status", "draft")
    .limit(1);
  if ((nonDraft ?? []).length > 0) return { ok: false, message: "Seasons with submitted episodes cannot be deleted." };
  const { error } = await supabase.from("series_seasons").delete().eq("id", seasonId);
  if (error) return { ok: false, message: normalizeError(error, "We couldn't delete that season.") };
  revalidateSeries(seriesId);
  return { ok: true };
}

export async function saveEpisodeDraftAction(seriesId: string, input: EpisodeInput): Promise<SeriesSaveResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Sign in again." };
  const sid = z.uuid().safeParse(seriesId);
  const parsed = episodeSchema.safeParse(input);
  if (!sid.success) return { ok: false, error: "Invalid series." };
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  const data = parsed.data;
  if (data.thumbnailPath && !isOwnedMediaPath(data.thumbnailPath, ctx.user.id)) {
    return { ok: false, error: "Invalid thumbnail path." };
  }
  const supabase = await createClient();
  const { data: series } = await supabase.from("series").select("id, owner_id").eq("id", sid.data).maybeSingle();
  if (!series || series.owner_id !== ctx.user.id) return { ok: false, error: "Series not found." };

  // Existing episode relationships are immutable in the database. Resolve the
  // saved episode first, before creating or changing anything in another season.
  const episodeIdToEdit = data.id;
  let currentSeasonId: string | undefined;
  if (episodeIdToEdit) {
    const { data: existing, error } = await supabase
      .from("series_episodes")
      .select("id, series_id, season_id, moderation_status")
      .eq("id", episodeIdToEdit)
      .maybeSingle();
    if (error) return { ok: false, error: normalizeError(error, "We couldn't load the episode draft.") };
    if (!existing || existing.series_id !== sid.data) return { ok: false, error: "Episode not found." };
    if (existing.moderation_status !== "draft" && existing.moderation_status !== "changes_requested") {
      return { ok: false, error: "This episode can no longer be edited directly." };
    }
    currentSeasonId = existing.season_id as string;
    if (data.seasonId && data.seasonId !== currentSeasonId) {
      return { ok: false, error: "A saved episode cannot be moved to another season. Choose its original season." };
    }
  }

  let seasonId = data.seasonId ?? currentSeasonId;
  if (seasonId) {
    const { data: season } = await supabase.from("series_seasons").select("id, series_id, season_number").eq("id", seasonId).maybeSingle();
    if (!season || season.series_id !== sid.data) return { ok: false, error: "Season not found." };
    if (season.season_number !== data.seasonNumber) {
      return { ok: false, error: "The selected season does not match this episode. Choose the correct season." };
    }
  } else {
    const { data: existingSeason } = await supabase
      .from("series_seasons")
      .select("id")
      .eq("series_id", sid.data)
      .eq("season_number", data.seasonNumber)
      .maybeSingle();
    if (existingSeason?.id) {
      seasonId = existingSeason.id as string;
    } else {
      const { data: newSeason, error } = await supabase
        .from("series_seasons")
        .insert({ series_id: sid.data, season_number: data.seasonNumber, title: null, description: null })
        .select("id")
        .single();
      if (error || !newSeason) return { ok: false, error: normalizeError(error ?? {}, "We couldn't create the season.") };
      seasonId = newSeason.id as string;
    }
  }

  const fields = {
    episode_number: data.episodeNumber,
    title: data.title,
    synopsis: data.synopsis,
    runtime_minutes: data.runtimeMinutes,
    release_date: data.releaseDate || null,
    thumbnail_path: data.thumbnailPath || null,
    viewing_url: data.viewingUrl || null,
    rights_declarations: data.rights,
    ai_visual_use: data.aiVisualUse || null,
    ai_visual_use_explanation:
      data.aiVisualUse === "minor_supporting" || data.aiVisualUse === "substantial"
        ? data.aiVisualUseExplanation || null
        : null,
  };
  let episodeId = data.id;
  if (episodeId) {
    // The authenticated role has UPDATE privileges only on editable columns.
    // Including season_id (even unchanged) raises SQLSTATE 42501.
    const { data: updated, error } = await supabase.from("series_episodes")
      .update(fields).eq("id", episodeId).eq("series_id", sid.data).select("id").maybeSingle();
    if (error) return { ok: false, error: normalizeError(error, "We couldn't save the episode draft.") };
    if (!updated) return { ok: false, error: "This episode is no longer editable. Reopen your project to check its status." };
  } else {
    const { data: created, error } = await supabase
      .from("series_episodes")
      .insert({ series_id: sid.data, season_id: seasonId, ...fields })
      .select("id")
      .single();
    if (error || !created) return { ok: false, error: normalizeError(error ?? {}, "We couldn't create the episode draft.") };
    episodeId = created.id as string;
  }

  const { error: episodeCreditsDeleteError } = await supabase.from("episode_credits").delete().eq("episode_id", episodeId);
  if (episodeCreditsDeleteError) return { ok: false, seriesId: sid.data, seasonId, episodeId, error: normalizeError(episodeCreditsDeleteError, "We couldn't save episode credits.") };
  const creditRows: Array<{ person_name: string; credit_type: string; display_order: number }> = [];
  const push = (names: string[], type: string) => {
    names.map((n) => n.trim()).filter(Boolean).forEach((person_name, index) =>
      creditRows.push({ person_name, credit_type: type, display_order: index }),
    );
  };
  push(data.directors, "director");
  push(data.writers, "writer");
  push(data.producers, "producer");
  push(data.cast, "cast");
  if (creditRows.length > 0) {
    const { error } = await supabase.from("episode_credits").insert(
      creditRows.map((row, index) => ({
        episode_id: episodeId as string,
        person_name: row.person_name,
        credit_type: row.credit_type,
        display_order: Number.isFinite(index) ? row.display_order : index,
        profile_id: row.credit_type === "director" && row.display_order === 0 ? ctx.user.id : null,
      })),
    );
    if (error) return { ok: false, seriesId: sid.data, seasonId, episodeId, error: normalizeError(error, "We couldn't save episode credits.") };
  }
  revalidateSeries(sid.data);
  return { ok: true, seriesId: sid.data, seasonId, episodeId };
}

export async function deleteEpisodeDraftAction(episodeId: string): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Sign in again." };
  const id = z.uuid().safeParse(episodeId);
  if (!id.success) return { ok: false, message: "Invalid episode." };
  const supabase = await createClient();
  const { data: row } = await supabase
    .from("series_episodes")
    .select("id, series_id, moderation_status, series:series!inner(owner_id)")
    .eq("id", id.data)
    .maybeSingle();
  type Row = { id: string; series_id: string; moderation_status: string; series: { owner_id: string } | Array<{ owner_id: string }> | null };
  const episode = row as unknown as Row | null;
  const ownerId = Array.isArray(episode?.series) ? episode?.series[0]?.owner_id : episode?.series?.owner_id;
  if (!episode || ownerId !== ctx.user.id) return { ok: false, message: "Episode not found." };
  if (episode.moderation_status !== "draft") return { ok: false, message: "Only draft episodes can be deleted." };
  const { error } = await supabase.from("series_episodes").delete().eq("id", id.data);
  if (error) return { ok: false, message: normalizeError(error, "We couldn't delete that draft.") };
  revalidateSeries(episode.series_id);
  return { ok: true };
}

export async function submitSeriesForReviewAction(seriesId: string): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Your session has expired. Please sign in again." };
  const id = z.uuid().safeParse(seriesId);
  if (!id.success) return { ok: false, message: "Invalid series." };
  const supabase = await createClient();
  const { data: seriesRow } = await supabase
    .from("series")
    .select("id, owner_id, moderation_status")
    .eq("id", id.data)
    .maybeSingle();
  if (!seriesRow || seriesRow.owner_id !== ctx.user.id) return { ok: false, message: "Series not found." };
  if (seriesRow.moderation_status === "pending_review") return { ok: true };
  const { error } = await supabase.rpc("submit_series_for_review", {
    p_series_id: id.data,
    p_guidelines_confirmed: true,
  });
  if (error) return { ok: false, message: normalizeError(error, "We couldn't submit your series right now.") };
  revalidateSeries(id.data);
  revalidatePath("/admin");
  revalidatePath("/admin/series");
  return { ok: true };
}

export async function submitEpisodeForReviewAction(episodeId: string): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Your session has expired. Please sign in again." };
  const id = z.uuid().safeParse(episodeId);
  if (!id.success) return { ok: false, message: "Invalid episode." };
  const supabase = await createClient();
  const { data: episodeRow } = await supabase
    .from("series_episodes")
    .select("id, moderation_status, series:series!inner(owner_id)")
    .eq("id", id.data)
    .maybeSingle();
  type EpisodeJoin = {
    id: string;
    moderation_status: string;
    series: { owner_id: string } | Array<{ owner_id: string }> | null;
  };
  const episode = episodeRow as unknown as EpisodeJoin | null;
  const ownerId = Array.isArray(episode?.series) ? episode?.series[0]?.owner_id : episode?.series?.owner_id;
  if (!episode || ownerId !== ctx.user.id) return { ok: false, message: "Episode not found." };
  if (episode.moderation_status === "pending_review") return { ok: true };
  const { error } = await supabase.rpc("submit_episode_for_review", {
    p_episode_id: id.data,
    p_guidelines_confirmed: true,
  });
  if (error) return { ok: false, message: normalizeError(error, "We couldn't submit this episode right now.") };
  revalidateSeries();
  revalidatePath("/admin");
  revalidatePath("/admin/series");
  return { ok: true };
}

export async function saveSeriesFromWizardAction(payload: {
  seriesId?: string;
  details: unknown;
  seasons: SeasonInput[];
  episodes: EpisodeInput[];
}): Promise<SeriesSaveResult> {
  const rawDetails =
    typeof payload.details === "object" && payload.details
      ? (payload.details as Record<string, unknown>)
      : {};
  const rawCreators = rawDetails.creators;
  const creators = Array.isArray(rawCreators)
    ? rawCreators
    : typeof rawCreators === "string"
      ? rawCreators.split(",").map((name) => name.trim()).filter(Boolean)
      : [];
  const saved = await saveSeriesDraftAction({ ...rawDetails, creators, seriesId: payload.seriesId });
  if (!saved.ok || !saved.seriesId) return saved;
  const seriesId = saved.seriesId;
  for (const season of payload.seasons ?? []) {
    const result = await saveSeasonAction(seriesId, { ...season, id: season.id });
    if (!result.ok) return { ...result, seriesId };
  }
  for (const episode of payload.episodes ?? []) {
    if (!episode.title.trim()) continue;
    const result = await saveEpisodeDraftAction(seriesId, episode);
    if (!result.ok) return { ...result, seriesId };
  }
  return { ok: true, seriesId };
}

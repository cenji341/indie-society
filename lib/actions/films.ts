"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { canSubmitFilms } from "@/lib/permissions/roles";
import {
  basicInfoSchema,
  buildCreditRows,
  creativeProcessNotesSchema,
  creditsSchema,
  declarationsSchema,
  FILM_LIMITS,
  revisionSubmissionSchema,
} from "@/lib/validation/film";
import {
  detectRevisionMaterialChanges,
  extractDocumentedDisclosure,
  normalizeAiExplanation,
} from "@/lib/policy/revision-disclosure";
import { optionalHttpsUrlSchema, optionalTrailerUrlSchema } from "@/lib/validation/urls";
import { isOwnedMediaPath } from "@/lib/utils/storage";
import { revalidatePublicContent } from "@/lib/cache/public-content";
import type { ActionResult, FilmRow } from "@/types/domain";
import type { CreditsInput, DeclarationsInput, MediaInput } from "@/lib/validation/film";

export interface DraftPayload {
  filmId?: string;
  title: string;
  tagline: string;
  synopsis: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  primaryGenreId: string | null;
  additionalGenreIds: string[];
  country: string;
  language: string;
  credits: CreditsInput;
  productionCompany: string;
  releaseInfo: string;
  posterPath: string;
  stills: Array<{ storagePath: string; altText: string }>;
  trailerUrl: string;
  viewingUrl: string;
  officialWebsiteUrl: string;
  declarations: DeclarationsInput;
  /** Optional creative-process notes shared with moderators (never public). */
  creativeProcessNotes: string;
}

export interface SaveDraftResult {
  ok: boolean;
  filmId?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

const currentMaxYear = new Date().getFullYear() + 2;

const draftPayloadSchema = z.object({
  filmId: z.uuid().optional(),
  title: z.string().trim().min(1, "A film title is required").max(150, "Title must be 150 characters or fewer"),
  tagline: z.string().trim().max(200, "Tagline must be 200 characters or fewer"),
  synopsis: z.string().trim().max(5000, "Synopsis must be 5000 characters or fewer"),
  releaseYear: z
    .number()
    .int()
    .min(1888)
    .refine((year) => year <= currentMaxYear, "Release year is too far in the future")
    .nullable(),
  runtimeMinutes: z.number().int().min(1).max(600).nullable(),
  primaryGenreId: z.uuid().nullable(),
  additionalGenreIds: z.array(z.uuid()).max(4),
  country: z.string().trim().max(80),
  language: z.string().trim().max(80),
  credits: creditsSchema,
  productionCompany: z.string().trim().max(150),
  releaseInfo: z.string().trim().max(500),
  posterPath: z
    .string()
    .trim()
    .max(300)
    .refine((path) => path === "" || (!path.includes("..") && !path.startsWith("/")), "Invalid poster path"),
  stills: z
    .array(
      z.object({
        storagePath: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .refine((path) => !path.includes("..") && !path.startsWith("/"), "Invalid media path"),
        altText: z.string().trim().max(200),
      }),
    )
    .max(8),
  trailerUrl: optionalTrailerUrlSchema,
  viewingUrl: optionalHttpsUrlSchema(),
  officialWebsiteUrl: optionalHttpsUrlSchema(),
  declarations: declarationsSchema,
  creativeProcessNotes: creativeProcessNotesSchema.default(""),
});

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
  if (error.code === "42501") return "You don't have permission to do that.";
  if (error.code === "23505") return "That change conflicts with an existing record. Please try again.";
  // User-facing messages raised deliberately by our database functions.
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

function revalidateFilmPaths(filmId: string, slug?: string | null) {
  revalidatePublicContent();
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/films");
  revalidatePath(`/dashboard/films/${filmId}`);
  revalidatePath(`/submit/${filmId}`);
  revalidatePath("/films");
  if (slug) revalidatePath(`/films/${slug}`);
  revalidatePath("/", "layout");
}

async function removeUnreferencedMedia(
  paths: string[],
  userId: string,
  referenced: Set<string>,
): Promise<void> {
  const removable = [...new Set(paths)].filter(
    (path) => path && isOwnedMediaPath(path, userId) && !referenced.has(path),
  );
  if (removable.length === 0) return;
  try {
    const supabase = await createClient();
    await supabase.storage.from("submission-media").remove(removable);
  } catch {
    // Best-effort cleanup only; unreferenced objects are not publicly accessible.
  }
}

/* -------------------------------------------------------------------------- */
/* Save draft (new submission, draft edit, changes-requested edit)            */
/* -------------------------------------------------------------------------- */

export async function saveFilmDraftAction(payload: DraftPayload): Promise<SaveDraftResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };
  if (!canSubmitFilms(ctx.profile.role)) {
    return { ok: false, error: "Activate a filmmaker profile before creating a submission." };
  }

  const parsed = draftPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error) };
  }
  const data = parsed.data;
  const uid = ctx.user.id;

  // Media must live inside the uploader's own folder with an allowed image extension.
  if (data.posterPath && !isOwnedMediaPath(data.posterPath, uid)) {
    return { ok: false, error: "The poster upload is not valid. Please upload it again." };
  }
  for (const still of data.stills) {
    if (!isOwnedMediaPath(still.storagePath, uid)) {
      return { ok: false, error: "One of the still uploads is not valid. Please upload it again." };
    }
  }

  const supabase = await createClient();
  const genreIds = [...new Set([data.primaryGenreId, ...data.additionalGenreIds].filter((id): id is string => Boolean(id)))];
  let validGenreIds: string[] = [];
  if (genreIds.length > 0) {
    const { data: genreRows } = await supabase.from("genres").select("id").in("id", genreIds);
    validGenreIds = ((genreRows ?? []) as Array<{ id: string }>).map((row) => row.id);
  }

  const filmFields = {
    title: data.title,
    tagline: data.tagline || null,
    synopsis: data.synopsis,
    release_year: data.releaseYear,
    runtime_minutes: data.runtimeMinutes,
    primary_genre_id: data.primaryGenreId && validGenreIds.includes(data.primaryGenreId) ? data.primaryGenreId : null,
    country: data.country || null,
    language: data.language || null,
    production_company: data.productionCompany || null,
    release_info: data.releaseInfo || null,
    poster_path: data.posterPath || null,
    trailer_url: data.trailerUrl || null,
    viewing_url: data.viewingUrl || null,
    official_website_url: data.officialWebsiteUrl || null,
    is_original_work: data.declarations.isOriginalWork,
    has_artwork_permission: data.declarations.hasArtworkPermission,
    is_publicly_available: data.declarations.isPubliclyAvailable,
    has_mature_content: data.declarations.hasMatureContent,
    has_graphic_violence: data.declarations.hasGraphicViolence,
    has_sensitive_subject: data.declarations.hasSensitiveSubject,
    // Human-Created Film Policy disclosure. The policy version and confirmation
    // timestamp are written by database triggers — never supplied by the client.
    ai_visual_use: data.declarations.aiVisualUse || null,
    ai_visual_use_explanation:
      data.declarations.aiVisualUse === "minor_supporting" || data.declarations.aiVisualUse === "substantial"
        ? data.declarations.aiVisualUseExplanation || null
        : null,
    creative_process_notes: data.creativeProcessNotes || null,
  };

  let filmId = data.filmId;
  let previous: Pick<FilmRow, "id" | "moderation_status" | "poster_path" | "slug"> | null = null;
  let previousMediaPaths: string[] = [];

  if (filmId) {
    const { data: existing } = await supabase
      .from("films")
      .select("id, owner_id, moderation_status, poster_path, slug")
      .eq("id", filmId)
      .maybeSingle();
    const film = existing as unknown as Pick<FilmRow, "id" | "owner_id" | "moderation_status" | "poster_path" | "slug"> | null;
    if (!film || film.owner_id !== uid) return { ok: false, error: "Submission not found." };
    if (film.moderation_status !== "draft" && film.moderation_status !== "changes_requested") {
      return { ok: false, error: "This submission can no longer be edited directly. Propose a revision instead." };
    }
    previous = film;

    const { data: oldMedia } = await supabase.from("film_media").select("storage_path").eq("film_id", filmId);
    previousMediaPaths = ((oldMedia ?? []) as Array<{ storage_path: string }>).map((row) => row.storage_path);

    const { error } = await supabase.from("films").update(filmFields).eq("id", filmId).eq("owner_id", uid);
    if (error) return { ok: false, error: normalizeError(error, "We couldn't save your draft right now. Please try again.") };
  } else {
    const { data: created, error } = await supabase
      .from("films")
      .insert({ owner_id: uid, ...filmFields })
      .select("id")
      .single();
    if (error || !created) {
      return { ok: false, error: normalizeError(error ?? {}, "We couldn't start your submission right now. Please try again.") };
    }
    filmId = (created as { id: string }).id;
  }

  const id = filmId;

  // Replace genres.
  await supabase.from("film_genres").delete().eq("film_id", id);
  if (validGenreIds.length > 0) {
    const { error: genreError } = await supabase
      .from("film_genres")
      .insert(validGenreIds.map((genreId) => ({ film_id: id, genre_id: genreId })));
    if (genreError) return { ok: false, filmId: id, error: "We couldn't save the genres for this draft. Please try again." };
  }

  // Replace credits.
  await supabase.from("credits").delete().eq("film_id", id);
  const creditRows = buildCreditRows({ ...data.credits, productionCompany: data.productionCompany });
  if (creditRows.length > 0) {
    const { error: creditError } = await supabase.from("credits").insert(
      creditRows.map((row) => ({
        film_id: id,
        person_name: row.person_name,
        credit_type: row.credit_type,
        display_order: row.display_order,
        profile_id: row.credit_type === "director" ? uid : null,
      })),
    );
    if (creditError) return { ok: false, filmId: id, error: "We couldn't save the credits for this draft. Please try again." };
  }

  // Replace stills.
  await supabase.from("film_media").delete().eq("film_id", id);
  if (data.stills.length > 0) {
    const { error: mediaError } = await supabase.from("film_media").insert(
      data.stills.map((still, index) => ({
        film_id: id,
        storage_path: still.storagePath,
        media_type: "still",
        alt_text: still.altText || null,
        display_order: index,
      })),
    );
    if (mediaError) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "save_draft_stills_failed",
          code: mediaError.code ?? null,
          message: mediaError.message ?? null,
          details: mediaError.details ?? null,
          hint: mediaError.hint ?? null,
        }),
      );
      return { ok: false, filmId: id, error: "We couldn't save the stills for this draft. Please try again." };
    }
  }

  // Clean up objects that were removed from the draft (and are not referenced elsewhere).
  const referenced = new Set<string>();
  if (data.posterPath) referenced.add(data.posterPath);
  for (const still of data.stills) referenced.add(still.storagePath);
  if (id) {
    const { data: pendingRev } = await supabase
      .from("film_revisions")
      .select("proposed_data")
      .eq("film_id", id)
      .eq("status", "pending")
      .maybeSingle();
    const proposed = pendingRev?.proposed_data as Record<string, unknown> | undefined;
    if (proposed) {
      if (typeof proposed.poster_path === "string") referenced.add(proposed.poster_path);
      if (Array.isArray(proposed.media)) {
        for (const entry of proposed.media) {
          const record = entry as Record<string, unknown>;
          if (typeof record.storage_path === "string") referenced.add(record.storage_path);
        }
      }
    }
  }
  const stalePaths: string[] = [];
  if (previous?.poster_path) stalePaths.push(previous.poster_path);
  stalePaths.push(...previousMediaPaths);
  await removeUnreferencedMedia(stalePaths, uid, referenced);

  revalidateFilmPaths(id, previous?.slug ?? null);
  return { ok: true, filmId: id };
}

/* -------------------------------------------------------------------------- */
/* Submit a draft / resubmit after changes requested                          */
/* -------------------------------------------------------------------------- */

export async function submitFilmForReviewAction(filmId: string): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Your session has expired. Please sign in again." };
  const id = z.uuid().safeParse(filmId);
  if (!id.success) return { ok: false, message: "Invalid submission." };

  const supabase = await createClient();
  const { data: filmRow } = await supabase
    .from("films")
    .select("id, owner_id, moderation_status, slug, title")
    .eq("id", id.data)
    .maybeSingle();
  const film = filmRow as unknown as Pick<FilmRow, "id" | "owner_id" | "moderation_status" | "slug" | "title"> | null;
  if (!film || film.owner_id !== ctx.user.id) return { ok: false, message: "Submission not found." };
  // Idempotent retry: a double-click/network retry after the first request
  // already submitted this draft must not surface an error or duplicate alerts.
  if (film.moderation_status === "pending_review") return { ok: true };
  if (film.moderation_status !== "draft" && film.moderation_status !== "changes_requested") {
    return { ok: false, message: "This submission cannot be submitted in its current state." };
  }

  const { error } = await supabase.rpc("submit_film_for_review", {
    p_film_id: id.data,
    p_guidelines_confirmed: true,
  });
  if (error) return { ok: false, message: normalizeError(error, "We couldn't submit your film right now. Please try again.") };

  revalidateFilmPaths(id.data, film.slug);
  revalidatePath("/admin");
  revalidatePath("/admin/submissions");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Delete a draft                                                             */
/* -------------------------------------------------------------------------- */

export async function deleteDraftAction(filmId: string): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Your session has expired. Please sign in again." };
  const id = z.uuid().safeParse(filmId);
  if (!id.success) return { ok: false, message: "Invalid draft." };

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("films")
    .select("id, owner_id, moderation_status, poster_path")
    .eq("id", id.data)
    .maybeSingle();
  const film = row as unknown as Pick<FilmRow, "id" | "owner_id" | "moderation_status" | "poster_path"> | null;
  if (!film || film.owner_id !== ctx.user.id) return { ok: false, message: "Draft not found." };
  if (film.moderation_status !== "draft") {
    return { ok: false, message: "Only drafts can be deleted. Submitted films stay on record." };
  }

  const { data: mediaRows } = await supabase.from("film_media").select("storage_path").eq("film_id", id.data);
  const paths = [
    ...(film.poster_path ? [film.poster_path] : []),
    ...((mediaRows ?? []) as Array<{ storage_path: string }>).map((m) => m.storage_path),
  ];

  const { error } = await supabase.from("films").delete().eq("id", id.data).eq("owner_id", ctx.user.id);
  if (error) return { ok: false, message: "We couldn't delete that draft right now. Please try again." };

  await removeUnreferencedMedia(paths, ctx.user.id, new Set());
  revalidateFilmPaths(id.data, null);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Revisions for approved films                                               */
/* -------------------------------------------------------------------------- */

export interface RevisionSubmitPayload {
  filmId: string;
  basic: z.infer<typeof basicInfoSchema>;
  credits: CreditsInput;
  media: MediaInput;
  declarations: DeclarationsInput;
  productionCompany: string;
  releaseInfo: string;
  creativeProcessNotes: string;
  guidelinesAccepted: boolean;
  /** Required only when the revision changes AI/rights/ownership or the original disclosure is missing. */
  aiDisclosureConfirmed?: boolean;
}

export async function submitRevisionAction(payload: RevisionSubmitPayload): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Your session has expired. Please sign in again." };

  const filmIdParsed = z.uuid().safeParse(payload.filmId);
  if (!filmIdParsed.success) return { ok: false, message: "Invalid film." };

  const parsed = revisionSubmissionSchema.safeParse({
    basic: payload.basic,
    credits: payload.credits,
    media: payload.media,
    declarations: payload.declarations,
    creativeProcessNotes: payload.creativeProcessNotes ?? "",
    guidelinesAccepted: payload.guidelinesAccepted === true,
  });
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, message: first?.message ?? "Please complete all required fields before submitting." };
  }
  if (payload.productionCompany.trim().length > 150) return { ok: false, message: "Production company must be 150 characters or fewer." };
  if (payload.releaseInfo.trim().length > 500) return { ok: false, message: "Release information must be 500 characters or fewer." };

  const uid = ctx.user.id;
  const { basic, credits, media, declarations, creativeProcessNotes } = parsed.data;
  if (!isOwnedMediaPath(media.posterPath, uid)) return { ok: false, message: "The poster upload is not valid. Please upload it again." };
  for (const still of media.stills) {
    if (!isOwnedMediaPath(still.storagePath, uid)) return { ok: false, message: "One of the still uploads is not valid. Please upload it again." };
  }

  const supabase = await createClient();
  const { data: filmRow } = await supabase
    .from("films")
    .select(
      "id, owner_id, moderation_status, slug, ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at, no_ai_visuals_confirmed, no_ai_policy_version, no_ai_confirmed_at, is_original_work, has_artwork_permission, guidelines_accepted_at",
    )
    .eq("id", filmIdParsed.data)
    .maybeSingle();
  const film = filmRow as unknown as Pick<
    FilmRow,
    | "id"
    | "owner_id"
    | "moderation_status"
    | "slug"
    | "ai_visual_use"
    | "ai_visual_use_explanation"
    | "ai_policy_version"
    | "ai_confirmed_at"
    | "no_ai_visuals_confirmed"
    | "no_ai_policy_version"
    | "no_ai_confirmed_at"
    | "is_original_work"
    | "has_artwork_permission"
    | "guidelines_accepted_at"
  > | null;
  if (!film || film.owner_id !== uid) return { ok: false, message: "Film not found." };
  if (film.moderation_status !== "approved") {
    return { ok: false, message: "Only approved films accept revision proposals. Edit your draft or submission instead." };
  }

  const originalDisclosure = extractDocumentedDisclosure(film);
  const policyProposal = {
    ai_visual_use: declarations.aiVisualUse || null,
    ai_visual_use_explanation: declarations.aiVisualUseExplanation,
    is_original_work: declarations.isOriginalWork,
    has_artwork_permission: declarations.hasArtworkPermission,
  };
  const materialChanges = detectRevisionMaterialChanges(film, policyProposal);
  const needsUpdatedDisclosure =
    !originalDisclosure ||
    materialChanges.aiDisclosureChanged ||
    materialChanges.rightsChanged ||
    materialChanges.ownershipChanged;

  if (needsUpdatedDisclosure) {
    if (!declarations.aiVisualUse) {
      return {
        ok: false,
        message: originalDisclosure
          ? "Choose and confirm an updated Human-Created Film Policy disclosure for these changes."
          : "This film has no documented original Human-Created Film Policy disclosure on record. Complete and confirm the disclosure before submitting this revision.",
      };
    }
    if (payload.aiDisclosureConfirmed !== true) {
      return {
        ok: false,
        message: "Confirm the updated Human-Created Film Policy disclosure before submitting this revision.",
      };
    }
  }
  if (!film.guidelines_accepted_at && parsed.data.guidelinesAccepted !== true) {
    return {
      ok: false,
      message: "Confirm that you have read and agree to the submission guidelines before submitting this revision.",
    };
  }

  const genreIds = [...new Set([basic.primaryGenreId, ...basic.additionalGenreIds])];
  const { data: genreRows } = await supabase.from("genres").select("id").in("id", genreIds);
  const validIds = new Set(((genreRows ?? []) as Array<{ id: string }>).map((row) => row.id));
  if (!validIds.has(basic.primaryGenreId)) return { ok: false, message: "Choose a valid primary genre." };

  const effectiveAiVisualUse = needsUpdatedDisclosure
    ? declarations.aiVisualUse
    : (originalDisclosure?.use ?? declarations.aiVisualUse);
  const effectiveAiExplanation = needsUpdatedDisclosure
    ? normalizeAiExplanation(effectiveAiVisualUse, declarations.aiVisualUseExplanation)
    : (originalDisclosure?.explanation ?? "");

  const proposedData = {
    title: basic.title,
    tagline: basic.tagline,
    synopsis: basic.synopsis,
    release_year: basic.releaseYear,
    runtime_minutes: basic.runtimeMinutes,
    primary_genre_id: basic.primaryGenreId,
    genre_ids: genreIds.filter((id) => validIds.has(id)),
    country: basic.country,
    language: basic.language,
    production_company: payload.productionCompany.trim(),
    release_info: payload.releaseInfo.trim(),
    creative_process_notes: creativeProcessNotes.trim().slice(0, FILM_LIMITS.creativeProcessNotesMax),
    trailer_url: media.trailerUrl,
    viewing_url: media.viewingUrl,
    official_website_url: media.officialWebsiteUrl,
    poster_path: media.posterPath,
    credits: buildCreditRows(credits),
    media: media.stills.map((still, index) => ({
      storage_path: still.storagePath,
      alt_text: still.altText,
      display_order: index,
    })),
    is_original_work: declarations.isOriginalWork,
    has_artwork_permission: declarations.hasArtworkPermission,
    is_publicly_available: declarations.isPubliclyAvailable,
    has_mature_content: declarations.hasMatureContent,
    has_graphic_violence: declarations.hasGraphicViolence,
    has_sensitive_subject: declarations.hasSensitiveSubject,
    // Ordinary revisions inherit the approved film's documented disclosure; the
    // database trigger copies the original policy version and confirmation
    // timestamp. Material changes carry an explicit current-disclosure confirmation.
    ai_visual_use: effectiveAiVisualUse,
    ai_visual_use_explanation: effectiveAiExplanation,
    ...(needsUpdatedDisclosure ? { ai_disclosure_confirmed: true } : {}),
  };

  const { data: existingRev } = await supabase
    .from("film_revisions")
    .select("id")
    .eq("film_id", film.id)
    .eq("status", "pending")
    .eq("submitted_by", uid)
    .maybeSingle();

  if (existingRev) {
    const { error } = await supabase
      .from("film_revisions")
      .update({ proposed_data: proposedData })
      .eq("id", (existingRev as { id: string }).id)
      .eq("submitted_by", uid)
      .eq("status", "pending");
    if (error) return { ok: false, message: normalizeError(error, "We couldn't save your proposed changes right now. Please try again.") };
  } else {
    const { error } = await supabase.from("film_revisions").insert({
      film_id: film.id,
      proposed_data: proposedData,
      submitted_by: uid,
    });
    if (error) {
      if (error.code === "23505") {
        return { ok: false, message: "There is already a pending proposal for this film. Refresh the page and try again." };
      }
      return { ok: false, message: normalizeError(error, "We couldn't save your proposed changes right now. Please try again.") };
    }
  }

  revalidateFilmPaths(film.id, film.slug);
  revalidatePath("/admin");
  revalidatePath("/admin/submissions");
  revalidatePath(`/admin/submissions/${film.id}`);
  return { ok: true };
}

export async function withdrawRevisionAction(revisionId: string): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Your session has expired. Please sign in again." };
  const id = z.uuid().safeParse(revisionId);
  if (!id.success) return { ok: false, message: "Invalid revision." };

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("film_revisions")
    .select("id, film_id, submitted_by, status")
    .eq("id", id.data)
    .maybeSingle();
  const rev = row as unknown as { id: string; film_id: string; submitted_by: string; status: string } | null;
  if (!rev || rev.submitted_by !== ctx.user.id || rev.status !== "pending") {
    return { ok: false, message: "That proposal is no longer pending." };
  }

  const { error } = await supabase
    .from("film_revisions")
    .delete()
    .eq("id", id.data)
    .eq("submitted_by", ctx.user.id)
    .eq("status", "pending");
  if (error) return { ok: false, message: "We couldn't withdraw that proposal right now. Please try again." };

  revalidateFilmPaths(rev.film_id, null);
  revalidatePath(`/admin/submissions/${rev.film_id}`);
  return { ok: true };
}

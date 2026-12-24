"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { canAdminister } from "@/lib/permissions/roles";
import {
  CURATED_LIMITS,
  curatedFilmFormSchema,
  parseFilmCredits,
  parseStillSourcesJson,
} from "@/lib/validation/curated";
import { extensionOf } from "@/lib/utils/storage";
import { detectImageMime, expectedImageMimeForPath } from "@/lib/utils/image";
import { MAX_IMAGE_BYTES } from "@/lib/utils/storage";
import { revalidatePublicContent } from "@/lib/cache/public-content";

export interface CuratedFormState {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  filmId?: string;
}

function fieldErrors(error: z.ZodError): Record<string, string[]> {
  const flat = z.flattenError(error) as { fieldErrors: Record<string, string[] | undefined> };
  const out: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(flat.fieldErrors)) {
    if (value && value.length > 0) out[key] = value;
  }
  return out;
}

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function allowedImage(
  file: File,
): Promise<{ ok: true; ext: string; contentType: string; bytes: ArrayBuffer } | { ok: false; error: string }> {
  const ext = extensionOf(file.name);
  const limit = Math.min(CURATED_LIMITS.maxFileBytes, MAX_IMAGE_BYTES);
  if (!["jpg", "jpeg", "png", "webp"].includes(ext)) {
    return { ok: false, error: "Images must be JPG, PNG or WebP." };
  }
  if (file.size > limit) return { ok: false, error: "Each image must be 10 MB or smaller." };
  if (file.size < 1) return { ok: false, error: "The uploaded image was empty." };
  const bytes = await file.arrayBuffer();
  const detected = detectImageMime(new Uint8Array(bytes.slice(0, 16)));
  const expected = expectedImageMimeForPath(`file.${ext}`);
  if (!detected || !expected || detected !== expected) {
    return { ok: false, error: "The file contents are not a valid JPG, PNG or WebP image." };
  }
  return { ok: true, ext: ext === "jpeg" ? "jpg" : ext, contentType: detected, bytes };
}

export async function saveCuratedFilmAction(
  _prev: CuratedFormState,
  formData: FormData,
): Promise<CuratedFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };
  if (!canAdminister(ctx.profile.role)) return { error: "Administrator access required." };

  const genreIds = Array.from(
    new Set(
      formData
        .getAll("genreIds")
        .map((value) => String(value))
        .filter((value) => /^[0-9a-f-]{36}$/i.test(value)),
    ),
  );

  const parsed = curatedFilmFormSchema.safeParse({
    filmId: readString(formData, "filmId") || undefined,
    title: readString(formData, "title"),
    slug: readString(formData, "slug"),
    tagline: readString(formData, "tagline"),
    synopsis: readString(formData, "synopsis"),
    releaseYear: readString(formData, "releaseYear"),
    runtimeMinutes: readString(formData, "runtimeMinutes"),
    runtimeSeconds: readString(formData, "runtimeSeconds"),
    country: readString(formData, "country"),
    language: readString(formData, "language"),
    primaryGenreId: readString(formData, "primaryGenreId"),
    genreIds,
    productionCompany: readString(formData, "productionCompany"),
    releaseInfo: readString(formData, "releaseInfo"),
    viewingUrl: readString(formData, "viewingUrl"),
    trailerUrl: readString(formData, "trailerUrl"),
    officialWebsiteUrl: readString(formData, "officialWebsiteUrl"),
    existingPosterPath: readString(formData, "existingPosterPath"),
    director: readString(formData, "director"),
    writer: readString(formData, "writer"),
    producer: readString(formData, "producer"),
    cast: readString(formData, "cast"),
    creatorName: readString(formData, "creatorName"),
    productionStudio: readString(formData, "productionStudio"),
    licenseName: readString(formData, "licenseName"),
    licenseUrl: readString(formData, "licenseUrl"),
    requiredAttribution: readString(formData, "requiredAttribution"),
    copyrightNotice: readString(formData, "copyrightNotice"),
    licenseExceptions: readString(formData, "licenseExceptions"),
    modifications: readString(formData, "modifications"),
    originalSourceUrl: readString(formData, "originalSourceUrl"),
    videoSourceUrl: readString(formData, "videoSourceUrl"),
    videoSourceLabel: readString(formData, "videoSourceLabel"),
    evidenceUrl: readString(formData, "evidenceUrl"),
    evidenceNotes: readString(formData, "evidenceNotes"),
    noAiEvidence: readString(formData, "noAiEvidence"),
    aiVisualUse: readString(formData, "aiVisualUse") || "none",
    aiVisualUseExplanation: readString(formData, "aiVisualUseExplanation"),
    verifiedOn: readString(formData, "verifiedOn"),
    posterSourceUrl: readString(formData, "posterSourceUrl"),
    posterUsageNotes: readString(formData, "posterUsageNotes"),
    stillSourcesJson: readString(formData, "stillSourcesJson"),
    endCreditsNotes: readString(formData, "endCreditsNotes"),
    playbackNotes: readString(formData, "playbackNotes"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const data = parsed.data;
  const filmId = data.filmId ?? null;

  const supabase = await createClient();
  const uploaded: string[] = [];
  const removedAfterSuccess: string[] = [];

  let posterPath = data.existingPosterPath ?? "";
  const posterFileValue = formData.get("posterFile");
  const posterFile = posterFileValue instanceof File && posterFileValue.size > 0 ? posterFileValue : null;

  if (posterFile) {
    const check = await allowedImage(posterFile);
    if (!check.ok) return { fieldErrors: { posterFile: [check.error] } };
    const path = `${ctx.user.id}/curated/${crypto.randomUUID()}/poster-${Date.now()}.${check.ext}`;
    const { error: uploadError } = await supabase.storage
      .from("submission-media")
      .upload(path, check.bytes, { contentType: check.contentType, upsert: false });
    if (uploadError) return { error: "The poster upload failed. Please try again." };
    uploaded.push(path);
    if (posterPath && posterPath !== path && posterPath.startsWith(`${ctx.user.id}/curated/`)) {
      removedAfterSuccess.push(posterPath);
    }
    posterPath = path;
  } else if (!posterPath) {
    return { fieldErrors: { posterFile: ["A poster image is required."] } };
  }

  const rawStills = formData
    .getAll("stillFiles")
    .filter((value): value is File => value instanceof File && value.size > 0);
  if (rawStills.length > CURATED_LIMITS.maxStills) {
    return { fieldErrors: { stillFiles: [`Upload at most ${CURATED_LIMITS.maxStills} stills.`] } };
  }

  const stills: Array<{ storage_path: string; alt_text: string }> = [];
  if (rawStills.length > 0) {
    if (filmId) {
      const { data: oldMedia } = await supabase
        .from("film_media")
        .select("storage_path")
        .eq("film_id", filmId);
      for (const row of (oldMedia ?? []) as Array<{ storage_path: string }>) {
        if (row.storage_path.startsWith(`${ctx.user.id}/curated/`)) removedAfterSuccess.push(row.storage_path);
      }
    }
    for (let index = 0; index < rawStills.length; index++) {
      const file = rawStills[index];
      const check = await allowedImage(file);
      if (!check.ok) {
        if (uploaded.length > 0) await supabase.storage.from("submission-media").remove(uploaded);
        return { fieldErrors: { stillFiles: [`Still ${index + 1}: ${check.error}`] } };
      }
      const path = `${ctx.user.id}/curated/${crypto.randomUUID()}/still-${Date.now()}-${index + 1}.${check.ext}`;
      const { error: uploadError } = await supabase.storage
        .from("submission-media")
        .upload(path, check.bytes, { contentType: check.contentType, upsert: false });
      if (uploadError) {
        if (uploaded.length > 0) await supabase.storage.from("submission-media").remove(uploaded);
        return { error: "A still upload failed. Please try again." };
      }
      uploaded.push(path);
      stills.push({ storage_path: path, alt_text: `${data.title} still ${index + 1}` });
    }
  } else if (filmId) {
    const { data: oldMedia } = await supabase
      .from("film_media")
      .select("storage_path, alt_text")
      .eq("film_id", filmId)
      .order("display_order", { ascending: true });
    for (const row of (oldMedia ?? []) as Array<{ storage_path: string; alt_text: string | null }>) {
      stills.push({ storage_path: row.storage_path, alt_text: row.alt_text ?? "" });
    }
  }

  let stillSources = parseStillSourcesJson(data.stillSourcesJson);
  if (filmId && data.stillSourcesJson.trim() === "") {
    const { data: existingMeta } = await supabase
      .from("curated_film_metadata")
      .select("still_sources")
      .eq("film_id", filmId)
      .maybeSingle();
    const existing = (existingMeta as { still_sources?: unknown } | null)?.still_sources;
    if (Array.isArray(existing)) stillSources = existing as Array<Record<string, unknown>>;
  }

  const credits = parseFilmCredits({
    director: data.director,
    writer: data.writer,
    producer: data.producer,
    cast: data.cast,
  });

  const { data: savedId, error: rpcError } = await supabase.rpc("admin_save_curated_film", {
    p_film_id: filmId,
    p_title: data.title,
    p_slug: data.slug || null,
    p_tagline: data.tagline,
    p_synopsis: data.synopsis,
    p_release_year: data.releaseYear,
    p_runtime_minutes: data.runtimeMinutes,
    p_runtime_seconds: data.runtimeSeconds,
    p_country: data.country,
    p_language: data.language,
    p_primary_genre_id: data.primaryGenreId,
    p_genre_ids: data.genreIds,
    p_production_company: data.productionCompany,
    p_release_info: data.releaseInfo,
    p_poster_path: posterPath,
    p_viewing_url: data.viewingUrl,
    p_trailer_url: data.trailerUrl,
    p_official_website_url: data.officialWebsiteUrl,
    p_credits: credits,
    p_stills: stills,
    p_creator_name: data.creatorName,
    p_production_studio: data.productionStudio,
    p_license_name: data.licenseName,
    p_license_url: data.licenseUrl,
    p_required_attribution: data.requiredAttribution,
    p_copyright_notice: data.copyrightNotice,
    p_license_exceptions: data.licenseExceptions,
    p_modifications: data.modifications,
    p_original_source_url: data.originalSourceUrl,
    p_video_source_url: data.videoSourceUrl,
    p_video_source_label: data.videoSourceLabel,
    p_evidence_url: data.evidenceUrl,
    p_evidence_notes: data.evidenceNotes,
    p_no_ai_evidence: data.noAiEvidence,
    p_verified_on: data.verifiedOn,
    p_poster_source_url: data.posterSourceUrl,
    p_poster_usage_notes: data.posterUsageNotes,
    p_still_sources: stillSources,
    p_end_credits_notes: data.endCreditsNotes,
    p_playback_notes: data.playbackNotes,
  });

  if (rpcError || !savedId) {
    if (uploaded.length > 0) await supabase.storage.from("submission-media").remove(uploaded);
    const message = rpcError?.message ?? "";
    if (rpcError?.code === "42501") return { error: "Administrator access required." };
    if (message.length > 0 && message.length < 260 && !message.toLowerCase().includes("row-level security")) {
      return { error: message };
    }
    return { error: "We couldn't save that curated record right now. Please try again." };
  }

  const { error: disclosureError } = await supabase.rpc("admin_set_curated_ai_disclosure", {
    p_film_id: savedId,
    p_ai_visual_use: data.aiVisualUse,
    p_ai_visual_use_explanation:
      data.aiVisualUse === "minor_supporting" || data.aiVisualUse === "substantial"
        ? data.aiVisualUseExplanation
        : "",
  });
  if (disclosureError) {
    const message = disclosureError.message ?? "";
    if (message.length > 0 && message.length < 260 && !message.toLowerCase().includes("row-level security")) {
      return { ok: true, filmId: String(savedId), error: message };
    }
    return { ok: true, filmId: String(savedId), error: "The curated record saved, but its AI disclosure could not be recorded. Please save again." };
  }

  if (removedAfterSuccess.length > 0) {
    await supabase.storage.from("submission-media").remove(Array.from(new Set(removedAfterSuccess)));
  }

  revalidatePublicContent();
  revalidatePath("/admin/curated");
  revalidatePath(`/admin/curated/${savedId}`);
  revalidatePath("/admin/submissions");
  revalidatePath("/");
  return {
    ok: true,
    filmId: String(savedId),
    message: filmId ? "Curated record saved." : "Private curated draft created.",
  };
}

export async function submitCuratedFilmAction(
  filmId: string,
): Promise<{ ok: boolean; message: string }> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Your session has expired. Please sign in again." };
  if (!canAdminister(ctx.profile.role)) return { ok: false, message: "Administrator access required." };
  const parsed = z.uuid().safeParse(filmId);
  if (!parsed.success) return { ok: false, message: "Invalid film record." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_submit_curated_film", { p_film_id: parsed.data });
  if (error) {
    const message = error.message ?? "";
    if (error.code === "42501") return { ok: false, message: "Administrator access required." };
    if (message.length > 0 && message.length < 260) return { ok: false, message };
    return { ok: false, message: "We couldn't submit that curated record for review." };
  }
  revalidatePath("/admin/curated");
  revalidatePath(`/admin/curated/${parsed.data}`);
  revalidatePath("/admin/submissions");
  revalidatePath("/admin");
  return { ok: true, message: "Submitted for human staff review." };
}

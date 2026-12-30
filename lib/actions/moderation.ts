"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { canAdminister, canModerate } from "@/lib/permissions/roles";
import {
  featuredActionSchema,
  moderationDecisionSchema,
  revisionDecisionSchema,
  roleChangeSchema,
  spotlightSchema,
} from "@/lib/validation/moderation";
import { reportUpdateSchema } from "@/lib/validation/community";
import { revisionProposedDataSchema } from "@/lib/validation/film";
import { evaluateRevisionDisclosure, revisionApprovalBlocker } from "@/lib/policy/revision-disclosure";
import {
  checkEmbedAvailability,
  validateWebsiteOnlySource,
} from "@/lib/policy/website-only";
import { extensionOf } from "@/lib/utils/storage";
import { revalidatePublicContent } from "@/lib/cache/public-content";
import { copyPublishedArtwork, removePublishedArtwork } from "@/lib/media/publication-runtime";
import type { FilmRow, FilmRevisionRow, WebsiteOnlyExceptionRow } from "@/types/domain";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export interface ModerationFormState {
  success?: string;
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

function friendlyError(error: { message?: string; code?: string }, fallback: string): string {
  const message = (error.message ?? "").trim();
  if (error.code === "42501") return "You don't have permission to perform that action.";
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

function refreshPublicCatalogue(slug?: string | null) {
  revalidatePublicContent();
  revalidatePath("/", "layout");
  revalidatePath("/films");
  revalidatePath("/filmmakers");
  if (slug) revalidatePath(`/films/${slug}`);
}

function refreshAdmin(filmId?: string) {
  revalidatePath("/admin");
  revalidatePath("/admin/submissions");
  revalidatePath("/admin/films");
  revalidatePath("/admin/audit");
  if (filmId) revalidatePath(`/admin/submissions/${filmId}`);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/films");
  if (filmId) revalidatePath(`/dashboard/films/${filmId}`);
}

async function copyToPublicBucket(
  supabase: ServerSupabase,
  fromPath: string,
  destBucket: "film-posters" | "film-stills",
  destPath: string,
): Promise<string | null> {
  return copyPublishedArtwork(supabase, fromPath, destBucket, destPath);
}

async function removePublicObjects(
  supabase: ServerSupabase,
  objects: Array<{ bucket: "film-posters" | "film-stills"; path: string }>,
): Promise<void> {
  for (const bucket of ["film-posters", "film-stills"] as const) {
    const paths = objects.filter((object) => object.bucket === bucket).map((object) => object.path);
    if (paths.length > 0) {
      try {
        await removePublishedArtwork(supabase, bucket, paths);
      } catch {
        // Best-effort cleanup; unpublished content is already hidden from all public queries.
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Review a pending submission                                                */
/* -------------------------------------------------------------------------- */

export async function moderateFilmAction(
  _prev: ModerationFormState,
  formData: FormData,
): Promise<ModerationFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Moderator access required." };

  const parsed = moderationDecisionSchema.safeParse({
    filmId: formData.get("filmId"),
    decision: formData.get("decision"),
    filmmakerFeedback: formData.get("filmmakerFeedback") ?? "",
    privateNotes: formData.get("privateNotes") ?? "",
    reason: formData.get("reason") ?? "",
    violationCategory: formData.get("violationCategory") ?? "",
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  const data = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("moderate_film", {
    p_film_id: data.filmId,
    p_decision: data.decision,
    p_private_notes: data.privateNotes || null,
    p_filmmaker_feedback: data.filmmakerFeedback || null,
    p_reason: data.reason || null,
    p_violation_category: data.violationCategory || null,
  });
  if (error) return { error: friendlyError(error, "We couldn't save that moderation decision. Please try again.") };

  refreshAdmin(data.filmId);
  return {
    success:
      data.decision === "approved"
        ? "Submission approved. It can now be published from the film controls."
        : data.decision === "changes_requested"
          ? "Changes requested. Your feedback has been sent to the filmmaker."
          : "Submission rejected. Your feedback has been sent to the filmmaker.",
  };
}

/* -------------------------------------------------------------------------- */
/* Publish / unpublish approved films (with controlled storage copies)        */
/* -------------------------------------------------------------------------- */

export async function setPublicationAction(
  filmId: string,
  publish: boolean,
): Promise<{ ok: boolean; message?: string }> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Your session has expired. Please sign in again." };
  if (!canModerate(ctx.profile.role)) return { ok: false, message: "Moderator access required." };
  const parsed = z.uuid().safeParse(filmId);
  if (!parsed.success) return { ok: false, message: "Invalid film." };

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("films")
    .select("id, slug, title, moderation_status, publication_status, poster_path, poster_public_path, viewing_url")
    .eq("id", parsed.data)
    .maybeSingle();
  const film = row as unknown as Pick<
    FilmRow,
    | "id"
    | "slug"
    | "title"
    | "moderation_status"
    | "publication_status"
    | "poster_path"
    | "poster_public_path"
    | "viewing_url"
  > | null;
  if (!film) return { ok: false, message: "Film not found." };

  const { data: exceptionRow } = await supabase
    .from("website_only_exceptions")
    .select("*")
    .eq("work_type", "film")
    .eq("film_id", film.id)
    .is("removed_at", null)
    .maybeSingle();
  const websiteOnlyException = (exceptionRow as unknown as WebsiteOnlyExceptionRow | null) ?? null;

  if (publish) {
    if (film.moderation_status !== "approved") return { ok: false, message: "Only approved films can be published." };
    if (film.publication_status === "published") return { ok: false, message: "This film is already published." };
    if (!film.poster_path) return { ok: false, message: "This film needs a poster before it can be published." };

    let websiteOnlyNotice = "";
    if (websiteOnlyException) {
      if (
        !websiteOnlyException.website_permission_documented ||
        websiteOnlyException.website_permission_details.trim().length < 5
      ) {
        return {
          ok: false,
          message:
            "Website-only publishing requires documented website-feature permission. Update the website-only exception record first.",
        };
      }
      const sourceCheck = validateWebsiteOnlySource(film.viewing_url);
      if (!sourceCheck.ok || !sourceCheck.embed) {
        return { ok: false, message: sourceCheck.error ?? "Website-only publishing requires a valid external video source." };
      }
      const availability = await checkEmbedAvailability(sourceCheck.embed);
      if (availability.status === "unavailable") {
        return {
          ok: false,
          message: `The external video source cannot be embedded: ${availability.reason ?? "The provider reports that the video is unavailable."} Update the viewing source or resolve the provider issue before publishing.`,
        };
      }
      if (availability.status === "unknown" && availability.reason) {
        websiteOnlyNotice = ` Note: ${availability.reason}`;
      }
    }

    const { data: mediaRows } = await supabase
      .from("film_media")
      .select("id, storage_path")
      .eq("film_id", film.id)
      .order("display_order", { ascending: true });
    const media = (mediaRows ?? []) as Array<{ id: string; storage_path: string }>;

    const stamp = Date.now().toString(36);
    const copied: Array<{ bucket: "film-posters" | "film-stills"; path: string }> = [];
    const rollback = async () => removePublicObjects(supabase, copied);

    const posterDest = await copyToPublicBucket(supabase, film.poster_path, "film-posters", `${film.id}/poster-${stamp}.${extensionOf(film.poster_path) || "jpg"}`);
    if (!posterDest) {
      return { ok: false, message: "We couldn't prepare the public poster copy. Please try again." };
    }
    copied.push({ bucket: "film-posters", path: posterDest });

    const mediaPublic: Record<string, string> = {};
    for (let index = 0; index < media.length; index++) {
      const item = media[index];
      const dest = await copyToPublicBucket(supabase, item.storage_path, "film-stills", `${film.id}/still-${stamp}-${index}.${extensionOf(item.storage_path) || "jpg"}`);
      if (!dest) {
        await rollback();
        return { ok: false, message: "We couldn't prepare the public still copies. Please try again." };
      }
      copied.push({ bucket: "film-stills", path: dest });
      mediaPublic[item.id] = dest;
    }

    const { error } = await supabase.rpc("set_film_publication", {
      p_film_id: film.id,
      p_publish: true,
      p_poster_public_path: posterDest,
      p_media_public: mediaPublic,
    });
    if (error) {
      await rollback();
      return { ok: false, message: friendlyError(error, "We couldn't publish this film right now. Please try again.") };
    }

    refreshAdmin(film.id);
    refreshPublicCatalogue(film.slug);
    return { ok: true, message: `"${film.title}" is now live in the public catalogue.${websiteOnlyNotice}` };
  }

  // Unpublish
  if (film.publication_status !== "published") return { ok: false, message: "This film is not published." };
  const { data: publicMedia } = await supabase
    .from("film_media")
    .select("public_path")
    .eq("film_id", film.id)
    .not("public_path", "is", null);

  const { error } = await supabase.rpc("set_film_publication", {
    p_film_id: film.id,
    p_publish: false,
    p_poster_public_path: null,
    p_media_public: {},
  });
  if (error) return { ok: false, message: friendlyError(error, "We couldn't unpublish this film right now. Please try again.") };

  const cleanup: Array<{ bucket: "film-posters" | "film-stills"; path: string }> = [];
  if (film.poster_public_path) cleanup.push({ bucket: "film-posters", path: film.poster_public_path });
  for (const item of (publicMedia ?? []) as Array<{ public_path: string | null }>) {
    if (item.public_path) cleanup.push({ bucket: "film-stills", path: item.public_path });
  }
  await removePublicObjects(supabase, cleanup);

  refreshAdmin(film.id);
  refreshPublicCatalogue(film.slug);
  return { ok: true, message: `"${film.title}" has been unpublished and removed from public view.` };
}

/* -------------------------------------------------------------------------- */
/* Featured placement and homepage spotlight (administrators only)            */
/* -------------------------------------------------------------------------- */

export async function setFeaturedFilmAction(
  filmId: string,
  featured: boolean,
  order: number | null,
): Promise<{ ok: boolean; message?: string }> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Your session has expired. Please sign in again." };
  if (!canAdminister(ctx.profile.role)) return { ok: false, message: "Administrator access required." };

  const parsed = featuredActionSchema.safeParse({ filmId, featured, order });
  if (!parsed.success) return { ok: false, message: "Enter a featured order between 0 and 10000." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_film_featured", {
    p_film_id: parsed.data.filmId,
    p_featured: parsed.data.featured,
    p_order: parsed.data.order,
  });
  if (error) return { ok: false, message: friendlyError(error, "We couldn't update featured placement right now.") };

  refreshAdmin(parsed.data.filmId);
  refreshPublicCatalogue(null);
  return { ok: true, message: featured ? "Featured placement updated." : "Film removed from featured selections." };
}

export async function setSpotlightAction(
  _prev: ModerationFormState,
  formData: FormData,
): Promise<ModerationFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };
  if (!canAdminister(ctx.profile.role)) return { error: "Administrator access required." };

  const parsed = spotlightSchema.safeParse({ userId: formData.get("userId") ?? "" });
  if (!parsed.success) return { error: "Choose a filmmaker to spotlight, or clear the spotlight." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_featured_filmmaker", {
    p_user_id: parsed.data.userId === "" ? null : parsed.data.userId,
  });
  if (error) return { error: friendlyError(error, "We couldn't update the homepage spotlight right now.") };

  revalidatePublicContent();
  revalidatePath("/");
  revalidatePath("/admin/users");
  return {
    success: parsed.data.userId === "" ? "Homepage spotlight cleared." : "Homepage filmmaker spotlight updated.",
  };
}

/* -------------------------------------------------------------------------- */
/* Role management (administrators only)                                      */
/* -------------------------------------------------------------------------- */

export async function changeUserRoleAction(
  _prev: ModerationFormState,
  formData: FormData,
): Promise<ModerationFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };
  if (!canAdminister(ctx.profile.role)) return { error: "Administrator access required." };

  const parsed = roleChangeSchema.safeParse({
    userId: formData.get("userId"),
    role: formData.get("role"),
  });
  if (!parsed.success) return { error: "Choose a valid role." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_user_role", {
    p_user_id: parsed.data.userId,
    p_role: parsed.data.role,
  });
  if (error) return { error: friendlyError(error, "We couldn't update that role right now.") };

  revalidatePublicContent();
  revalidatePath("/admin/users");
  revalidatePath("/admin/audit");
  revalidatePath("/", "layout");
  return { success: `Role updated to ${parsed.data.role}.` };
}

/* -------------------------------------------------------------------------- */
/* Revision review                                                            */
/* -------------------------------------------------------------------------- */

export async function reviewRevisionAction(
  _prev: ModerationFormState,
  formData: FormData,
): Promise<ModerationFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Moderator access required." };

  const parsed = revisionDecisionSchema.safeParse({
    revisionId: formData.get("revisionId"),
    decision: formData.get("decision"),
    feedback: formData.get("feedback") ?? "",
    privateNotes: formData.get("privateNotes") ?? "",
    violationCategory: formData.get("violationCategory") ?? "",
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  const { revisionId, decision, feedback, privateNotes, violationCategory } = parsed.data;

  const supabase = await createClient();
  if (decision === "approved" && violationCategory) {
    return { error: "A violation category can only be recorded when rejecting a revision." };
  }
  if (decision === "rejected" && !feedback.trim()) {
    return { fieldErrors: { feedback: ["Explain the decision to the filmmaker (at least 5 characters)."] } };
  }

  const { data: revisionRow } = await supabase
    .from("film_revisions")
    .select(
      "id, film_id, proposed_data, status, submitted_by, ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at, ai_disclosure_source, no_ai_visuals_confirmed, no_ai_policy_version, no_ai_confirmed_at",
    )
    .eq("id", revisionId)
    .maybeSingle();
  const revision = revisionRow as unknown as Pick<
    FilmRevisionRow,
    | "id"
    | "film_id"
    | "proposed_data"
    | "status"
    | "submitted_by"
    | "ai_visual_use"
    | "ai_visual_use_explanation"
    | "ai_policy_version"
    | "ai_confirmed_at"
    | "ai_disclosure_source"
    | "no_ai_visuals_confirmed"
    | "no_ai_policy_version"
    | "no_ai_confirmed_at"
  > | null;
  if (!revision) return { error: "Revision not found." };
  if (revision.status !== "pending") return { error: "This revision has already been reviewed." };

  const { data: filmRow } = await supabase
    .from("films")
    .select(
      "id, slug, title, publication_status, moderation_status, poster_path, poster_public_path, owner_id, ai_visual_use, ai_visual_use_explanation, ai_policy_version, ai_confirmed_at, no_ai_visuals_confirmed, no_ai_policy_version, no_ai_confirmed_at, is_original_work, has_artwork_permission, guidelines_accepted_at",
    )
    .eq("id", revision.film_id)
    .maybeSingle();
  const film = filmRow as unknown as Pick<
    FilmRow,
    | "id"
    | "slug"
    | "title"
    | "publication_status"
    | "moderation_status"
    | "poster_path"
    | "poster_public_path"
    | "owner_id"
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
  if (!film) return { error: "The film for this revision no longer exists." };

  const copied: Array<{ bucket: "film-posters" | "film-stills"; path: string }> = [];
  let posterPublic: string | null = null;
  const mediaPublic: Record<string, string> = {};
  const existingPublicMedia = new Map<string, string>();
  const stalePublicMedia: Array<{ bucket: "film-stills"; path: string }> = [];
  let oldPosterPublic: string | null = null;

  if (decision === "approved") {
    const proposed = revisionProposedDataSchema.safeParse(revision.proposed_data);
    if (!proposed.success) {
      return { error: revisionApprovalBlocker(false, null) ?? "This proposal is incomplete." };
    }
    const disclosure = evaluateRevisionDisclosure(film, revision);
    const blocker = revisionApprovalBlocker(true, disclosure);
    if (blocker) return { error: blocker };
    const data = proposed.data;

    if (film.publication_status === "published") {
      const { data: websiteOnlyRow } = await supabase
        .from("website_only_exceptions")
        .select("id")
        .eq("work_type", "film")
        .eq("film_id", film.id)
        .is("removed_at", null)
        .maybeSingle();
      if (websiteOnlyRow) {
        const sourceCheck = validateWebsiteOnlySource(data.viewing_url);
        if (!sourceCheck.ok || !sourceCheck.embed) {
          return {
            error:
              sourceCheck.error ??
              "Website-only publishing requires a valid external video source before approving this revision.",
          };
        }
        const availability = await checkEmbedAvailability(sourceCheck.embed);
        if (availability.status === "unavailable") {
          return {
            error: `This revision cannot be approved while the website-only work's external video source is unavailable: ${availability.reason ?? "The provider reports that the video is unavailable."}`,
          };
        }
      }
    }

    if (film.publication_status === "published") {
      const { data: existingMedia } = await supabase
        .from("film_media")
        .select("storage_path, public_path")
        .eq("film_id", film.id);
      for (const row of (existingMedia ?? []) as Array<{ storage_path: string; public_path: string | null }>) {
        if (row.public_path) existingPublicMedia.set(row.storage_path, row.public_path);
      }
      const stamp = Date.now().toString(36);
      const rollback = async () => removePublicObjects(supabase, copied);

      if (data.poster_path !== film.poster_path) {
        const dest = await copyToPublicBucket(supabase, data.poster_path, "film-posters", `${film.id}/poster-${stamp}.${extensionOf(data.poster_path) || "jpg"}`);
        if (!dest) {
          return { error: "We couldn't prepare the new public poster copy. Please try again." };
        }
        posterPublic = dest;
        oldPosterPublic = film.poster_public_path;
        copied.push({ bucket: "film-posters", path: dest });
      }

      let index = 0;
      for (const item of data.media) {
        if (existingPublicMedia.has(item.storage_path)) continue;
        const dest = await copyToPublicBucket(supabase, item.storage_path, "film-stills", `${film.id}/still-${stamp}-${index}.${extensionOf(item.storage_path) || "jpg"}`);
        if (!dest) {
          await rollback();
          return { error: "We couldn't prepare the new public still copies. Please try again." };
        }
        mediaPublic[item.storage_path] = dest;
        copied.push({ bucket: "film-stills", path: dest });
        index++;
      }

      const keep = new Set(data.media.map((item) => item.storage_path));
      for (const [storagePath, publicPath] of existingPublicMedia) {
        if (!keep.has(storagePath)) stalePublicMedia.push({ bucket: "film-stills", path: publicPath });
      }
    }
  }

  const { error } = await supabase.rpc("review_film_revision", {
    p_revision_id: revisionId,
    p_decision: decision,
    p_feedback: feedback || null,
    p_private_notes: privateNotes || null,
    p_poster_public_path: posterPublic,
    p_media_public: mediaPublic,
    p_violation_category: violationCategory || null,
  });
  if (error) {
    await removePublicObjects(supabase, copied);
    return { error: friendlyError(error, "We couldn't save that revision decision. Please try again.") };
  }

  // Clean up public copies that the approved revision replaced or removed.
  if (decision === "approved") {
    const stale: Array<{ bucket: "film-posters" | "film-stills"; path: string }> = [...stalePublicMedia];
    if (posterPublic && oldPosterPublic) stale.push({ bucket: "film-posters", path: oldPosterPublic });
    if (stale.length > 0) await removePublicObjects(supabase, stale);
  }

  refreshAdmin(film.id);
  refreshPublicCatalogue(film.slug);
  // Redirect with a flash marker so the confirmation remains visible after the
  // reviewed proposal card unmounts.
  redirect(`/admin/submissions/${film.id}?revision=${decision}`);
}

/* -------------------------------------------------------------------------- */
/* Reports                                                                    */
/* -------------------------------------------------------------------------- */

export async function updateReportAction(
  _prev: ModerationFormState,
  formData: FormData,
): Promise<ModerationFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Moderator access required." };

  const parsed = reportUpdateSchema.safeParse({
    reportId: formData.get("reportId"),
    status: formData.get("status"),
    resolutionNotes: formData.get("resolutionNotes") ?? "",
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.rpc("moderate_report", {
    p_report_id: parsed.data.reportId,
    p_status: parsed.data.status,
    p_notes: parsed.data.resolutionNotes || null,
  });
  if (error) return { error: friendlyError(error, "We couldn't update that report right now. Please try again.") };

  revalidatePath("/admin/reports");
  revalidatePath("/admin/audit");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/notifications");
  return { success: "Report updated and the reporter has been notified." };
}

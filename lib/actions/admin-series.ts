"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { canModerate } from "@/lib/permissions/roles";
import {
  episodeModerationSchema,
  seriesModerationSchema,
} from "@/lib/validation/series";
import {
  checkEmbedAvailability,
  validateWebsiteOnlySource,
} from "@/lib/policy/website-only";
import { extensionOf } from "@/lib/utils/storage";
import { revalidatePublicContent } from "@/lib/cache/public-content";
import { copyPublishedArtwork, removePublishedArtwork } from "@/lib/media/publication-runtime";
import type { WebsiteOnlyExceptionRow } from "@/types/domain";

export interface AdminSeriesFormState {
  success?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

function fieldErrors(error: z.ZodError): Record<string, string[]> {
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
  if (message && !message.toLowerCase().includes("row-level security") && !message.toLowerCase().includes("violates") && message.length < 300) {
    return message;
  }
  return fallback;
}

function refreshSeriesPaths(seriesId?: string | null, slug?: string | null) {
  revalidatePublicContent();
  revalidatePath("/admin");
  revalidatePath("/admin/series");
  revalidatePath("/admin/audit");
  if (seriesId) revalidatePath(`/admin/series/${seriesId}`);
  revalidatePath("/series");
  revalidatePath("/browse");
  revalidatePath("/");
  if (seriesId) revalidatePath(`/dashboard/series/${seriesId}`);
  if (slug) revalidatePath(`/series/${slug}`);
}

async function copyPrivateToSeriesMedia(
  supabase: ServerSupabase,
  fromPath: string,
  seriesId: string,
  label: string,
): Promise<string | null> {
  const dest = `${seriesId}/${label}-${Date.now().toString(36)}.${extensionOf(fromPath) || "jpg"}`;
  return copyPublishedArtwork(supabase, fromPath, "series-media", dest);
}

async function getSeriesWebsiteOnlyException(
  supabase: ServerSupabase,
  seriesId: string,
): Promise<WebsiteOnlyExceptionRow | null> {
  const { data } = await supabase
    .from("website_only_exceptions")
    .select("*")
    .eq("work_type", "series")
    .eq("series_id", seriesId)
    .is("removed_at", null)
    .maybeSingle();
  return (data as unknown as WebsiteOnlyExceptionRow | null) ?? null;
}

function websiteOnlyPermissionMissing(exception: WebsiteOnlyExceptionRow): boolean {
  return !exception.website_permission_documented || exception.website_permission_details.trim().length < 5;
}

async function evaluateWebsiteOnlyEpisodes(
  episodes: Array<{ id: string; title: string; viewing_url: string | null }>,
): Promise<{ error?: string; notice?: string }> {
  const results = await Promise.all(
    episodes.map(async (episode) => {
      const sourceCheck = validateWebsiteOnlySource(episode.viewing_url);
      if (!sourceCheck.ok || !sourceCheck.embed) {
        return { episode, sourceError: sourceCheck.error ?? "Invalid or missing external video source.", availability: null };
      }
      const availability = await checkEmbedAvailability(sourceCheck.embed);
      return { episode, sourceError: null, availability };
    }),
  );
  const missing = results.filter((item) => item.sourceError);
  if (missing.length > 0) {
    return {
      error: `Website-only publishing requires a valid external video source for every episode being published. Missing/invalid source: ${missing
        .map((item) => `"${item.episode.title}"`)
        .join(", ")}.`,
    };
  }
  const unavailable = results.filter((item) => item.availability?.status === "unavailable");
  if (unavailable.length > 0) {
    return {
      error: `Website-only publishing is blocked because an external video source cannot be embedded: ${unavailable
        .map((item) => `"${item.episode.title}" (${item.availability?.reason ?? "provider reports the video is unavailable"})`)
        .join("; ")}. Update the viewing source or resolve the provider issue first.`,
    };
  }
  const notices = results
    .filter((item) => item.availability?.status === "unknown" && item.availability.reason)
    .map((item) => `"${item.episode.title}": ${item.availability?.reason}`);
  return { notice: notices.length > 0 ? ` Note: ${notices.join(" ")}` : undefined };
}

async function cleanupSeriesMedia(supabase: ServerSupabase, paths: string[]) {
  if (paths.length > 0) {
    try {
      await removePublishedArtwork(supabase, "series-media", paths);
    } catch {
      // Best effort cleanup; unpublished records are hidden regardless.
    }
  }
}

export async function moderateSeriesAction(_prev: AdminSeriesFormState, formData: FormData): Promise<AdminSeriesFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const parsed = seriesModerationSchema.safeParse({
    seriesId: formData.get("seriesId"),
    decision: formData.get("decision"),
    privateNotes: formData.get("privateNotes") ?? "",
    filmmakerFeedback: formData.get("filmmakerFeedback") ?? "",
    reason: formData.get("reason") ?? "",
    violationCategory: formData.get("violationCategory") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const data = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("moderate_series", {
    p_series_id: data.seriesId,
    p_decision: data.decision,
    p_private_notes: data.privateNotes || null,
    p_filmmaker_feedback: data.filmmakerFeedback || null,
    p_reason: data.reason || null,
    p_violation_category: data.violationCategory || null,
  });
  if (error) return { error: friendlyError(error, "We couldn't save that moderation decision.") };
  refreshSeriesPaths(data.seriesId);
  return { success: data.decision === "approved" ? "Series approved. It can now be published once artwork and approved episodes are ready." : data.decision === "changes_requested" ? "Changes requested from the creator." : "Series rejected." };
}

export async function moderateEpisodeAction(_prev: AdminSeriesFormState, formData: FormData): Promise<AdminSeriesFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const parsed = episodeModerationSchema.safeParse({
    episodeId: formData.get("episodeId"),
    decision: formData.get("decision"),
    privateNotes: formData.get("privateNotes") ?? "",
    filmmakerFeedback: formData.get("filmmakerFeedback") ?? "",
    reason: formData.get("reason") ?? "",
    violationCategory: formData.get("violationCategory") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const data = parsed.data;
  const supabase = await createClient();
  const { data: ep } = await supabase.from("series_episodes").select("series_id").eq("id", data.episodeId).maybeSingle();
  const { error } = await supabase.rpc("moderate_episode", {
    p_episode_id: data.episodeId,
    p_decision: data.decision,
    p_private_notes: data.privateNotes || null,
    p_filmmaker_feedback: data.filmmakerFeedback || null,
    p_reason: data.reason || null,
    p_violation_category: data.violationCategory || null,
  });
  if (error) return { error: friendlyError(error, "We couldn't save that episode decision.") };
  refreshSeriesPaths((ep as { series_id?: string } | null)?.series_id);
  return { success: data.decision === "approved" ? "Episode approved. It can now be published from series controls." : data.decision === "changes_requested" ? "Changes requested for the episode." : "Episode rejected." };
}

export async function publishSeriesAction(_prev: AdminSeriesFormState, formData: FormData): Promise<AdminSeriesFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const id = z.uuid().safeParse(formData.get("seriesId"));
  if (!id.success) return { error: "Invalid series." };
  const supabase = await createClient();
  const { data: series } = await supabase
    .from("series")
    .select("id, slug, title, poster_path, backdrop_path, moderation_status, publication_status")
    .eq("id", id.data)
    .maybeSingle();
  if (!series) return { error: "Series not found." };
  if (series.moderation_status !== "approved") return { error: "Only approved series can be published." };
  if (series.publication_status === "published") return { error: "This series is already published." };
  if (!series.poster_path) return { error: "This series needs a poster before publication." };
  const { data: episodes } = await supabase
    .from("series_episodes")
    .select("id, title, thumbnail_path, moderation_status, viewing_url")
    .eq("series_id", id.data)
    .eq("moderation_status", "approved");
  const approvedEpisodes = (episodes ?? []) as Array<{
    id: string;
    title: string;
    thumbnail_path: string | null;
    viewing_url: string | null;
  }>;
  if (approvedEpisodes.length === 0) return { error: "At least one approved episode is required before publishing." };
  let websiteOnlyNotice = "";
  const websiteOnlyException = await getSeriesWebsiteOnlyException(supabase, id.data);
  if (websiteOnlyException) {
    if (websiteOnlyPermissionMissing(websiteOnlyException)) {
      return {
        error:
          "Website-only publishing requires documented website-feature permission. Update the website-only exception record first.",
      };
    }
    const evaluation = await evaluateWebsiteOnlyEpisodes(approvedEpisodes);
    if (evaluation.error) return { error: evaluation.error };
    websiteOnlyNotice = evaluation.notice ?? "";
  }
  const copied: string[] = [];
  const rollback = async () => cleanupSeriesMedia(supabase, copied);
  const posterDest = await copyPrivateToSeriesMedia(supabase, series.poster_path, id.data, "poster");
  if (!posterDest) return { error: "We couldn't prepare the public poster copy." };
  copied.push(posterDest);
  let backdropDest: string | null = null;
  if (series.backdrop_path) {
    backdropDest = await copyPrivateToSeriesMedia(supabase, series.backdrop_path, id.data, "backdrop");
    if (!backdropDest) {
      await rollback();
      return { error: "We couldn't prepare the public backdrop copy." };
    }
    copied.push(backdropDest);
  }
  const episodeThumbs: Record<string, string> = {};
  for (const episode of approvedEpisodes) {
    if (!episode.thumbnail_path) {
      await rollback();
      return { error: "Every approved episode needs a thumbnail before publication." };
    }
    const dest = await copyPrivateToSeriesMedia(supabase, episode.thumbnail_path, id.data, `episode-${episode.id}`);
    if (!dest) {
      await rollback();
      return { error: "We couldn't prepare an episode thumbnail copy." };
    }
    copied.push(dest);
    episodeThumbs[episode.id] = dest;
  }
  const { error } = await supabase.rpc("set_series_publication", {
    p_series_id: id.data,
    p_publish: true,
    p_poster_public_path: posterDest,
    p_backdrop_public_path: backdropDest,
    p_episode_thumbs: episodeThumbs,
  });
  if (error) {
    await rollback();
    return { error: friendlyError(error, "We couldn't publish the series right now.") };
  }
  refreshSeriesPaths(id.data, series.slug);
  return { success: `“${series.title}” is now published with its approved episodes.${websiteOnlyNotice}` };
}

export async function unpublishSeriesAction(_prev: AdminSeriesFormState, formData: FormData): Promise<AdminSeriesFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const id = z.uuid().safeParse(formData.get("seriesId"));
  if (!id.success) return { error: "Invalid series." };
  const supabase = await createClient();
  const { data: series } = await supabase.from("series").select("id, slug, title, poster_public_path, backdrop_public_path").eq("id", id.data).maybeSingle();
  if (!series) return { error: "Series not found." };
  const { data: eps } = await supabase.from("series_episodes").select("thumbnail_public_path").eq("series_id", id.data).not("thumbnail_public_path", "is", null);
  const paths = [series.poster_public_path, series.backdrop_public_path, ...((eps ?? []) as Array<{ thumbnail_public_path: string | null }>).map((ep) => ep.thumbnail_public_path)].filter((p): p is string => Boolean(p));
  const { error } = await supabase.rpc("set_series_publication", {
    p_series_id: id.data,
    p_publish: false,
    p_poster_public_path: null,
    p_backdrop_public_path: null,
    p_episode_thumbs: {},
  });
  if (error) return { error: friendlyError(error, "We couldn't unpublish the series right now.") };
  await cleanupSeriesMedia(supabase, paths);
  refreshSeriesPaths(id.data, series.slug);
  return { success: `“${series.title}” has been unpublished.` };
}

export async function publishEpisodeAction(_prev: AdminSeriesFormState, formData: FormData): Promise<AdminSeriesFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const id = z.uuid().safeParse(formData.get("episodeId"));
  if (!id.success) return { error: "Invalid episode." };
  const supabase = await createClient();
  const { data: episode } = await supabase
    .from("series_episodes")
    .select("id, title, thumbnail_path, moderation_status, publication_status, series_id, viewing_url, series:series!inner(slug, moderation_status, publication_status)")
    .eq("id", id.data)
    .maybeSingle();
  if (!episode) return { error: "Episode not found." };
  const series = Array.isArray(episode.series) ? episode.series[0] : episode.series;
  if (episode.moderation_status !== "approved") return { error: "Only approved episodes can be published." };
  if (!series || series.moderation_status !== "approved" || series.publication_status !== "published") {
    return { error: "Publish the approved series before publishing additional episodes." };
  }
  if (!episode.thumbnail_path) return { error: "This episode needs a thumbnail before publication." };
  let websiteOnlyNotice = "";
  const websiteOnlyException = await getSeriesWebsiteOnlyException(supabase, episode.series_id);
  if (websiteOnlyException) {
    if (websiteOnlyPermissionMissing(websiteOnlyException)) {
      return {
        error:
          "Website-only publishing requires documented website-feature permission for the series. Update the website-only exception record first.",
      };
    }
    const evaluation = await evaluateWebsiteOnlyEpisodes([
      {
        id: episode.id,
        title: episode.title,
        viewing_url: (episode.viewing_url as string | null) ?? null,
      },
    ]);
    if (evaluation.error) return { error: evaluation.error };
    websiteOnlyNotice = evaluation.notice ?? "";
  }
  const thumbDest = await copyPrivateToSeriesMedia(supabase, episode.thumbnail_path, episode.series_id, `episode-${episode.id}`);
  if (!thumbDest) return { error: "We couldn't prepare the public episode thumbnail." };
  const { error } = await supabase.rpc("set_episode_publication", {
    p_episode_id: episode.id,
    p_publish: true,
    p_thumbnail_public_path: thumbDest,
  });
  if (error) {
    await cleanupSeriesMedia(supabase, [thumbDest]);
    return { error: friendlyError(error, "We couldn't publish this episode right now.") };
  }
  refreshSeriesPaths(episode.series_id, series.slug);
  return { success: `Episode “${episode.title}” is now published.${websiteOnlyNotice}` };
}

export async function unpublishEpisodeAction(_prev: AdminSeriesFormState, formData: FormData): Promise<AdminSeriesFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const id = z.uuid().safeParse(formData.get("episodeId"));
  if (!id.success) return { error: "Invalid episode." };
  const supabase = await createClient();
  const { data: episode } = await supabase
    .from("series_episodes")
    .select("id, title, thumbnail_public_path, series_id, series:series!inner(slug)")
    .eq("id", id.data)
    .maybeSingle();
  if (!episode) return { error: "Episode not found." };
  const series = Array.isArray(episode.series) ? episode.series[0] : episode.series;
  const { error } = await supabase.rpc("set_episode_publication", {
    p_episode_id: episode.id,
    p_publish: false,
    p_thumbnail_public_path: null,
  });
  if (error) return { error: friendlyError(error, "We couldn't unpublish this episode.") };
  if (episode.thumbnail_public_path) await cleanupSeriesMedia(supabase, [episode.thumbnail_public_path]);
  refreshSeriesPaths(episode.series_id, series?.slug ?? null);
  return { success: `Episode “${episode.title}” unpublished.` };
}

export async function resolveRemovalRequestAction(_prev: AdminSeriesFormState, formData: FormData): Promise<AdminSeriesFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const schema = z.object({
    requestId: z.uuid(),
    status: z.enum(["approved", "denied"]),
    notes: z.string().trim().max(4000).optional().default(""),
  });
  const parsed = schema.safeParse({
    requestId: formData.get("requestId"),
    status: formData.get("status"),
    notes: formData.get("notes") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_resolve_distribution_removal_request", {
    p_request_id: parsed.data.requestId,
    p_status: parsed.data.status,
    p_notes: parsed.data.notes || null,
  });
  if (error) return { error: friendlyError(error, "We couldn't resolve that request.") };
  revalidatePublicContent();
  revalidatePath("/admin/youtube");
  revalidatePath("/admin/authorizations");
  revalidatePath("/dashboard/series");
  revalidatePath("/dashboard/films");
  revalidatePath("/");
  return { success: parsed.data.status === "approved" ? "Request approved. Authorization status and affected publications updated." : "Request denied." };
}

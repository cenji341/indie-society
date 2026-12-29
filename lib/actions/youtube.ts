"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { canAdminister, canModerate } from "@/lib/permissions/roles";
import { getSiteUrl } from "@/lib/supabase/env";
import { generateYoutubeDescription, validateYouTubeDescriptionAttribution } from "@/lib/youtube/description";
import { validateQualityRecordForPublish } from "@/lib/youtube/quality";
import {
  getYoutubeAccessToken,
  getYoutubeConnectionSummary,
  disconnectYoutubeChannel,
  recordYoutubeApiError,
  recordYoutubeApiSuccess,
} from "@/lib/youtube/credentials";
import {
  deleteYoutubeVideo,
  fetchYoutubeVideoMetadata,
  updateYoutubeVideo,
  uploadVideoResumable,
  YoutubeApiError,
} from "@/lib/youtube/client";
import { automaticYoutubeUploadsEnabled, getYoutubeConfig } from "@/lib/youtube/config";
import { parseYoutubeVideoUrl } from "@/lib/youtube/url";
import { revalidatePublicContent } from "@/lib/cache/public-content";
import type { YoutubeUploadRow } from "@/types/domain";

export interface YoutubeActionState {
  success?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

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
  if (error.code === "42501") return "Staff access required.";
  if (error.code === "23505") return "An active upload already exists for this work.";
  if (message && !message.toLowerCase().includes("row-level security") && !message.toLowerCase().includes("violates") && message.length < 300) {
    return message;
  }
  return fallback;
}

const WEBSITE_ONLY_YOUTUBE_ERROR =
  "This work has an active website-only exception, so YouTube upload, verification and publication actions are blocked. Existing upload records and history are preserved.";

async function workIsWebsiteOnly(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workType: "film" | "episode",
  id: string,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("work_is_website_only", {
    p_work_type: workType,
    p_film_id: workType === "film" ? id : null,
    p_episode_id: workType === "episode" ? id : null,
  });
  return !error && data === true;
}

async function uploadIsWebsiteOnly(
  supabase: Awaited<ReturnType<typeof createClient>>,
  upload: Pick<YoutubeUploadRow, "work_type" | "film_id" | "episode_id">,
): Promise<boolean> {
  const workId = upload.work_type === "film" ? upload.film_id : upload.episode_id;
  if (!workId) return false;
  return workIsWebsiteOnly(supabase, upload.work_type, workId);
}

function refreshYoutubeAdmin() {
  revalidatePublicContent();
  revalidatePath("/admin/youtube");
  revalidatePath("/admin/audit");
  revalidatePath("/admin/authorizations");
  revalidatePath("/films");
  revalidatePath("/series");
  revalidatePath("/");
}

interface WorkAttribution {
  workType: "film" | "episode";
  workId: string;
  title: string;
  releaseYear: number | null;
  synopsis: string;
  productionCompany: string | null;
  viewingUrl: string | null;
  workUrl: string;
  seriesId: string | null;
  seriesSlug: string | null;
  seriesTitle: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodeUrl: string | null;
  credits: Array<{ person_name: string; credit_type: string }>;
  creator: {
    id: string;
    displayName: string;
    profileUrl: string;
    websiteUrl: string | null;
    socialLinks: Record<string, string> | null;
  };
  copyrightNotice: string | null;
  licenseName: string | null;
  licenseUrl: string | null;
  requiredAttribution: string | null;
}

async function loadWorkAttribution(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workType: "film" | "episode",
  id: string,
): Promise<WorkAttribution | null> {
  const siteUrl = getSiteUrl().replace(/\/$/, "");
  if (workType === "film") {
    const { data: film } = await supabase.from("films").select("*").eq("id", id).maybeSingle();
    if (!film || !film.owner_id) return null;
    const [profileRes, filmmakerRes, creditsRes, curatedRes] = await Promise.all([
      supabase.from("profiles").select("id, username, display_name, role, website_url, social_links").eq("id", film.owner_id).maybeSingle(),
      supabase.from("filmmaker_profiles").select("professional_name, website_url").eq("user_id", film.owner_id).maybeSingle(),
      supabase.from("credits").select("person_name, credit_type").eq("film_id", id).order("display_order"),
      supabase.from("curated_film_metadata").select("copyright_notice, license_name, license_url, required_attribution").eq("film_id", id).maybeSingle(),
    ]);
    const profile = profileRes.data as { id: string; username: string; display_name: string; role: string; website_url: string | null; social_links: Record<string, string> | null } | null;
    if (!profile) return null;
    const filmmaker = filmmakerRes.data as { professional_name?: string; website_url?: string | null } | null;
    const slug = film.slug ?? id;
    return {
      workType: "film",
      workId: id,
      title: film.title,
      releaseYear: film.release_year,
      synopsis: film.synopsis,
      productionCompany: film.production_company,
      viewingUrl: film.viewing_url,
      workUrl: `${siteUrl}/films/${slug}`,
      seriesId: null,
      seriesSlug: null,
      seriesTitle: null,
      seasonNumber: null,
      episodeNumber: null,
      episodeUrl: null,
      credits: (creditsRes.data ?? []) as Array<{ person_name: string; credit_type: string }>,
      creator: {
        id: profile.id,
        displayName: filmmaker?.professional_name || profile.display_name,
        profileUrl: `${siteUrl}/${profile.role === "filmmaker" ? "filmmakers" : "members"}/${profile.username}`,
        websiteUrl: filmmaker?.website_url || profile.website_url,
        socialLinks: profile.social_links,
      },
      copyrightNotice: (curatedRes.data as { copyright_notice?: string } | null)?.copyright_notice ?? null,
      licenseName: (curatedRes.data as { license_name?: string } | null)?.license_name ?? null,
      licenseUrl: (curatedRes.data as { license_url?: string } | null)?.license_url ?? null,
      requiredAttribution: (curatedRes.data as { required_attribution?: string } | null)?.required_attribution ?? null,
    };
  }
  const { data: episode } = await supabase
    .from("series_episodes")
    .select("*, series:series!inner(id, slug, title, synopsis, owner_id, production_company), season:series_seasons!inner(season_number)")
    .eq("id", id)
    .maybeSingle();
  if (!episode) return null;
  const series = Array.isArray(episode.series) ? episode.series[0] : episode.series;
  const season = Array.isArray(episode.season) ? episode.season[0] : episode.season;
  if (!series || !series.owner_id) return null;
  const [profileRes, filmmakerRes, creditsRes, seriesCreditsRes] = await Promise.all([
    supabase.from("profiles").select("id, username, display_name, role, website_url, social_links").eq("id", series.owner_id).maybeSingle(),
    supabase.from("filmmaker_profiles").select("professional_name, website_url").eq("user_id", series.owner_id).maybeSingle(),
    supabase.from("episode_credits").select("person_name, credit_type").eq("episode_id", id).order("display_order"),
    supabase.from("series_credits").select("person_name, credit_type").eq("series_id", series.id).order("display_order"),
  ]);
  const profile = profileRes.data as { id: string; username: string; display_name: string; role: string; website_url: string | null; social_links: Record<string, string> | null } | null;
  if (!profile) return null;
  const filmmaker = filmmakerRes.data as { professional_name?: string; website_url?: string | null } | null;
  const episodeCredits = (creditsRes.data ?? []) as Array<{ person_name: string; credit_type: string }>;
  const seriesCredits = (seriesCreditsRes.data ?? []) as Array<{ person_name: string; credit_type: string }>;
  const seasonNumber = season?.season_number ?? 1;
  return {
    workType: "episode",
    workId: id,
    title: episode.title,
    releaseYear: null,
    synopsis: episode.synopsis,
    productionCompany: series.production_company,
    viewingUrl: episode.viewing_url,
    workUrl: `${siteUrl}/series/${series.slug}/season/${seasonNumber}/episode/${episode.episode_number}`,
    seriesId: series.id,
    seriesSlug: series.slug,
    seriesTitle: series.title,
    seasonNumber,
    episodeNumber: episode.episode_number,
    episodeUrl: `${siteUrl}/series/${series.slug}/season/${seasonNumber}/episode/${episode.episode_number}`,
    credits: episodeCredits.length > 0 ? episodeCredits : seriesCredits,
    creator: {
      id: profile.id,
      displayName: filmmaker?.professional_name || profile.display_name,
      profileUrl: `${siteUrl}/${profile.role === "filmmaker" ? "filmmakers" : "members"}/${profile.username}`,
      websiteUrl: filmmaker?.website_url || profile.website_url,
      socialLinks: profile.social_links,
    },
    copyrightNotice: null,
    licenseName: null,
    licenseUrl: null,
    requiredAttribution: null,
  };
}

function descriptionFromWork(work: WorkAttribution): string {
  return generateYoutubeDescription({
    workType: work.workType,
    title: work.title,
    releaseYear: work.releaseYear,
    synopsis: work.synopsis,
    productionCompany: work.productionCompany,
    copyrightNotice: work.copyrightNotice,
    licenseName: work.licenseName,
    licenseUrl: work.licenseUrl,
    requiredAttribution: work.requiredAttribution,
    creator: {
      displayName: work.creator.displayName,
      username: work.creator.id,
      profileUrl: work.creator.profileUrl,
      websiteUrl: work.creator.websiteUrl,
      socialLinks: work.creator.socialLinks,
    },
    siteUrl: getSiteUrl(),
    workUrl: work.workUrl,
    credits: work.credits,
    seriesTitle: work.seriesTitle,
    seasonNumber: work.seasonNumber,
    episodeNumber: work.episodeNumber,
    seriesUrl: work.seriesSlug ? `/series/${work.seriesSlug}` : null,
    episodeUrl: work.episodeUrl,
  });
}

async function loadUpload(supabase: Awaited<ReturnType<typeof createClient>>, uploadId: string) {
  const { data } = await supabase.from("youtube_uploads").select("*").eq("id", uploadId).maybeSingle();
  return (data as unknown as YoutubeUploadRow | null) ?? null;
}

const workSelectSchema = z.object({
  workSelect: z.string().regex(/^(film|episode):[0-9a-f-]{36}$/i),
});

function rightsConfirmationFromForm(formData: FormData): boolean {
  const value = formData.get("rightsConfirmed");
  return value === "on" || value === "true";
}

export async function queueYoutubeUploadAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  if (!automaticYoutubeUploadsEnabled()) {
    return { error: "Automatic YouTube uploads are disabled by the server feature flag. Use the manual YouTube Studio workflow." };
  }
  const parsed = workSelectSchema.safeParse({ workSelect: formData.get("workSelect") });
  if (!parsed.success) return { error: "Choose an approved work to queue." };
  if (!rightsConfirmationFromForm(formData)) {
    return { error: "Confirm that you reviewed the authorization evidence and rights declarations for this work." };
  }
  const [workType, id] = parsed.data.workSelect.split(":") as ["film" | "episode", string];
  const supabase = await createClient();
  if (await workIsWebsiteOnly(supabase, workType, id)) return { error: WEBSITE_ONLY_YOUTUBE_ERROR };
  const work = await loadWorkAttribution(supabase, workType, id);
  if (!work) return { error: "Work or creator not found." };
  const description = descriptionFromWork(work);
  const { error } = await supabase.rpc("queue_youtube_upload", {
    p_work_type: workType,
    p_film_id: workType === "film" ? id : null,
    p_episode_id: workType === "episode" ? id : null,
    p_title: work.title.slice(0, 200),
    p_description: description,
    p_source_url: work.viewingUrl,
    p_rights_confirmed: true,
  });
  if (error) return { error: friendlyError(error, "Could not queue this work for automatic YouTube upload.") };
  refreshYoutubeAdmin();
  return { success: "Added to the automatic YouTube upload queue with attribution preview ready." };
}

export async function queueManualYoutubeUploadAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const parsed = workSelectSchema.safeParse({ workSelect: formData.get("workSelect") });
  if (!parsed.success) return { error: "Choose an approved work to prepare for manual upload." };
  if (!rightsConfirmationFromForm(formData)) {
    return { error: "Confirm that you reviewed the authorization evidence and rights declarations for this work." };
  }
  const [workType, id] = parsed.data.workSelect.split(":") as ["film" | "episode", string];
  const supabase = await createClient();
  if (await workIsWebsiteOnly(supabase, workType, id)) return { error: WEBSITE_ONLY_YOUTUBE_ERROR };
  const work = await loadWorkAttribution(supabase, workType, id);
  if (!work) return { error: "Work or creator not found." };
  if (!work.viewingUrl) {
    return { error: "This approved work has no authorized https source URL for staff to download or access." };
  }
  const description = descriptionFromWork(work);
  const { error } = await supabase.rpc("queue_manual_youtube_upload", {
    p_work_type: workType,
    p_film_id: workType === "film" ? id : null,
    p_episode_id: workType === "episode" ? id : null,
    p_title: work.title.slice(0, 200),
    p_description: description,
    p_source_url: work.viewingUrl,
    p_rights_confirmed: true,
  });
  if (error) return { error: friendlyError(error, "Could not prepare this work for manual YouTube upload.") };
  refreshYoutubeAdmin();
  return {
    success:
      "Manual upload record created. Open/download the authorized video, upload it through YouTube Studio using the generated title and description, then paste the official YouTube URL to verify and link it.",
  };
}

export async function prepareManualYoutubeUploadAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const parsed = workSelectSchema.safeParse({ workSelect: formData.get("workSelect") });
  if (!parsed.success) return { error: "Choose an approved work to prepare for manual upload." };
  const [workType, id] = parsed.data.workSelect.split(":") as ["film" | "episode", string];
  const supabase = await createClient();
  if (await workIsWebsiteOnly(supabase, workType, id)) return { error: WEBSITE_ONLY_YOUTUBE_ERROR };
  const work = await loadWorkAttribution(supabase, workType, id);
  if (!work) return { error: "Work or creator not found." };
  if (!work.viewingUrl) {
    return { error: "This approved work has no authorized https source URL for staff to download or access." };
  }
  const description = descriptionFromWork(work);
  const { error } = await supabase.rpc("prepare_manual_youtube_upload", {
    p_work_type: workType,
    p_film_id: workType === "film" ? id : null,
    p_episode_id: workType === "episode" ? id : null,
    p_title: work.title.slice(0, 200),
    p_description: description,
    p_source_url: work.viewingUrl,
  });
  if (error) return { error: friendlyError(error, "Could not prepare this work for manual YouTube upload.") };
  refreshYoutubeAdmin();
  return {
    success:
      "Prepared for the manual YouTube Studio queue with title, description, credits and source URL ready. Staff rights review is still pending; confirm it before verifying or linking the official YouTube URL.",
  };
}

export async function confirmManualYoutubeRightsAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  if (!rightsConfirmationFromForm(formData)) {
    return { error: "Confirm that you reviewed the authorization evidence and rights declarations for this work." };
  }
  const parsedId = z.uuid().safeParse(formData.get("uploadId"));
  if (!parsedId.success) return { error: "Invalid upload." };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, parsedId.data);
  if (!upload || upload.upload_method !== "manual") return { error: "Manual upload not found." };
  if (await uploadIsWebsiteOnly(supabase, upload)) return { error: WEBSITE_ONLY_YOUTUBE_ERROR };
  const { error } = await supabase.rpc("confirm_manual_youtube_rights", { p_upload_id: upload.id });
  if (error) return { error: friendlyError(error, "Could not record staff rights review confirmation.") };
  refreshYoutubeAdmin();
  return {
    success:
      "Staff rights review recorded. You can now upload/access the video in YouTube Studio, paste the official channel URL and verify ownership.",
  };
}

export async function saveYoutubeMetadataAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const schema = z.object({
    uploadId: z.uuid(),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(10000),
  });
  const parsed = schema.safeParse({
    uploadId: formData.get("uploadId"),
    title: formData.get("title"),
    description: formData.get("description"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, parsed.data.uploadId);
  if (!upload) return { error: "Upload not found." };
  if (!upload.film_id && !upload.episode_id) return { error: "The source work for this upload no longer exists." };
  const work = await loadWorkAttribution(supabase, upload.work_type, (upload.work_type === "film" ? upload.film_id : upload.episode_id) as string);
  if (!work) return { error: "Creator attribution could not be loaded." };
  const missing = validateYouTubeDescriptionAttribution({
    description: parsed.data.description,
    creatorDisplayName: work.creator.displayName,
    creatorProfileUrl: work.creator.profileUrl,
    workUrl: work.workUrl,
  });
  if (missing.length > 0) {
    return { error: `The description must retain mandatory creator attribution: ${missing.join(", ")}.` };
  }
  const websiteOnly = await uploadIsWebsiteOnly(supabase, upload);
  const updateLiveYoutube = upload.status === "published" && upload.upload_method === "automatic" && !websiteOnly;
  if (updateLiveYoutube) {
    if (!getYoutubeConfig()) return { error: "YouTube OAuth is not configured; cannot update the live YouTube description." };
    try {
      const { accessToken } = await getYoutubeAccessToken();
      if (!upload.video_id) return { error: "Published upload has no YouTube video id." };
      await updateYoutubeVideo({
        accessToken,
        videoId: upload.video_id,
        title: parsed.data.title,
        description: parsed.data.description,
      });
      await recordYoutubeApiSuccess("videos.update_metadata");
    } catch (error) {
      const message = error instanceof Error ? error.message : "YouTube rejected the description update.";
      await recordYoutubeApiError("videos.update_metadata", message);
      return { error: message };
    }
  }
  const { error } = await supabase.rpc("update_youtube_upload_metadata", {
    p_upload_id: upload.id,
    p_title: parsed.data.title,
    p_description: parsed.data.description,
  });
  if (error) return { error: friendlyError(error, "Could not save the YouTube metadata.") };
  refreshYoutubeAdmin();
  const successMessage =
    upload.status === "published"
      ? upload.upload_method === "manual"
        ? "Metadata saved. Copy the updated title/description into YouTube Studio if you want the live video to match."
        : websiteOnly
          ? "Metadata saved locally. The website-only exception is active, so the live YouTube video metadata was not changed."
          : "Description saved and updated on YouTube."
      : "Description preview saved. Use Copy Title and Copy Description for YouTube Studio.";
  return { success: successMessage };
}

export async function refreshYoutubeDescriptionAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const parsedId = z.uuid().safeParse(formData.get("uploadId"));
  if (!parsedId.success) return { error: "Invalid upload." };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, parsedId.data);
  if (!upload) return { error: "Upload not found." };
  const work = await loadWorkAttribution(supabase, upload.work_type, (upload.work_type === "film" ? upload.film_id : upload.episode_id) as string);
  if (!work) return { error: "Work no longer exists." };
  const description = descriptionFromWork(work);
  const websiteOnly = await uploadIsWebsiteOnly(supabase, upload);
  if (upload.status === "published" && upload.upload_method === "automatic" && !websiteOnly) {
    try {
      const { accessToken } = await getYoutubeAccessToken();
      if (!upload.video_id) return { error: "No YouTube video id stored." };
      await updateYoutubeVideo({ accessToken, videoId: upload.video_id, title: work.title.slice(0, 200), description });
      await recordYoutubeApiSuccess("videos.update_description");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not update the live YouTube description.";
      await recordYoutubeApiError("videos.update_description", message);
      return { error: message };
    }
  }
  const { error } = await supabase.rpc("update_youtube_upload_metadata", {
    p_upload_id: upload.id,
    p_title: work.title.slice(0, 200),
    p_description: description,
  });
  if (error) return { error: friendlyError(error, "Could not refresh the description.") };
  refreshYoutubeAdmin();
  return {
    success:
      upload.status === "published" && upload.upload_method === "manual"
        ? "Description regenerated. Copy the updated title and description into YouTube Studio if needed."
        : websiteOnly
          ? "Description regenerated locally. The website-only exception is active, so the live YouTube description was not changed."
          : "Description regenerated from current creator profile, links and credits.",
  };
}

async function verifyVideoWithOfficialChannel(videoId: string): Promise<{
  channelId: string;
  metadata: NonNullable<Awaited<ReturnType<typeof fetchYoutubeVideoMetadata>>>;
}> {
  if (!getYoutubeConfig()) {
    throw new YoutubeApiError("YouTube OAuth is not configured; ask the owner to add credentials.", 503, "youtube_not_configured");
  }
  const { channelId, accessToken } = await getYoutubeAccessToken();
  const metadata = await fetchYoutubeVideoMetadata({ accessToken, videoId });
  if (!metadata) {
    throw new YoutubeApiError(
      "Video not found for the connected official channel. Check the URL and that the video was uploaded by the official Indie Society channel.",
      404,
      "video_not_found",
    );
  }
  if (metadata.channelId !== channelId) {
    throw new YoutubeApiError(
      `This video belongs to "${metadata.channelTitle || metadata.channelId || "another channel"}", not the connected official Indie Society channel.`,
      409,
      "channel_mismatch",
    );
  }
  return { channelId, metadata };
}

export async function linkManualYoutubeUploadAction(
  _prev: YoutubeActionState,
  formData: FormData,
): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const schema = z.object({
    uploadId: z.uuid(),
    url: z.string().trim().min(1, "Paste the official YouTube video URL.").max(2048),
  });
  const parsed = schema.safeParse({
    uploadId: formData.get("uploadId"),
    url: formData.get("url"),
  });
  if (!parsed.success) {
    return { fieldErrors: fieldErrors(parsed.error) };
  }
  const youtubeUrl = parseYoutubeVideoUrl(parsed.data.url);
  if (!youtubeUrl) {
    return {
      error:
        "Enter a valid https://www.youtube.com/watch?v=… or https://youtu.be/… URL for the video uploaded to the official Indie Society channel.",
    };
  }
  const supabase = await createClient();
  const upload = await loadUpload(supabase, parsed.data.uploadId);
  if (!upload) return { error: "Upload not found." };
  if (upload.upload_method !== "manual") {
    return { error: "This upload record uses automatic uploads; link the video through the automatic workflow." };
  }
  if (!["queued", "failed", "ready_for_publication", "unpublished"].includes(upload.status)) {
    return { error: `A manual YouTube URL cannot be linked while upload status is ${upload.status}.` };
  }
  if (!upload.rights_approved_by || !upload.rights_approved_at) {
    return { error: "Confirm staff rights review before verifying or linking the official YouTube URL." };
  }
  if (await uploadIsWebsiteOnly(supabase, upload)) return { error: WEBSITE_ONLY_YOUTUBE_ERROR };
  try {
    const { channelId, metadata } = await verifyVideoWithOfficialChannel(youtubeUrl.videoId);
    const { error } = await supabase.rpc("link_manual_youtube_upload", {
      p_upload_id: upload.id,
      p_video_id: metadata.id,
      p_video_url: youtubeUrl.canonicalUrl,
      p_channel_id: channelId,
      p_privacy_status: metadata.privacyStatus,
    });
    if (error) return { error: friendlyError(error, "Could not link the manual YouTube upload.") };
    await recordYoutubeApiSuccess("videos.list_manual_verification");
    refreshYoutubeAdmin();
    const privacyNote =
      metadata.privacyStatus === "public"
        ? "The YouTube video is Public and ready for explicit publication on Indie Society."
        : `The YouTube video is currently ${metadata.privacyStatus}. Set it to Public in YouTube Studio and verify again before publishing the Indie Society embed.`;
    return {
      success: `Verified official channel "${metadata.channelTitle}" and linked video ${metadata.id}. ${privacyNote}`,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "YouTube ownership verification failed.";
    await recordYoutubeApiError("videos.list_manual_verification", message);
    return { error: message };
  }
}

export async function recordManualYoutubeQualityAction(
  _prev: YoutubeActionState,
  formData: FormData,
): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const schema = z.object({
    uploadId: z.uuid(),
    sourceResolution: z.string().trim().min(1).max(120),
    uploadedResolution: z.string().trim().min(1).max(120),
    verifiedPlaybackResolution: z.string().trim().min(1).max(120),
  });
  const parsed = schema.safeParse({
    uploadId: formData.get("uploadId"),
    sourceResolution: formData.get("sourceResolution"),
    uploadedResolution: formData.get("uploadedResolution"),
    verifiedPlaybackResolution: formData.get("verifiedPlaybackResolution"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const qualityErrors = validateQualityRecordForPublish({
    sourceResolution: parsed.data.sourceResolution,
    uploadedResolution: parsed.data.uploadedResolution,
    verifiedPlaybackResolution: parsed.data.verifiedPlaybackResolution,
  });
  if (qualityErrors.length > 0) return { error: qualityErrors.join(" ") };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, parsed.data.uploadId);
  if (!upload) return { error: "Upload not found." };
  if (upload.upload_method !== "manual") {
    return { error: "This upload record uses automatic uploads; use the automatic quality workflow." };
  }
  if (await uploadIsWebsiteOnly(supabase, upload)) return { error: WEBSITE_ONLY_YOUTUBE_ERROR };
  const { error } = await supabase.rpc("record_youtube_upload_quality", {
    p_upload_id: upload.id,
    p_source_resolution: parsed.data.sourceResolution,
    p_uploaded_resolution: parsed.data.uploadedResolution,
    p_verified_playback_resolution: parsed.data.verifiedPlaybackResolution,
    p_quality_metadata: { recorded_via: "admin_ui" },
  });
  if (error) return { error: friendlyError(error, "Could not record the YouTube quality verification.") };
  refreshYoutubeAdmin();
  return {
    success:
      "Quality verification recorded. Source, uploaded and YouTube playback resolutions are saved; publication is now allowed once the video is public and linked.",
  };
}

export async function publishManualYoutubeUploadAction(
  _prev: YoutubeActionState,
  formData: FormData,
): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const parsedId = z.uuid().safeParse(formData.get("uploadId"));
  if (!parsedId.success) return { error: "Invalid upload." };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, parsedId.data);
  if (!upload) return { error: "Upload not found." };
  if (upload.upload_method !== "manual") {
    return { error: "This upload record uses automatic uploads; use the automatic publication workflow." };
  }
  if (!["ready_for_publication", "unpublished"].includes(upload.status)) {
    return { error: `A manual upload can only be published from ready_for_publication or unpublished (currently ${upload.status}).` };
  }
  if (!upload.video_id) return { error: "Verify and link the official YouTube video URL first." };
  if (await uploadIsWebsiteOnly(supabase, upload)) return { error: WEBSITE_ONLY_YOUTUBE_ERROR };
  if (!upload.quality_recorded_at || !upload.source_resolution || !upload.uploaded_resolution || !upload.verified_playback_resolution) {
    return { error: "Record source, uploaded and verified YouTube playback quality before publication." };
  }
  const qualityErrors = validateQualityRecordForPublish({
    sourceResolution: upload.source_resolution,
    uploadedResolution: upload.uploaded_resolution,
    verifiedPlaybackResolution: upload.verified_playback_resolution,
  });
  if (qualityErrors.length > 0) return { error: qualityErrors.join(" ") };
  try {
    const { channelId, metadata } = await verifyVideoWithOfficialChannel(upload.video_id);
    const { error: verifyError } = await supabase.rpc("verify_manual_youtube_upload", {
      p_upload_id: upload.id,
      p_channel_id: channelId,
      p_privacy_status: metadata.privacyStatus,
    });
    if (verifyError) return { error: friendlyError(verifyError, "Could not refresh official video verification.") };
    await recordYoutubeApiSuccess("videos.list_manual_publish_check");
    if (metadata.privacyStatus !== "public") {
      refreshYoutubeAdmin();
      return {
        error: `The YouTube video is currently ${metadata.privacyStatus}. Set it to Public in YouTube Studio, then publish again.`,
      };
    }
    const { error } = await supabase.rpc("publish_manual_youtube_upload", { p_upload_id: upload.id });
    if (error) return { error: friendlyError(error, "Could not publish the official manual YouTube upload.") };
    refreshYoutubeAdmin();
    return { success: "Verified official YouTube video published as the official embed on the work page." };
  } catch (error) {
    const message = error instanceof Error ? error.message : "YouTube verification failed.";
    await recordYoutubeApiError("videos.list_manual_publish_check", message);
    return { error: message };
  }
}

export async function unpublishManualYoutubeUploadAction(
  _prev: YoutubeActionState,
  formData: FormData,
): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const parsedId = z.uuid().safeParse(formData.get("uploadId"));
  if (!parsedId.success) return { error: "Invalid upload." };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, parsedId.data);
  if (!upload || upload.upload_method !== "manual") return { error: "Manual upload not found." };
  if (upload.status !== "published") return { error: "Only a published manual upload can be unpublished." };
  const { error } = await supabase.rpc("mark_youtube_upload_state", {
    p_upload_id: upload.id,
    p_expected_status: "published",
    p_new_status: "unpublished",
  });
  if (error) return { error: friendlyError(error, "Could not hide the official manual YouTube embed.") };
  refreshYoutubeAdmin();
  return {
    success:
      "Official YouTube embed hidden from Indie Society. If needed, also set the video to Private or Unlisted in YouTube Studio.",
  };
}

export async function completeManualYoutubeRemovalAction(
  _prev: YoutubeActionState,
  formData: FormData,
): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  const parsedId = z.uuid().safeParse(formData.get("uploadId"));
  if (!parsedId.success) return { error: "Invalid upload." };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, parsedId.data);
  if (!upload || upload.upload_method !== "manual") return { error: "Manual upload not found." };
  if (upload.status !== "removal_requested") {
    return { error: "Only a removal-requested manual upload can be marked removed." };
  }
  const { error } = await supabase.rpc("mark_youtube_upload_state", {
    p_upload_id: upload.id,
    p_expected_status: "removal_requested",
    p_new_status: "removed",
  });
  if (error) return { error: friendlyError(error, "Could not record manual upload removal.") };
  refreshYoutubeAdmin();
  return {
    success:
      "Manual upload recorded as removed and hidden from Indie Society. Confirm the video is private or deleted in YouTube Studio.",
  };
}

export async function initiateYoutubeUploadAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  if (!automaticYoutubeUploadsEnabled()) {
    return { error: "Automatic YouTube uploads are disabled by the server feature flag." };
  }
  const parsedId = z.uuid().safeParse(formData.get("uploadId"));
  if (!parsedId.success) return { error: "Invalid upload." };
  if (!getYoutubeConfig()) return { error: "YouTube OAuth is not configured. Ask the owner to add credentials." };
  const summary = await getYoutubeConnectionSummary();
  if (!summary.connected || !summary.channelId) return { error: "Connect the official Indie Society YouTube channel first." };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, parsedId.data);
  if (!upload) return { error: "Upload not found." };
  if (upload.upload_method !== "automatic") return { error: "This upload record uses the manual workflow." };
  if (upload.status !== "queued" && upload.status !== "failed") return { error: `Upload is ${upload.status}; retry is not allowed from this state.` };
  if (await uploadIsWebsiteOnly(supabase, upload)) return { error: WEBSITE_ONLY_YOUTUBE_ERROR };
  if (!upload.source_url) return { error: "Add a direct https:// video source URL before uploading." };
  const { error: startError } = await supabase.rpc("mark_youtube_upload_state", {
    p_upload_id: upload.id,
    p_expected_status: upload.status,
    p_new_status: "uploading",
    p_channel_id: summary.channelId,
  });
  if (startError) return { error: friendlyError(startError, "Could not start the upload.") };
  try {
    const { accessToken } = await getYoutubeAccessToken();
    const result = await uploadVideoResumable({
      accessToken,
      metadata: {
        title: upload.title,
        description: upload.description,
        privacyStatus: "private",
      },
      sourceUrl: upload.source_url,
    });
    const { error: finishError } = await supabase.rpc("mark_youtube_upload_state", {
      p_upload_id: upload.id,
      p_expected_status: "uploading",
      p_new_status: "private_uploaded",
      p_video_id: result.videoId,
      p_video_url: result.url,
    });
    if (finishError) {
      await recordYoutubeApiError("videos.insert", `YouTube confirmed video ${result.videoId} but DB update failed`);
      return { error: `YouTube confirmed video ${result.videoId} but the database update failed: ${friendlyError(finishError, "save failed")}.` };
    }
    await recordYoutubeApiSuccess("videos.insert");
    refreshYoutubeAdmin();
    return { success: `Private upload created on YouTube (${result.videoId}). Review it before explicit publication.` };
  } catch (error) {
    const message = error instanceof Error ? error.message : "YouTube upload failed";
    await recordYoutubeApiError("videos.insert", message);
    await supabase.rpc("mark_youtube_upload_state", {
      p_upload_id: upload.id,
      p_expected_status: "uploading",
      p_new_status: "failed",
      p_error: message.slice(0, 2000),
    });
    refreshYoutubeAdmin();
    return { error: message };
  }
}

export async function markYoutubeReadyAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  if (!automaticYoutubeUploadsEnabled()) {
    return { error: "Automatic YouTube uploads are disabled by the server feature flag." };
  }
  const id = z.uuid().safeParse(formData.get("uploadId"));
  if (!id.success) return { error: "Invalid upload." };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, id.data);
  if (!upload) return { error: "Upload not found." };
  if (upload.upload_method !== "automatic") return { error: "This upload record uses the manual workflow." };
  if (await uploadIsWebsiteOnly(supabase, upload)) return { error: WEBSITE_ONLY_YOUTUBE_ERROR };
  const { error } = await supabase.rpc("mark_youtube_upload_state", {
    p_upload_id: upload.id,
    p_expected_status: "private_uploaded",
    p_new_status: "ready_for_publication",
  });
  if (error) return { error: friendlyError(error, "Could not mark ready for publication.") };
  refreshYoutubeAdmin();
  return { success: "Private upload reviewed and marked ready for explicit publication." };
}

export async function publishYoutubeUploadAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  if (!automaticYoutubeUploadsEnabled()) {
    return { error: "Automatic YouTube uploads are disabled by the server feature flag." };
  }
  const id = z.uuid().safeParse(formData.get("uploadId"));
  if (!id.success) return { error: "Invalid upload." };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, id.data);
  if (!upload) return { error: "Upload not found." };
  if (upload.upload_method !== "automatic") return { error: "This upload record uses the manual workflow." };
  if (!upload.video_id) return { error: "No private YouTube upload exists." };
  if (await uploadIsWebsiteOnly(supabase, upload)) return { error: WEBSITE_ONLY_YOUTUBE_ERROR };
  const { error: startError } = await supabase.rpc("mark_youtube_upload_state", {
    p_upload_id: upload.id,
    p_expected_status: "ready_for_publication",
    p_new_status: "publishing",
  });
  if (startError) return { error: friendlyError(startError, "Could not begin publication.") };
  try {
    const { accessToken } = await getYoutubeAccessToken();
    await updateYoutubeVideo({
      accessToken,
      videoId: upload.video_id,
      title: upload.title,
      description: upload.description,
      privacyStatus: "public",
    });
    await recordYoutubeApiSuccess("videos.update_visibility_public");
    const { error: finishError } = await supabase.rpc("mark_youtube_upload_state", {
      p_upload_id: upload.id,
      p_expected_status: "publishing",
      p_new_status: "published",
    });
    if (finishError) return { error: friendlyError(finishError, "YouTube published the video but the database update failed.") };
    refreshYoutubeAdmin();
    return { success: "Upload explicitly published on YouTube. Official embed now available on the work page." };
  } catch (error) {
    const message = error instanceof Error ? error.message : "YouTube publication failed";
    await recordYoutubeApiError("videos.update_visibility_public", message);
    await supabase.rpc("revert_youtube_publication_error", {
      p_upload_id: upload.id,
      p_error: message.slice(0, 2000),
    });
    refreshYoutubeAdmin();
    return { error: `YouTube publication was blocked or failed: ${message}. The private upload remains stored and no public publication was claimed.` };
  }
}

export async function unpublishYoutubeUploadAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  if (!automaticYoutubeUploadsEnabled()) {
    return { error: "Automatic YouTube uploads are disabled by the server feature flag." };
  }
  const id = z.uuid().safeParse(formData.get("uploadId"));
  if (!id.success) return { error: "Invalid upload." };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, id.data);
  if (!upload || upload.status !== "published" || !upload.video_id) return { error: "Only a published YouTube upload can be unpublished." };
  try {
    const { accessToken } = await getYoutubeAccessToken();
    await updateYoutubeVideo({
      accessToken,
      videoId: upload.video_id,
      title: upload.title,
      description: upload.description,
      privacyStatus: "private",
    });
    await recordYoutubeApiSuccess("videos.update_visibility_private");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not make the YouTube video private.";
    await recordYoutubeApiError("videos.update_visibility_private", message);
    return { error: message };
  }
  const { error } = await supabase.rpc("mark_youtube_upload_state", {
    p_upload_id: upload.id,
    p_expected_status: "published",
    p_new_status: "unpublished",
  });
  if (error) return { error: friendlyError(error, "YouTube video made private but the database update failed.") };
  refreshYoutubeAdmin();
  return { success: "Upload unpublished (made private on YouTube and removed from official embed)." };
}

export async function completeYoutubeRemovalAction(_prev: YoutubeActionState, formData: FormData): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };
  if (!automaticYoutubeUploadsEnabled()) {
    return { error: "Automatic YouTube uploads are disabled by the server feature flag." };
  }
  const id = z.uuid().safeParse(formData.get("uploadId"));
  if (!id.success) return { error: "Invalid upload." };
  const supabase = await createClient();
  const upload = await loadUpload(supabase, id.data);
  if (!upload || upload.status !== "removal_requested") return { error: "Only a removal-requested upload can be marked removed." };
  if (upload.video_id) {
    try {
      const { accessToken } = await getYoutubeAccessToken();
      await deleteYoutubeVideo({ accessToken, videoId: upload.video_id });
      await recordYoutubeApiSuccess("videos.delete");
    } catch (error) {
      const message = error instanceof Error ? error.message : "API error";
      await recordYoutubeApiError("videos.delete", message);
      return { error: `Could not remove the YouTube video: ${message}` };
    }
  }
  const { error } = await supabase.rpc("mark_youtube_upload_state", {
    p_upload_id: upload.id,
    p_expected_status: "removal_requested",
    p_new_status: "removed",
  });
  if (error) return { error: friendlyError(error, "Could not record removal.") };
  refreshYoutubeAdmin();
  return { success: "YouTube upload made private and recorded as removed." };
}

export async function disconnectYoutubeAction(): Promise<YoutubeActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canAdminister(ctx.profile.role)) return { error: "Administrator access required." };
  await disconnectYoutubeChannel();
  refreshYoutubeAdmin();
  return { success: "YouTube channel disconnected and stored tokens revoked." };
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { avatarUpdateSchema, filmmakerProfileSchema, profileSettingsSchema } from "@/lib/validation/profile";
import { reportSchema } from "@/lib/validation/community";
import { emptyToNull } from "@/lib/validation/urls";
import { safeRedirectPath } from "@/lib/utils/format";
import { isAllowedImageExtension } from "@/lib/utils/storage";
import { revalidatePublicContent } from "@/lib/cache/public-content";
import { prepareAvatarPublication, removePublishedArtwork } from "@/lib/media/publication-runtime";
import type { ActionResult } from "@/types/domain";

function fieldErrors(error: z.ZodError): Record<string, string[]> {
  const flat = z.flattenError(error) as { fieldErrors: Record<string, string[] | undefined> };
  const out: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(flat.fieldErrors)) {
    if (value && value.length > 0) out[key] = value;
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Favorites                                                                  */
/* -------------------------------------------------------------------------- */

export async function toggleFavoriteAction(
  filmId: string,
  slug: string,
  save: boolean,
): Promise<{ ok: boolean; saved?: boolean; error?: string; requiresAuth?: boolean }> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, requiresAuth: true, error: "Sign in to save films to your watchlist." };

  const parsed = z.uuid().safeParse(filmId);
  if (!parsed.success) return { ok: false, error: "Invalid film." };

  const supabase = await createClient();
  if (save) {
    const { error } = await supabase.from("user_favorites").insert({ user_id: ctx.user.id, film_id: filmId });
    // A duplicate means the film is already saved — treat it as success.
    if (error && error.code !== "23505") {
      return { ok: false, error: "We couldn't save that film right now. Please try again." };
    }
  } else {
    const { error } = await supabase
      .from("user_favorites")
      .delete()
      .eq("user_id", ctx.user.id)
      .eq("film_id", filmId);
    if (error) {
      return { ok: false, error: "We couldn't remove that film right now. Please try again." };
    }
  }
  revalidatePath(`/films/${slug}`);
  revalidatePath("/dashboard/watchlist");
  revalidatePath("/dashboard");
  return { ok: true, saved: save };
}

export async function toggleSeriesFavoriteAction(
  seriesId: string,
  slug: string,
  save: boolean,
): Promise<{ ok: boolean; saved?: boolean; error?: string; requiresAuth?: boolean }> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, requiresAuth: true, error: "Sign in to save series to your watchlist." };
  const parsed = z.uuid().safeParse(seriesId);
  if (!parsed.success) return { ok: false, error: "Invalid series." };
  const supabase = await createClient();
  if (save) {
    const { error } = await supabase
      .from("user_series_favorites")
      .insert({ user_id: ctx.user.id, series_id: parsed.data });
    if (error && error.code !== "23505") {
      return { ok: false, error: "We couldn't save that series right now. Please try again." };
    }
  } else {
    const { error } = await supabase
      .from("user_series_favorites")
      .delete()
      .eq("user_id", ctx.user.id)
      .eq("series_id", parsed.data);
    if (error) return { ok: false, error: "We couldn't remove that series right now. Please try again." };
  }
  revalidatePath(`/series/${slug}`);
  revalidatePath("/series");
  revalidatePath("/dashboard/watchlist");
  revalidatePath("/dashboard");
  return { ok: true, saved: save };
}

/* -------------------------------------------------------------------------- */
/* Reports                                                                    */
/* -------------------------------------------------------------------------- */

export interface ReportFormState {
  success?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

export async function submitReportAction(_prev: ReportFormState, formData: FormData): Promise<ReportFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in to report content." };

  const parsed = reportSchema.safeParse({
    targetType: formData.get("targetType"),
    targetId: formData.get("targetId"),
    reason: formData.get("reason"),
    details: formData.get("details") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.from("reports").insert({
    target_type: parsed.data.targetType,
    target_id: parsed.data.targetId,
    reporter_id: ctx.user.id,
    reason: parsed.data.reason,
    details: emptyToNull(parsed.data.details),
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "You already have an open report for this content. Our moderators will review it." };
    }
    if (error.code === "54000" || error.message.toLowerCase().includes("rate limit")) {
      return { error: "You have submitted several reports recently. Please try again later." };
    }
    if (error.message.toLowerCase().includes("not published") || error.message.toLowerCase().includes("not found")) {
      return { error: "This content is no longer available to report." };
    }
    return { error: "We couldn't submit your report right now. Please try again." };
  }

  revalidatePath("/admin/reports");
  return { success: "Thank you. Your report has been sent privately to the moderation team." };
}

/* -------------------------------------------------------------------------- */
/* Notifications                                                              */
/* -------------------------------------------------------------------------- */

export async function markNotificationReadAction(notificationId: string): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Authentication required." };
  const id = z.uuid().safeParse(notificationId);
  if (!id.success) return { ok: false, message: "Invalid notification." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("user_id", ctx.user.id);
  if (error) return { ok: false, message: "Unable to update the notification." };
  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx) return;
  const supabase = await createClient();
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", ctx.user.id)
    .is("read_at", null);
  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard");
}

export async function markNotificationReadFormAction(formData: FormData): Promise<void> {
  const id = String(formData.get("notificationId") ?? "");
  await markNotificationReadAction(id);
}

export async function openNotificationAction(formData: FormData): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  const id = z.uuid().safeParse(formData.get("notificationId"));
  const link = safeRedirectPath(formData.get("linkPath") as string | null, "/dashboard/notifications");
  if (id.success) {
    const supabase = await createClient();
    await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", id.data)
      .eq("user_id", ctx.user.id);
  }
  redirect(link);
}

/* -------------------------------------------------------------------------- */
/* Profile settings                                                           */
/* -------------------------------------------------------------------------- */

export interface SettingsFormState {
  success?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  newUsername?: string;
}

export async function updateProfileAction(
  _prev: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };

  const parsed = profileSettingsSchema.safeParse({
    displayName: formData.get("displayName"),
    username: formData.get("username"),
    bio: formData.get("bio") ?? "",
    location: formData.get("location") ?? "",
    websiteUrl: formData.get("websiteUrl") ?? "",
    socialLinks: {
      instagram: formData.get("social_instagram") ?? "",
      x: formData.get("social_x") ?? "",
      letterboxd: formData.get("social_letterboxd") ?? "",
      youtube: formData.get("social_youtube") ?? "",
      tiktok: formData.get("social_tiktok") ?? "",
      vimeo: formData.get("social_vimeo") ?? "",
    },
    emailNotifications: formData.get("emailNotifications") === "on",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const socials: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed.data.socialLinks)) {
    if (value) socials[key] = value;
  }

  const oldUsername = ctx.profile.username;
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: parsed.data.displayName,
      username: parsed.data.username,
      bio: emptyToNull(parsed.data.bio),
      location: emptyToNull(parsed.data.location),
      website_url: emptyToNull(parsed.data.websiteUrl),
      social_links: socials,
      email_notifications_enabled: parsed.data.emailNotifications,
    })
    .eq("id", ctx.user.id);

  if (error) {
    if (error.code === "23505") {
      return { fieldErrors: { username: ["That username is already taken. Try another one."] } };
    }
    if (error.code === "23514") {
      return { error: "Some of those details are not in the expected format. Check each field and try again." };
    }
    return { error: "We couldn't save your profile right now. Please try again." };
  }

  const newUsername = parsed.data.username;
  revalidatePublicContent();
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard");
  revalidatePath(`/members/${oldUsername}`);
  revalidatePath(`/members/${newUsername}`);
  revalidatePath(`/filmmakers/${oldUsername}`);
  revalidatePath(`/filmmakers/${newUsername}`);
  revalidatePath("/filmmakers");
  revalidatePath("/", "layout");

  return {
    success: "Profile updated.",
    newUsername: newUsername !== oldUsername ? newUsername : undefined,
  };
}

export async function updateAvatarAction(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };

  const parsed = avatarUpdateSchema.safeParse({ avatarPath: formData.get("avatarPath") });
  if (!parsed.success) return { error: "Invalid image path. Please upload the image again." };
  if (!parsed.data.avatarPath.startsWith(`${ctx.user.id}/`) || !isAllowedImageExtension(parsed.data.avatarPath)) {
    return { error: "Invalid image path. Please upload the image again." };
  }

  const supabase = await createClient();
  const previous = ctx.profile.avatar_path;
  const prepared = await prepareAvatarPublication(supabase, parsed.data.avatarPath, ctx.user.id);
  if (!prepared) return { error: "We couldn't prepare your profile photo. Please try again." };
  const { error } = await supabase
    .from("profiles")
    .update({ avatar_path: prepared })
    .eq("id", ctx.user.id);
  if (error) {
    if (prepared !== parsed.data.avatarPath) await removePublishedArtwork(supabase, "avatars", [prepared]);
    return { error: "We couldn't save your photo right now. Please try again." };
  }

  if (prepared !== parsed.data.avatarPath) await removePublishedArtwork(supabase, "avatars", [parsed.data.avatarPath]);
  if (previous && previous !== prepared && previous.startsWith(`${ctx.user.id}/`)) {
    // Best-effort cleanup of the replaced avatar; failures are harmless.
    await removePublishedArtwork(supabase, "avatars", [previous]);
  }

  revalidatePublicContent();
  revalidatePath("/dashboard/settings");
  revalidatePath("/", "layout");
  return { success: "Profile photo updated." };
}

export async function removeAvatarAction(): Promise<SettingsFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };
  const supabase = await createClient();
  const previous = ctx.profile.avatar_path;
  const { error } = await supabase.from("profiles").update({ avatar_path: null }).eq("id", ctx.user.id);
  if (error) return { error: "We couldn't remove your photo right now. Please try again." };
  if (previous && previous.startsWith(`${ctx.user.id}/`)) {
    await removePublishedArtwork(supabase, "avatars", [previous]);
  }
  revalidatePublicContent();
  revalidatePath("/dashboard/settings");
  revalidatePath("/", "layout");
  return { success: "Profile photo removed." };
}

/* -------------------------------------------------------------------------- */
/* Filmmaker profile                                                          */
/* -------------------------------------------------------------------------- */

export async function saveFilmmakerProfileAction(
  _prev: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };

  const parsed = filmmakerProfileSchema.safeParse({
    professionalName: formData.get("professionalName"),
    biography: formData.get("biography"),
    publicLocation: formData.get("publicLocation") ?? "",
    websiteUrl: formData.get("websiteUrl") ?? "",
    imdbUrl: formData.get("imdbUrl") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const fields = {
    professional_name: parsed.data.professionalName,
    biography: parsed.data.biography,
    public_location: emptyToNull(parsed.data.publicLocation),
    website_url: emptyToNull(parsed.data.websiteUrl),
    imdb_url: emptyToNull(parsed.data.imdbUrl),
  };

  // Insert and update are separate so column-level UPDATE privileges stay narrow
  // (a PostgREST upsert would require table-level UPDATE on filmmaker_profiles).
  const { data: existing } = await supabase
    .from("filmmaker_profiles")
    .select("user_id")
    .eq("user_id", ctx.user.id)
    .maybeSingle();

  const { error } = existing
    ? await supabase.from("filmmaker_profiles").update(fields).eq("user_id", ctx.user.id)
    : await supabase.from("filmmaker_profiles").insert({ user_id: ctx.user.id, ...fields });

  if (error) {
    return { error: "We couldn't save your filmmaker profile right now. Please try again." };
  }

  revalidatePublicContent();
  revalidatePath("/dashboard/filmmaker");
  revalidatePath("/dashboard");
  revalidatePath("/filmmakers");
  revalidatePath(`/filmmakers/${ctx.profile.username}`);
  revalidatePath("/", "layout");
  return { success: "Filmmaker profile saved." };
}

export async function deactivateFilmmakerProfileAction(): Promise<SettingsFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };

  const supabase = await createClient();
  const { count } = await supabase
    .from("films")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ctx.user.id)
    .neq("moderation_status", "draft");

  if ((count ?? 0) > 0) {
    return {
      error:
        "You cannot deactivate your filmmaker profile while you have films in review, approved or published. Contact the moderation team if you need help.",
    };
  }

  const { error } = await supabase.from("filmmaker_profiles").delete().eq("user_id", ctx.user.id);
  if (error) return { error: "We couldn't deactivate your filmmaker profile right now. Please try again." };

  revalidatePublicContent();
  revalidatePath("/dashboard/filmmaker");
  revalidatePath("/dashboard");
  revalidatePath("/filmmakers");
  revalidatePath("/", "layout");
  return { success: "Filmmaker profile deactivated. Your account is now a member account." };
}

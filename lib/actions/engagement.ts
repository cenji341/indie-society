"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthContext } from "@/lib/auth/session";
import { canAdminister, canModerate } from "@/lib/permissions/roles";
import {
  accountDeletionRequestSchema,
  accountDeletionResolutionSchema,
  feedbackSchema,
  feedbackUpdateSchema,
  playbackProgressSchema,
} from "@/lib/validation/engagement";
import { emptyToNull } from "@/lib/validation/urls";
import { revalidatePublicContent } from "@/lib/cache/public-content";

function fieldErrors(error: z.ZodError): Record<string, string[]> {
  const flat = z.flattenError(error) as { fieldErrors: Record<string, string[] | undefined> };
  const out: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(flat.fieldErrors)) {
    if (value && value.length > 0) out[key] = value;
  }
  return out;
}

function normalizeError(error: { message?: string; code?: string }, fallback: string): string {
  const message = (error.message ?? "").trim().toLowerCase();
  if (error.code === "54000" || message.includes("rate limit")) {
    return "You have sent several messages recently. Please wait a little before trying again.";
  }
  if (message.includes("film not available")) {
    return "That film is no longer available for public feedback.";
  }
  if (error.code === "42501" || message.includes("row-level security") || message.includes("permission")) {
    return "You don't have permission to do that.";
  }
  return fallback;
}

/* -------------------------------------------------------------------------- */
/* Playback progress                                                          */
/* -------------------------------------------------------------------------- */

export interface ProgressActionResult {
  ok: boolean;
  requiresAuth?: boolean;
  error?: string;
}

export async function savePlaybackProgressAction(input: {
  filmId: string;
  positionSeconds: number;
  durationSeconds: number;
  completed: boolean;
}): Promise<ProgressActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, requiresAuth: true };

  const parsed = playbackProgressSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid playback progress." };
  const { filmId, episodeId, positionSeconds, durationSeconds, completed } = parsed.data;

  const supabase = await createClient();
  const { error } = filmId
    ? await supabase.from("user_film_progress").upsert(
        {
          user_id: ctx.user.id,
          film_id: filmId,
          position_seconds: positionSeconds,
          duration_seconds: durationSeconds,
          completed,
        },
        { onConflict: "user_id,film_id" },
      )
    : await supabase.from("user_episode_progress").upsert(
        {
          user_id: ctx.user.id,
          episode_id: episodeId as string,
          position_seconds: positionSeconds,
          duration_seconds: durationSeconds,
          completed,
        },
        { onConflict: "user_id,episode_id" },
      );
  if (error) {
    return { ok: false, error: normalizeError(error, "Unable to save your viewing progress.") };
  }
  if (completed) {
    revalidatePath("/dashboard");
    revalidatePath("/");
  }
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Public feedback / takedown reporting                                       */
/* -------------------------------------------------------------------------- */

export interface FeedbackFormState {
  success?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

async function submitterHash(): Promise<string> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for") ?? "";
  const ip = (forwarded.split(",")[0] || headerList.get("x-real-ip") || "unknown").trim();
  const secret =
    process.env.FEEDBACK_RATE_LIMIT_SALT || process.env.CRON_SECRET || "indie-society-feedback-rate-limit";
  return createHash("sha256").update(`${ip}|${secret}`).digest("hex");
}

export async function submitFeedbackAction(
  _prev: FeedbackFormState,
  formData: FormData,
): Promise<FeedbackFormState> {
  const parsed = feedbackSchema.safeParse({
    category: formData.get("category"),
    subject: formData.get("subject"),
    message: formData.get("message"),
    replyEmail: formData.get("replyEmail") ?? "",
    pagePath: formData.get("pagePath") ?? "",
    filmId: formData.get("filmId") ?? "",
    website: formData.get("website") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  // Honeypot: silently accept without writing when a bot fills the hidden field.
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return { success: "Thank you — your message has been sent privately to the Indie Society team." };
  }

  const ctx = await getAuthContext();
  const hash = await submitterHash();

  // Clients have no INSERT grant/policy on feedback_submissions; the validated
  // server action writes with the server-only key after hashing the IP. Never
  // expose this error detail (which would only mean missing server config).
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return { error: "Feedback is temporarily unavailable. Please try again shortly." };
  }

  const { error } = await admin.from("feedback_submissions").insert({
    user_id: ctx ? ctx.user.id : null,
    category: parsed.data.category,
    subject: parsed.data.subject,
    message: parsed.data.message,
    reply_email: emptyToNull(parsed.data.replyEmail),
    page_path: emptyToNull(parsed.data.pagePath),
    film_id: parsed.data.filmId ? parsed.data.filmId : null,
    submitter_hash: hash,
    status: "open",
  });

  if (error) {
    return { error: normalizeError(error, "We couldn't send your message right now. Please try again.") };
  }

  revalidatePath("/admin/feedback");
  return {
    success:
      "Thank you — your message has been sent privately to the Indie Society team. We review reports by hand and will reply if you left an email address.",
  };
}

/* -------------------------------------------------------------------------- */
/* Account deletion requests                                                  */
/* -------------------------------------------------------------------------- */

export interface AccountDeletionFormState {
  success?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

export async function requestAccountDeletionAction(
  _prev: AccountDeletionFormState,
  formData: FormData,
): Promise<AccountDeletionFormState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };

  const parsed = accountDeletionRequestSchema.safeParse({
    reason: formData.get("reason") ?? "",
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.from("account_deletion_requests").insert({
    user_id: ctx.user.id,
    reason: emptyToNull(parsed.data.reason),
  });

  if (error) {
    if (error.code === "23505") {
      return { success: "You already have a pending account deletion request. Staff will review it." };
    }
    return { error: normalizeError(error, "We couldn't record your deletion request right now. Please try again.") };
  }

  revalidatePath("/dashboard/settings");
  revalidatePath("/admin/users");
  return {
    success:
      "Your deletion request has been recorded privately. Staff will verify your identity and follow up before any account data is removed.",
  };
}

export interface AdminActionState {
  ok?: boolean;
  success?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

export async function resolveAccountDeletionAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };
  if (!canAdminister(ctx.profile.role)) return { error: "Administrator access required." };

  const parsed = accountDeletionResolutionSchema.safeParse({
    requestId: formData.get("requestId"),
    status: formData.get("status"),
    notes: formData.get("notes") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_resolve_account_deletion", {
    p_request_id: parsed.data.requestId,
    p_status: parsed.data.status,
    p_notes: parsed.data.notes || null,
  });
  if (error) {
    return { error: normalizeError(error, "We couldn't update that deletion request.") };
  }

  revalidatePublicContent();
  revalidatePath("/admin/users");
  revalidatePath("/admin/audit");
  return { ok: true, success: "Deletion request updated." };
}

/* -------------------------------------------------------------------------- */
/* Staff feedback triage                                                      */
/* -------------------------------------------------------------------------- */

export async function updateFeedbackAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Your session has expired. Please sign in again." };
  if (!canModerate(ctx.profile.role)) return { error: "Staff access required." };

  const parsed = feedbackUpdateSchema.safeParse({
    feedbackId: formData.get("feedbackId"),
    status: formData.get("status"),
    resolutionNotes: formData.get("resolutionNotes") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase
    .from("feedback_submissions")
    .update({
      status: parsed.data.status,
      resolution_notes: emptyToNull(parsed.data.resolutionNotes),
      handled_by: ctx.user.id,
    })
    .eq("id", parsed.data.feedbackId);
  if (error) {
    return { error: normalizeError(error, "We couldn't update that message.") };
  }

  revalidatePath("/admin/feedback");
  return { ok: true, success: "Feedback updated." };
}

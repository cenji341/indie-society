"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { canAdminister } from "@/lib/permissions/roles";
import {
  websiteOnlyExceptionSchema,
  websiteOnlyRemovalSchema,
  type WebsiteOnlyWorkType,
} from "@/lib/policy/website-only";

export interface WebsiteOnlyActionState {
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
  if (error.code === "42501") return "Administrator access required.";
  if (error.code === "P0002") return message || "Work not found.";
  if (
    message &&
    !message.toLowerCase().includes("row-level security") &&
    !message.toLowerCase().includes("violates") &&
    message.length < 300
  ) {
    return message;
  }
  return fallback;
}

function refreshWebsiteOnlyAdmin(workType: WebsiteOnlyWorkType, targetId: string) {
  revalidatePath("/admin/audit");
  revalidatePath("/admin/youtube");
  revalidatePath("/admin/films");
  revalidatePath("/admin/submissions");
  revalidatePath("/admin/series");
  if (workType === "film") {
    revalidatePath(`/admin/submissions/${targetId}`);
  } else {
    revalidatePath(`/admin/series/${targetId}`);
  }
}

export async function setWebsiteOnlyExceptionAction(
  _prev: WebsiteOnlyActionState,
  formData: FormData,
): Promise<WebsiteOnlyActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canAdminister(ctx.profile.role)) return { error: "Administrator access required." };

  const parsed = websiteOnlyExceptionSchema.safeParse({
    workType: formData.get("workType"),
    targetId: formData.get("targetId"),
    internalNote: formData.get("internalNote") ?? "",
    permissionReference: formData.get("permissionReference") ?? "",
    websitePermissionDocumented:
      formData.get("websitePermissionDocumented") === "on" ||
      formData.get("websitePermissionDocumented") === "true",
    websitePermissionDetails: formData.get("websitePermissionDetails") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const data = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_website_only_exception", {
    p_work_type: data.workType,
    p_film_id: data.workType === "film" ? data.targetId : null,
    p_series_id: data.workType === "series" ? data.targetId : null,
    p_internal_note: data.internalNote,
    p_permission_reference: data.permissionReference || null,
    p_website_permission_documented: true,
    p_website_permission_details: data.websitePermissionDetails,
  });
  if (error) {
    return { error: friendlyError(error, "Could not save the website-only exception. Please try again.") };
  }
  refreshWebsiteOnlyAdmin(data.workType, data.targetId);
  return {
    success:
      "Website-only exception saved. YouTube queue/prepare/confirm/link/verify/publish/automatic upload paths are now blocked for this work; existing upload history is unchanged.",
  };
}

export async function removeWebsiteOnlyExceptionAction(
  _prev: WebsiteOnlyActionState,
  formData: FormData,
): Promise<WebsiteOnlyActionState> {
  const ctx = await getAuthContext();
  if (!ctx) return { error: "Sign in again." };
  if (!canAdminister(ctx.profile.role)) return { error: "Administrator access required." };

  const parsed = websiteOnlyRemovalSchema.safeParse({
    workType: formData.get("workType"),
    targetId: formData.get("targetId"),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const data = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_remove_website_only_exception", {
    p_work_type: data.workType,
    p_film_id: data.workType === "film" ? data.targetId : null,
    p_series_id: data.workType === "series" ? data.targetId : null,
    p_reason: data.reason || null,
  });
  if (error) {
    return { error: friendlyError(error, "Could not remove the website-only exception. Please try again.") };
  }
  refreshWebsiteOnlyAdmin(data.workType, data.targetId);
  return {
    success:
      "Website-only exception removed. This work is Standard again; existing YouTube upload records and publication history were not changed.",
  };
}

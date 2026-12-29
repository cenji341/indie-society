"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import {
  authorizationAcceptanceSchema,
  removalRequestSchema,
  validateRightsDeclarations,
} from "@/lib/validation/authorization";

export interface AuthorizationActionResult {
  ok: boolean;
  authorizationId?: string;
  requestId?: string;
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
  if (error.code === "42501") {
    if (message === "authentication required") return "Your session has expired. Please sign in again.";
    console.error(JSON.stringify({ event: "distribution_action_permission_denied", operation: fallback, code: error.code }));
    return `${fallback} The server rejected this operation. If it persists, contact Indie Society support.`;
  }
  if (error.code === "23505") return "An open request already exists for this work.";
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

async function requestEvidenceHeaders(): Promise<{ ip: string | null; userAgent: string | null }> {
  const headerList = await headers();
  const ipCandidates = [
    headerList.get("x-nf-client-connection-ip"),
    headerList.get("cf-connecting-ip"),
    headerList.get("x-real-ip"),
    (headerList.get("x-forwarded-for") ?? "").split(",")[0],
  ];
  const ip = ipCandidates.map((value) => (value ?? "").trim()).find((value) => value && value.length <= 64) ?? null;
  const userAgent = headerList.get("user-agent");
  return { ip, userAgent: userAgent ? userAgent.slice(0, 500) : null };
}

/**
 * Records an affirmative acceptance of the current YouTube Distribution
 * Agreement for a specific film or episode. The RPC stores the exact agreement
 * text, version, hash, rights declarations, account email and private request
 * evidence; client-supplied text/hash fields are never trusted.
 */
export async function recordWorkAuthorizationAction(input: {
  workType: "film" | "episode";
  filmId?: string | null;
  episodeId?: string | null;
  checkbox1: boolean;
  checkbox2: boolean;
  rights: {
    music: boolean;
    footage: boolean;
    artwork: boolean;
    performances: boolean;
    other_third_party: boolean;
    notes?: string;
  };
}): Promise<AuthorizationActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };
  const parsed = authorizationAcceptanceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrors(parsed.error) };
  if (!validateRightsDeclarations(parsed.data.rights)) {
    return { ok: false, error: "Confirm all required rights declarations before accepting the agreement." };
  }
  const data = parsed.data;
  if (data.workType === "film" && !data.filmId) return { ok: false, error: "Invalid film." };
  if (data.workType === "episode" && !data.episodeId) return { ok: false, error: "Invalid episode." };
  const evidence = await requestEvidenceHeaders();
  const supabase = await createClient();
  const { data: authId, error } = await supabase.rpc("record_distribution_authorization", {
    p_work_type: data.workType,
    p_film_id: data.workType === "film" ? data.filmId : null,
    p_episode_id: data.workType === "episode" ? data.episodeId : null,
    p_checkbox_1: data.checkbox1,
    p_checkbox_2: data.checkbox2,
    p_rights_declarations: data.rights,
    p_ip_address: evidence.ip,
    p_user_agent: evidence.userAgent,
  });
  if (error || !authId) {
    return { ok: false, error: friendlyError(error ?? {}, "We couldn't record your authorization right now.") };
  }
  revalidatePath("/dashboard/films");
  revalidatePath("/dashboard/series");
  revalidatePath("/admin/authorizations");
  return { ok: true, authorizationId: String(authId) };
}

export async function requestContentRemovalAction(
  _prev: AuthorizationActionResult,
  formData: FormData,
): Promise<AuthorizationActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };
  const parsed = removalRequestSchema.safeParse({
    workType: formData.get("workType"),
    filmId: formData.get("filmId") || null,
    episodeId: formData.get("episodeId") || null,
    scope: formData.get("scope"),
    reason: formData.get("reason"),
    details: formData.get("details") ?? "",
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrors(parsed.error) };
  const data = parsed.data;
  const supabase = await createClient();
  const { data: requestId, error } = await supabase.rpc("create_distribution_removal_request", {
    p_work_type: data.workType,
    p_film_id: data.workType === "film" ? (data.filmId ?? null) : null,
    p_episode_id: data.workType === "episode" ? (data.episodeId ?? null) : null,
    p_scope: data.scope,
    p_reason: data.reason,
    p_details: data.details || null,
  });
  if (error || !requestId) {
    return { ok: false, error: friendlyError(error ?? {}, "We couldn't record that request right now.") };
  }
  revalidatePath("/dashboard/films");
  revalidatePath("/dashboard/series");
  revalidatePath("/admin/youtube");
  revalidatePath("/admin/authorizations");
  return { ok: true, requestId: String(requestId) };
}

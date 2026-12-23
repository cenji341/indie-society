"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { canAdminister } from "@/lib/permissions/roles";
import type { ActionResult } from "@/types/domain";

/** Administrator-only retry for a failed transactional email (audited in DB). */
export async function requeueEmailAction(emailId: string): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, message: "Your session has expired. Please sign in again." };
  if (!canAdminister(ctx.profile.role)) return { ok: false, message: "Administrator access required." };
  const parsed = z.uuid().safeParse(emailId);
  if (!parsed.success) return { ok: false, message: "Invalid email record." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_requeue_email", { p_id: parsed.data });
  if (error) {
    if (error.code === "42501") return { ok: false, message: "Administrator access required." };
    if (error.code === "P0002") return { ok: false, message: "Only failed emails can be requeued." };
    return { ok: false, message: "We couldn't requeue that email right now. Please try again." };
  }

  revalidatePath("/admin/emails");
  revalidatePath("/admin/audit");
  return { ok: true };
}

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertEnvironmentSafety } from "@/lib/config/environment";
import { SUPABASE_URL } from "./env";

/**
 * Service-role Supabase client for trusted server-only workers and scripts.
 * NEVER import this module from client components or expose its key to the
 * browser. The running user-facing application does not need it.
 */
export function getServiceRoleKey(): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "";
  return key.trim() ? key.trim() : null;
}

export function createAdminClient(): SupabaseClient {
  assertEnvironmentSafety();
  const key = getServiceRoleKey();
  if (!SUPABASE_URL || !key) {
    throw new Error("Server-side Supabase service credentials are not configured.");
  }
  return createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

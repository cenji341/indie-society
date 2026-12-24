import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { assertEnvironmentSafety } from "@/lib/config/environment";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./env";

let publicClient: ReturnType<typeof createSupabaseClient> | undefined;

/**
 * Anonymous, shared cookie-less client for public read-only queries (catalog,
 * film/series/filmmaker data, sitemap, metadata). Never use for private data.
 */
export function createPublicClient() {
  assertEnvironmentSafety();
  if (!publicClient) {
    publicClient = createSupabaseClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return publicClient;
}

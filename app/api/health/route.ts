import { NextResponse } from "next/server";
import { getSiteUrl, hasProductionSiteUrl, hasSupabaseEnv } from "@/lib/supabase/env";
import { createPublicClient } from "@/lib/supabase/public";
import { readEmailDeliveryConfig } from "@/lib/email/provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/**
 * Minimal public health probe for uptime monitors and deployment smoke tests.
 * Exposes only ok/degraded status and coarse capability flags — no secrets,
 * stack traces, counts of private rows or user data.
 */
export async function GET() {
  const timestamp = new Date().toISOString();
  let database: "ok" | "unavailable" = "unavailable";

  if (hasSupabaseEnv()) {
    try {
      const supabase = createPublicClient();
      const { error } = await supabase.from("genres").select("id", { head: true, count: "exact" }).limit(1);
      if (!error) database = "ok";
    } catch {
      database = "unavailable";
    }
  }

  const emailConfigured = readEmailDeliveryConfig() !== null;
  const cronConfigured = Boolean((process.env.CRON_SECRET ?? "").trim());
  const healthy = database === "ok";

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      service: "indie-society",
      timestamp,
      checks: {
        app: "ok",
        database,
        site_url: hasProductionSiteUrl() ? "configured_https" : "local_or_http_default",
        email_provider: emailConfigured ? "configured" : "not_configured",
        email_worker_auth: cronConfigured ? "configured" : "not_configured",
      },
      canonical_origin: getSiteUrl(),
    },
    { status: healthy ? 200 : 503, headers: NO_STORE },
  );
}

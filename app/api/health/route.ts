import { NextResponse } from "next/server";
import { getSiteUrl, hasProductionSiteUrl, hasSupabaseEnv } from "@/lib/supabase/env";
import { getAppEnvironment } from "@/lib/config/environment";
import { createPublicClient } from "@/lib/supabase/public";
import { createAdminClient, getServiceRoleKey } from "@/lib/supabase/admin";
import { readEmailDeliveryConfig } from "@/lib/email/provider";
import { logServerEvent } from "@/lib/observability/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/**
 * Minimal public health probe for uptime monitors and deployment smoke tests.
 * Exposes only coarse status/capability flags — no secrets, stack traces,
 * counts of private rows or user data. Email health is reported as a coarse
 * state (ok/backlogged/degraded/unknown); detailed failures live in the
 * admin-only /admin/emails page and server logs.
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

  let emailDelivery: "ok" | "degraded" | "backlogged" | "unknown" = "unknown";
  if (getServiceRoleKey()) {
    try {
      const admin = createAdminClient();
      const { data, error } = await admin.rpc("get_email_delivery_health");
      if (!error && typeof data === "string" && ["ok", "degraded", "backlogged"].includes(data)) {
        emailDelivery = data as "ok" | "degraded" | "backlogged";
      }
    } catch {
      emailDelivery = "unknown";
    }
  }

  const emailConfigured = readEmailDeliveryConfig() !== null;
  const cronConfigured = Boolean((process.env.CRON_SECRET ?? "").trim());
  const emailDegraded = emailDelivery === "degraded" || emailDelivery === "backlogged";
  const healthy = database === "ok" && !emailDegraded;

  if (!healthy) {
    logServerEvent("warn", "health_check_degraded", {
      database,
      emailDelivery,
      emailConfigured,
      cronConfigured,
    });
  }

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      service: "indie-society",
      environment: getAppEnvironment(),
      timestamp,
      checks: {
        app: "ok",
        database,
        email_delivery: emailDelivery,
        site_url: hasProductionSiteUrl() ? "configured_https" : "local_or_http_default",
        email_provider: emailConfigured ? "configured" : "not_configured",
        email_worker_auth: cronConfigured ? "configured" : "not_configured",
      },
      canonical_origin: getSiteUrl(),
    },
    { status: healthy ? 200 : 503, headers: NO_STORE },
  );
}

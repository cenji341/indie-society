import { NextResponse } from "next/server";
import { createPublicClient } from "@/lib/supabase/public";
import { analyticsBatchSchema } from "@/lib/validation/engagement";
import { safeAnalyticsMetadata, safeAnalyticsPath } from "@/lib/analytics/traffic";
import { rateLimitKeyForRequest } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

/**
 * First-party, cookieless analytics ingest. Events are limited to an
 * allow-listed schema with no user id or IP storage; the database RPC further
 * validates event names, published film ids and metadata. Requests are
 * rate-limited per hashed client IP (60 requests / 5 minutes) to prevent abuse.
 */
export async function POST(request: Request) {
  if (/bot|crawler|spider|headless|preview/i.test(request.headers.get("user-agent") ?? "")) return new NextResponse(null, { status: 204 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const parsed = analyticsBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const events = parsed.data.events.filter((event) => event.type !== "page_view" || safeAnalyticsPath(event.path) !== null);
  if (events.length === 0) return new NextResponse(null, { status: 204 });

  // Anonymous cookie-less client: analytics never needs sessions/cookies.
  // One combined RPC enforces the IP-hash rate limit and records the batch,
  // avoiding per-event auth/PostgREST round-trips.
  try {
    const supabase = createPublicClient();
    const rpc = supabase.rpc.bind(supabase) as unknown as (
      fn: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ error: unknown }>;
    await rpc("record_platform_events_limited", {
      p_events: events.map((event) => ({
        event_type: event.type,
        film_id: event.filmId ?? null,
        path: safeAnalyticsPath(event.path),
        metadata: safeAnalyticsMetadata(event.metadata),
      })),
      p_rate_bucket: "events",
      p_rate_key_hash: rateLimitKeyForRequest(request.headers),
      p_rate_limit: 60,
      p_rate_window_seconds: 300,
    });
  } catch {
    // Best-effort: analytics must never interfere with watching or browsing.
  }

  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

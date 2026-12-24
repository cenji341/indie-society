import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { analyticsBatchSchema } from "@/lib/validation/engagement";
import { rateLimitRequest } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

/**
 * First-party, cookieless analytics ingest. Events are limited to an
 * allow-listed schema with no user id or IP storage; the database RPC further
 * validates event names, published film ids and metadata. Requests are
 * rate-limited per hashed client IP (60 requests / 5 minutes) to prevent abuse.
 */
export async function POST(request: Request) {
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

  const supabase = await createClient();
  const allowed = await rateLimitRequest(supabase, request.headers, "events", 60, 300);
  if (!allowed) {
    // Silently drop over-limit analytics without affecting the visitor.
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  // Best-effort: analytics must never interfere with watching or browsing.
  await Promise.all(
    parsed.data.events.map((event) =>
      supabase
        .rpc("record_platform_event", {
          p_event_type: event.type,
          p_film_id: event.filmId ?? null,
          p_path: event.path ?? null,
          p_metadata: event.metadata ?? {},
        })
        .then(() => undefined),
    ),
  ).catch(() => undefined);

  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

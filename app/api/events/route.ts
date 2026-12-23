import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { analyticsBatchSchema } from "@/lib/validation/engagement";

export const dynamic = "force-dynamic";

/**
 * First-party, cookieless analytics ingest. Events are limited to an
 * allow-listed schema with no user id or IP storage; the database RPC further
 * validates event names, published film ids and metadata.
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

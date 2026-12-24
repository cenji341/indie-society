import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { playbackProgressSchema } from "@/lib/validation/engagement";
import { rateLimitIdentifier } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Cookie-authenticated progress beacon used on page hide/unload. Saves only
 * the signed-in viewer's own progress for a published film; anonymous callers
 * receive 204 and nothing is stored.
 */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return new NextResponse(null, { status: 204 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = playbackProgressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid progress" }, { status: 400 });
  }
  const { filmId, episodeId, positionSeconds, durationSeconds, completed } = parsed.data;

  const supabase = await createClient();
  const allowed = await rateLimitIdentifier(supabase, "progress", ctx.user.id, 240, 300);
  if (!allowed) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  const { error } = filmId
    ? await supabase.from("user_film_progress").upsert(
        {
          user_id: ctx.user.id,
          film_id: filmId,
          position_seconds: positionSeconds,
          duration_seconds: durationSeconds,
          completed,
        },
        { onConflict: "user_id,film_id" },
      )
    : await supabase.from("user_episode_progress").upsert(
        {
          user_id: ctx.user.id,
          episode_id: episodeId as string,
          position_seconds: positionSeconds,
          duration_seconds: durationSeconds,
          completed,
        },
        { onConflict: "user_id,episode_id" },
      );
  if (error) {
    return NextResponse.json({ ok: false }, { status: 403 });
  }
  return NextResponse.json({ ok: true });
}

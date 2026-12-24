import { NextResponse } from "next/server";
import { z } from "zod";
import { logServerEvent } from "@/lib/observability/logger";
import { createClient } from "@/lib/supabase/server";
import { rateLimitRequest } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const clientErrorSchema = z.object({
  message: z.string().trim().min(1).max(500),
  digest: z.string().trim().max(120).optional(),
  path: z
    .string()
    .trim()
    .max(300)
    .refine((value) => value.startsWith("/"), "Path must be site-relative")
    .optional(),
});

/** Receives sanitised client-side error boundary reports and logs them with redaction. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const parsed = clientErrorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const supabase = await createClient();
  const allowed = await rateLimitRequest(supabase, request.headers, "client_errors", 10, 300);
  if (!allowed) {
    // Drop excess reports silently to avoid log flooding.
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  // Strip query strings to avoid logging search terms or tokens.
  const path = parsed.data.path?.split("?")[0]?.slice(0, 300);
  logServerEvent("error", "client_error", {
    message: parsed.data.message,
    digest: parsed.data.digest ?? null,
    path: path ?? null,
  });
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

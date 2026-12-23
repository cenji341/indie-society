import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { processEmailOutbox } from "@/lib/email/worker";
import { logServerEvent } from "@/lib/observability/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function authorized(request: NextRequest): boolean {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const headerBuf = Buffer.from(header);
  const expectedBuf = Buffer.from(expected);
  if (headerBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(headerBuf, expectedBuf);
}

async function handle(request: NextRequest) {
  if (!(process.env.CRON_SECRET ?? "").trim()) {
    return NextResponse.json(
      { ok: false, error: "cron_not_configured" },
      { status: 503, headers: NO_STORE },
    );
  }
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }

  let limit = 20;
  const limitParam = request.nextUrl.searchParams.get("limit");
  if (limitParam !== null) {
    const parsed = Number(limitParam);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
      return NextResponse.json({ ok: false, error: "invalid_limit" }, { status: 400, headers: NO_STORE });
    }
    limit = parsed;
  }

  try {
    const summary = await processEmailOutbox({ limit });
    if (!summary.providerConfigured) {
      return NextResponse.json(
        { ok: false, error: "email_provider_not_configured" },
        { status: 503, headers: NO_STORE },
      );
    }
    return NextResponse.json({ ok: true, ...summary }, { status: 200, headers: NO_STORE });
  } catch (error) {
    logServerEvent("error", "email_worker_route_failed", {
      error: error instanceof Error ? error.message : "unexpected error",
    });
    return NextResponse.json({ ok: false, error: "email_worker_failed" }, { status: 500, headers: NO_STORE });
  }
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}

import { saveSeriesDraftAction, saveSeasonAction, saveEpisodeDraftAction } from "@/lib/actions/series";
import { logServerEvent } from "@/lib/observability/logger";

const NO_STORE = { "Cache-Control": "no-store" };

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  const contentType = (request.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase();

  // Same-origin JSON only. Modern browsers send Origin (and Sec-Fetch-Site)
  // on same-origin POST requests; accept an omitted Origin only when the
  // browser fetch metadata confirms a same-origin request. A cross-origin
  // request with a JSON body already requires a CORS preflight, which this
  // route never grants.
  const originMatches = origin ? origin === url.origin : !fetchSite || fetchSite === "same-origin";
  if (!originMatches || contentType !== "application/json") {
    return json({ ok: false, error: "This draft save request was rejected. Reload the page and try again." }, 403);
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !body.input || typeof body.input !== "object") {
    return json({ ok: false, error: "The draft save request was incomplete. Reload the page and try again." }, 400);
  }

  try {
    switch (body.kind) {
      case "series":
        return json(await saveSeriesDraftAction(body.input));
      case "season":
        return json(await saveSeasonAction(body.seriesId, body.input));
      case "episode":
        return json(await saveEpisodeDraftAction(body.seriesId, body.input));
      default:
        return json({ ok: false, error: "Unsupported draft save request." }, 400);
    }
  } catch (error) {
    logServerEvent("error", "series_draft_save_failed", {
      message: error instanceof Error ? error.message : String(error),
      kind: typeof body.kind === "string" ? body.kind : null,
    });
    return json({ ok: false, error: "We couldn't save this draft right now. Please try again in a moment." }, 500);
  }
}

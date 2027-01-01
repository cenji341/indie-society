import { saveSeriesDraftAction, saveSeasonAction, saveEpisodeDraftAction } from "@/lib/actions/series";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      request.headers.get("content-type") !== "application/json") {
    return new Response(null, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (!body?.input || typeof body.input !== "object") {
    return new Response(null, { status: 400 });
  }
  switch (body.kind) {
    case "series":
      return Response.json(await saveSeriesDraftAction(body.input));
    case "season":
      return Response.json(await saveSeasonAction(body.seriesId, body.input));
    case "episode":
      return Response.json(await saveEpisodeDraftAction(body.seriesId, body.input));
    default:
      return new Response(null, { status: 400 });
  }
}

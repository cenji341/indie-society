import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/series", () => ({
  saveSeriesDraftAction: vi.fn(async () => ({ ok: true, seriesId: "series-id" })),
  saveSeasonAction: vi.fn(async () => ({ ok: true, seasonId: "season-id" })),
  saveEpisodeDraftAction: vi.fn(async () => ({ ok: true, episodeId: "episode-id" })),
}));
vi.mock("@/lib/observability/logger", () => ({ logServerEvent: vi.fn() }));

import { POST } from "@/app/api/series/draft/route";
import { saveEpisodeDraftAction, saveSeasonAction, saveSeriesDraftAction } from "@/lib/actions/series";

function request(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://indiesociety.online/api/series/draft", {
    method: "POST",
    headers: {
      origin: "https://indiesociety.online",
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

afterEach(() => vi.clearAllMocks());

describe("series draft save route", () => {
  it("saves series, seasons and episodes via same-origin JSON", async () => {
    const series = await POST(request({ kind: "series", input: { title: "Poptart in a Toaster" } }));
    expect(series.status).toBe(200);
    expect(await series.json()).toEqual({ ok: true, seriesId: "series-id" });

    const season = await POST(request({ kind: "season", seriesId: "series-id", input: { seasonNumber: 1 } }));
    expect(season.status).toBe(200);
    expect(await season.json()).toEqual({ ok: true, seasonId: "season-id" });

    const episode = await POST(request({ kind: "episode", seriesId: "series-id", input: { title: "Episode 1" } }));
    expect(episode.status).toBe(200);
    expect(await episode.json()).toEqual({ ok: true, episodeId: "episode-id" });

    expect(saveSeriesDraftAction).toHaveBeenCalledTimes(1);
    expect(saveSeasonAction).toHaveBeenCalledTimes(1);
    expect(saveEpisodeDraftAction).toHaveBeenCalledTimes(1);
  });

  it("accepts a JSON content type with a charset parameter", async () => {
    const response = await POST(request(
      { kind: "episode", seriesId: "series-id", input: { title: "Episode 1" } },
      { "content-type": "application/json; charset=utf-8" },
    ));
    expect(response.status).toBe(200);
  });

  it("rejects cross-origin requests and non-JSON bodies", async () => {
    const crossOrigin = await POST(request({ kind: "series", input: {} }, { origin: "https://evil.example" }));
    expect(crossOrigin.status).toBe(403);
    expect((await crossOrigin.json()).ok).toBe(false);

    const formPost = await POST(request({ kind: "series", input: {} }, { "content-type": "text/plain" }));
    expect(formPost.status).toBe(403);
    expect((await formPost.json()).ok).toBe(false);
  });

  it("returns a readable JSON error instead of an opaque 500 when an action throws", async () => {
    vi.mocked(saveEpisodeDraftAction).mockRejectedValueOnce(new Error("unexpected failure"));
    const response = await POST(request({ kind: "episode", seriesId: "series-id", input: { title: "Episode 1" } }));
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ ok: false, error: expect.stringContaining("couldn't save this draft") });
  });
});

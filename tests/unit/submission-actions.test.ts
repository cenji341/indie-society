import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/cache/public-content", () => ({ revalidatePublicContent: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getAuthContext: vi.fn() }));

import { getAuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { revalidatePublicContent } from "@/lib/cache/public-content";
import { saveEpisodeDraftAction, submitEpisodeForReviewAction, submitSeriesForReviewAction } from "@/lib/actions/series";
import { submitFilmForReviewAction } from "@/lib/actions/films";
import type { EpisodeInput } from "@/lib/validation/series";

const owner = "11111111-1111-4111-8111-111111111111";
const seriesId = "22222222-2222-4222-8222-222222222222";
const seasonId = "33333333-3333-4333-8333-333333333333";
const episodeId = "44444444-4444-4444-8444-444444444444";
const otherSeason = "55555555-5555-4555-8555-555555555555";
const input: EpisodeInput = {
  seasonId, seasonNumber: 1, episodeNumber: 1, title: "Episode",
  synopsis: "An episode about the filmmaking process.", runtimeMinutes: 10,
  releaseDate: "", thumbnailPath: "", viewingUrl: "https://example.com/video",
  directors: ["Director"], writers: [], producers: [], cast: [], productionCompany: "",
  rights: { music: true, footage: true, artwork: true, performances: true, other_third_party: true, notes: "" },
  aiVisualUse: "none", aiVisualUseExplanation: "",
};

function query(data: unknown) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
    single: vi.fn().mockResolvedValue({ data, error: null }),
  };
}

function episodeDb(updated: unknown = { id: episodeId }, creditsError: unknown = null) {
  const update = vi.fn((fields: Record<string, unknown>) => {
    if ("season_id" in fields || "series_id" in fields) throw new Error("Protected relationship column");
    return query(updated);
  });
  const insert = vi.fn().mockReturnValue(query({ id: episodeId }));
  const from = vi.fn((table: string) => {
    switch (table) {
      case "series": return query({ id: seriesId, owner_id: owner });
      case "series_seasons": return query({ id: seasonId, series_id: seriesId, season_number: 1 });
      case "series_episodes": return {
        ...query({ id: episodeId, series_id: seriesId, season_id: seasonId, moderation_status: "draft" }),
        update, insert,
      };
      case "episode_credits": return {
        delete: () => ({ eq: async () => ({ error: creditsError }) }),
        insert: async () => ({ error: null }),
      };
      default: throw new Error("Unexpected table: " + table);
    }
  });
  vi.mocked(createClient).mockResolvedValue({ from } as never);
  return { update, insert, from };
}

beforeEach(() => {
  vi.mocked(getAuthContext).mockResolvedValue({ user: { id: owner }, profile: { role: "filmmaker" } } as never);
});
afterEach(() => vi.resetAllMocks());

describe("episode draft saving", () => {
  it("inserts with the season relationship, then resaves without updating protected columns", async () => {
    const db = episodeDb();
    expect(await saveEpisodeDraftAction(seriesId, input)).toMatchObject({ ok: true, episodeId });
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ series_id: seriesId, season_id: seasonId }));
    expect(await saveEpisodeDraftAction(seriesId, { ...input, id: episodeId })).toMatchObject({ ok: true, episodeId });
    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ title: input.title }));
    expect(db.update.mock.calls[0][0]).not.toHaveProperty("season_id");
    expect(db.update.mock.calls[0][0]).not.toHaveProperty("series_id");
    expect(db.insert).toHaveBeenCalledTimes(1);
  });

  it("rejects a season change without mutating the episode", async () => {
    const db = episodeDb();
    expect(await saveEpisodeDraftAction(seriesId, { ...input, id: episodeId, seasonId: otherSeason }))
      .toMatchObject({ ok: false, error: expect.stringContaining("original season") });
    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("does not claim a successful save if the update returned no row", async () => {
    episodeDb(null);
    expect(await saveEpisodeDraftAction(seriesId, { ...input, id: episodeId }))
      .toMatchObject({ ok: false, error: expect.stringContaining("no longer editable") });
  });

  it("retains the created draft ID if saving credits fails", async () => {
    episodeDb({ id: episodeId }, { code: "42501", message: "permission denied" });
    expect(await saveEpisodeDraftAction(seriesId, input))
      .toMatchObject({ ok: false, seriesId, seasonId, episodeId, error: expect.stringContaining("episode credits") });
  });

  it("does not schedule any cache/KV invalidation while saving a draft", async () => {
    episodeDb();
    expect(await saveEpisodeDraftAction(seriesId, input)).toMatchObject({ ok: true, episodeId });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(revalidatePublicContent).not.toHaveBeenCalled();
  });
});

describe.each([
  { kind: "film", submit: submitFilmForReviewAction, rpcName: "submit_film_for_review", key: "p_film_id" },
  { kind: "series", submit: submitSeriesForReviewAction, rpcName: "submit_series_for_review", key: "p_series_id" },
  { kind: "episode", submit: submitEpisodeForReviewAction, rpcName: "submit_episode_for_review", key: "p_episode_id" },
])("$kind review submission", ({ kind, submit, rpcName, key }) => {
  function setup(status: string, ownerId = owner, error: unknown = null) {
    const row = { id: episodeId, owner_id: ownerId, moderation_status: status, slug: "example", title: "Example", series: { owner_id: ownerId } };
    const rpc = vi.fn().mockResolvedValue({ error });
    vi.mocked(createClient).mockResolvedValue({ from: () => query(row), rpc } as never);
    return rpc;
  }

  it("submits the owner's draft through the proper RPC", async () => {
    const rpc = setup("draft");
    expect(await submit(episodeId)).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenCalledWith(rpcName, { [key]: episodeId, p_guidelines_confirmed: true });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(revalidatePublicContent).not.toHaveBeenCalled();
  });

  it("does not resubmit an already pending project", async () => {
    const rpc = setup("pending_review");
    expect(await submit(episodeId)).toMatchObject({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses non-owners", async () => {
    const rpc = setup("draft", otherSeason);
    expect(await submit(episodeId)).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reports a failed database permission check in context", async () => {
    setup("draft", owner, { code: "42501", message: "permission denied" });
    expect(await submit(episodeId)).toMatchObject({ ok: false, message: expect.stringContaining(kind) });
  });
});

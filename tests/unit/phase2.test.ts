import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  EMPTY_RIGHTS_DECLARATIONS,
  YOUTUBE_AGREEMENT_SHA256,
  YOUTUBE_AGREEMENT_TEXT,
  YOUTUBE_AGREEMENT_VERSION,
  rightsDeclarationsComplete,
} from "@/lib/policy/youtube-distribution";
import { generateYoutubeDescription, validateYouTubeDescriptionAttribution } from "@/lib/youtube/description";
import { decryptToken, encryptToken } from "@/lib/youtube/crypto";
import {
  deleteYoutubeVideo,
  fetchAuthorizedChannels,
  fetchYoutubeVideoMetadata,
  refreshGoogleAccessToken,
  updateYoutubeVideo,
  uploadVideoResumable,
  YoutubeApiError,
} from "@/lib/youtube/client";
import { automaticYoutubeUploadsEnabled } from "@/lib/youtube/config";
import { normalizeYoutubeHandle, parseConfiguredYoutubeChannel } from "@/lib/youtube/channel";
import { parseYoutubeVideoUrl } from "@/lib/youtube/url";
import { createOAuthState, verifyOAuthState } from "@/lib/youtube/oauth-state";
import { authorizationAcceptanceSchema, removalRequestSchema } from "@/lib/validation/authorization";
import {
  episodeSchema,
  seriesDetailsSchema,
  seriesDraftSaveSchema,
  validateEpisodeForReview,
} from "@/lib/validation/series";
import { playbackProgressSchema } from "@/lib/validation/engagement";
import { socialLinksSchema } from "@/lib/validation/urls";

const KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY;
  delete process.env.YOUTUBE_AUTOMATIC_UPLOADS_ENABLED;
});

describe("YouTube distribution agreement and evidence validation", () => {
  it("has a canonical SHA-256 hash matching the exact agreement text", () => {
    expect(YOUTUBE_AGREEMENT_VERSION).toBe("2026-12-24.2");
    const hash = createHash("sha256").update(YOUTUBE_AGREEMENT_TEXT, "utf8").digest("hex");
    expect(hash).toBe(YOUTUBE_AGREEMENT_SHA256);
    expect(YOUTUBE_AGREEMENT_TEXT).toContain("non-exclusive");
    expect(YOUTUBE_AGREEMENT_TEXT).toContain("You retain copyright");
    expect(YOUTUBE_AGREEMENT_TEXT).toContain("LEGAL REVIEW NOTICE");
    expect(YOUTUBE_AGREEMENT_TEXT).toContain("manual upload through YouTube Studio");
    expect(YOUTUBE_AGREEMENT_TEXT).toContain("automated upload through the YouTube Data API");
    expect(YOUTUBE_AGREEMENT_TEXT).toContain("does not grant rights to sell the Work, claim Content ID ownership");
  });

  it("requires all rights declarations and both affirmative checkboxes", () => {
    expect(rightsDeclarationsComplete(EMPTY_RIGHTS_DECLARATIONS)).toBe(false);
    expect(rightsDeclarationsComplete({ ...EMPTY_RIGHTS_DECLARATIONS, music: true })).toBe(false);
    const complete = { music: true, footage: true, artwork: true, performances: true, other_third_party: true, notes: "" };
    expect(rightsDeclarationsComplete(complete)).toBe(true);
    expect(
      authorizationAcceptanceSchema.safeParse({
        workType: "film",
        filmId: UUID_A,
        checkbox1: true,
        checkbox2: true,
        rights: complete,
      }).success,
    ).toBe(true);
    expect(
      authorizationAcceptanceSchema.safeParse({
        workType: "film",
        filmId: UUID_A,
        checkbox1: false,
        checkbox2: true,
        rights: complete,
      }).success,
    ).toBe(false);
    expect(
      authorizationAcceptanceSchema.safeParse({
        workType: "episode",
        episodeId: UUID_B,
        checkbox1: true,
        checkbox2: true,
        rights: { ...complete, music: false },
      }).success,
    ).toBe(false);
  });

  it("validates removal request scope and reason choices", () => {
    const base = { workType: "episode", episodeId: UUID_B, scope: "youtube_only", reason: "withdrawal", details: "Please withdraw YouTube permission." };
    expect(removalRequestSchema.safeParse(base).success).toBe(true);
    expect(removalRequestSchema.safeParse({ ...base, scope: "everything" }).success).toBe(false);
    expect(removalRequestSchema.safeParse({ ...base, reason: "bogus" }).success).toBe(false);
  });
});

describe("YouTube description attribution generator", () => {
  const baseInput = {
    workType: "film" as const,
    title: "Lanterns",
    releaseYear: 2025,
    synopsis: "A short film about a projectionist.",
    productionCompany: "Tiny Cinema",
    creator: {
      displayName: "Jane Doe Films",
      username: "jane_doe",
      profileUrl: "https://indiesociety.online/filmmakers/jane_doe",
      websiteUrl: "https://jane.example",
      socialLinks: {
        youtube: "https://youtube.com/@janedoe",
        instagram: "https://instagram.com/janedoe",
        tiktok: "https://tiktok.com/@janedoe",
        vimeo: "",
      },
    },
    siteUrl: "https://indiesociety.online",
    workUrl: "https://indiesociety.online/films/lanterns",
    credits: [
      { person_name: "Jane Doe", credit_type: "director" },
      { person_name: "Sam Writer", credit_type: "writer" },
      { person_name: "Pat Producer", credit_type: "producer" },
      { person_name: "Alex Actor", credit_type: "cast" },
    ],
  };

  it("includes creator credit, profile/work links, website and provided socials without empty sections", () => {
    const description = generateYoutubeDescription(baseInput);
    expect(description).toContain("Lanterns (2025)");
    expect(description).toContain("Directed by: Jane Doe");
    expect(description).toContain("Written by: Sam Writer");
    expect(description).toContain("Production: Tiny Cinema");
    expect(description).toContain("Indie Society Profile: https://indiesociety.online/filmmakers/jane_doe");
    expect(description).toContain("Official Website: https://jane.example/");
    expect(description).toContain("YouTube: https://youtube.com/@janedoe");
    expect(description).toContain("Instagram: https://instagram.com/janedoe");
    expect(description).toContain("TikTok: https://tiktok.com/@janedoe");
    expect(description).not.toContain("Vimeo:");
    expect(description).toContain("Watch on Indie Society: https://indiesociety.online/films/lanterns");
    expect(description).toContain("© Jane Doe Films 2025");
    expect(description).toContain("authorization from the rights holder");
    expect(description.toLowerCase()).not.toContain("indie society owns");
    expect(description).not.toContain("ABOUT INDIE SOCIETY\n\n");
  });

  it("omits missing optional links and includes series/episode positions", () => {
    const description = generateYoutubeDescription({
      ...baseInput,
      workType: "episode",
      title: "The Long Night",
      seriesTitle: "Harbour Lights",
      seasonNumber: 2,
      episodeNumber: 3,
      seriesUrl: "/series/harbour-lights",
      episodeUrl: "/series/harbour-lights/season/2/episode/3",
      creator: { ...baseInput.creator, websiteUrl: null, socialLinks: {} },
    });
    expect(description).toContain("Harbour Lights — Season 2, Episode 3: The Long Night");
    expect(description).toContain("Season: 2");
    expect(description).toContain("Episode: 3");
    expect(description).toContain("Series page: https://indiesociety.online/series/harbour-lights");
    expect(description).toContain("Episode page: https://indiesociety.online/series/harbour-lights/season/2/episode/3");
    expect(description).not.toContain("Official Website:");
    expect(description).not.toContain("Instagram:");
    expect(description).not.toContain("YouTube:");
  });

  it("detects removal of mandatory creator attribution and work/profile links", () => {
    const description = generateYoutubeDescription(baseInput);
    expect(
      validateYouTubeDescriptionAttribution({
        description,
        creatorDisplayName: "Jane Doe Films",
        creatorProfileUrl: "https://indiesociety.online/filmmakers/jane_doe",
        workUrl: "https://indiesociety.online/films/lanterns",
      }),
    ).toEqual([]);
    const missing = validateYouTubeDescriptionAttribution({
      description: description.replaceAll("Jane Doe Films", "Someone").replace("https://indiesociety.online/filmmakers/jane_doe", "https://example.com"),
      creatorDisplayName: "Jane Doe Films",
      creatorProfileUrl: "https://indiesociety.online/filmmakers/jane_doe",
      workUrl: "https://indiesociety.online/films/lanterns",
    });
    expect(missing).toEqual(["creator name", "Indie Society profile link"]);
  });
});

describe("YouTube token encryption", () => {
  it("round-trips tokens with AES-256-GCM and uses unique IVs", () => {
    const a = encryptToken("refresh-token-value", KEY);
    const b = encryptToken("refresh-token-value", KEY);
    expect(a).not.toBe(b);
    expect(a.startsWith("v1.")).toBe(true);
    expect(a).not.toContain("refresh-token-value");
    expect(decryptToken(a, KEY)).toBe("refresh-token-value");
  });

  it("rejects tampered ciphertext and invalid keys", () => {
    const token = encryptToken("secret-token", KEY);
    const parts = token.split(".");
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${Buffer.from("different").toString("base64url")}`;
    expect(() => decryptToken(tampered, KEY)).toThrow();
    expect(() => encryptToken("x", "not-a-key")).toThrow();
    expect(() => decryptToken(token, "f".repeat(64))).toThrow();
  });
});

describe("Google OAuth state signing", () => {
  it("verifies a fresh state bound to the same user and rejects tampering/other users", () => {
    process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY = KEY;
    const state = createOAuthState(UUID_A);
    expect(verifyOAuthState(state, UUID_A)).toBe(true);
    expect(verifyOAuthState(state, UUID_B)).toBe(false);
    expect(verifyOAuthState(`${state}tampered`, UUID_A)).toBe(false);
    expect(verifyOAuthState("bad.state", UUID_A)).toBe(false);
  });
});

describe("Official YouTube channel configuration metadata", () => {
  it("parses the existing site_settings.youtube_channel structure with handle and URL metadata", () => {
    expect(normalizeYoutubeHandle("indiesocietyonline")).toBe("@indiesocietyonline");
    expect(normalizeYoutubeHandle("@indiesocietyonline")).toBe("@indiesocietyonline");
    expect(normalizeYoutubeHandle("bad handle")).toBeNull();
    expect(
      parseConfiguredYoutubeChannel({
        channel_id: "UCDovh7dCqLqONZmWyWbOLsw",
        channel_title: "Indie Society",
        channel_handle: "indiesocietyonline",
        channel_url: "https://www.youtube.com/@indiesocietyonline",
        status: "active",
        connected_at: "2026-12-24T06:20:00.000Z",
      }),
    ).toEqual({
      channelId: "UCDovh7dCqLqONZmWyWbOLsw",
      channelTitle: "Indie Society",
      channelHandle: "@indiesocietyonline",
      channelUrl: "https://www.youtube.com/@indiesocietyonline",
      status: "active",
      connectedAt: "2026-12-24T06:20:00.000Z",
    });
  });

  it("supports legacy channel_id/channel_title-only settings and rejects invalid IDs or unsafe URLs", () => {
    expect(
      parseConfiguredYoutubeChannel({
        channel_id: "UCDovh7dCqLqONZmWyWbOLsw",
        channel_title: "Indie Society",
        status: "active",
      }),
    ).toMatchObject({
      channelId: "UCDovh7dCqLqONZmWyWbOLsw",
      channelTitle: "Indie Society",
      channelHandle: null,
      channelUrl: "https://www.youtube.com/channel/UCDovh7dCqLqONZmWyWbOLsw",
    });
    expect(
      parseConfiguredYoutubeChannel({
        channel_id: "UCDovh7dCqLqONZmWyWbOLsw",
        channel_handle: "@indiesocietyonline",
        channel_url: "https://evil.example/@indiesocietyonline",
      })?.channelUrl,
    ).toBe("https://www.youtube.com/@indiesocietyonline");
    expect(parseConfiguredYoutubeChannel({ channel_id: "not-a-channel" })).toBeNull();
    expect(parseConfiguredYoutubeChannel(null)).toBeNull();
    expect(parseConfiguredYoutubeChannel("UCDovh7dCqLqONZmWyWbOLsw")).toBeNull();
  });
});

describe("Manual YouTube URL parsing and feature flag", () => {
  it("accepts standard https YouTube video URLs and rejects arbitrary hosts or insecure URLs", () => {
    expect(parseYoutubeVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s")).toEqual({
      videoId: "dQw4w9WgXcQ",
      canonicalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
    expect(parseYoutubeVideoUrl("https://youtu.be/dQw4w9WgXcQ")?.videoId).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeVideoUrl("https://m.youtube.com/shorts/dQw4w9WgXcQ")?.videoId).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeVideoUrl("https://www.youtube.com/live/dQw4w9WgXcQ")?.videoId).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeVideoUrl("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")?.videoId).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeVideoUrl("http://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseYoutubeVideoUrl("https://vimeo.com/76979871")).toBeNull();
    expect(parseYoutubeVideoUrl("https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseYoutubeVideoUrl("https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseYoutubeVideoUrl("https://www.youtube.com/watch?v=bad id")).toBeNull();
    expect(parseYoutubeVideoUrl("javascript:alert(1)")).toBeNull();
    expect(parseYoutubeVideoUrl("https://www.youtube.com/watch?v=short")).toBeNull();
  });

  it("keeps automatic uploads disabled by default unless the server flag is explicitly true", () => {
    expect(automaticYoutubeUploadsEnabled()).toBe(false);
    process.env.YOUTUBE_AUTOMATIC_UPLOADS_ENABLED = "false";
    expect(automaticYoutubeUploadsEnabled()).toBe(false);
    process.env.YOUTUBE_AUTOMATIC_UPLOADS_ENABLED = "true";
    expect(automaticYoutubeUploadsEnabled()).toBe(true);
    process.env.YOUTUBE_AUTOMATIC_UPLOADS_ENABLED = "1";
    expect(automaticYoutubeUploadsEnabled()).toBe(true);
  });

  it("verifies official video ownership metadata through videos.list", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                id: "dQw4w9WgXcQ",
                snippet: { channelId: "UCofficial123", channelTitle: "Indie Society", title: "Film", description: "Description" },
                status: { privacyStatus: "public" },
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "quota exceeded" } }), { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const found = await fetchYoutubeVideoMetadata({ accessToken: "token", videoId: "dQw4w9WgXcQ" });
    expect(found).toEqual({
      id: "dQw4w9WgXcQ",
      channelId: "UCofficial123",
      channelTitle: "Indie Society",
      title: "Film",
      description: "Description",
      privacyStatus: "public",
    });
    const callUrl = String(fetchMock.mock.calls[0][0]);
    expect(callUrl).toContain("/youtube/v3/videos?part=snippet,status&id=dQw4w9WgXcQ");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ headers: { Authorization: "Bearer token" } });
    await expect(fetchYoutubeVideoMetadata({ accessToken: "token", videoId: "dQw4w9WgXcQ" })).resolves.toBeNull();
    await expect(fetchYoutubeVideoMetadata({ accessToken: "token", videoId: "dQw4w9WgXcQ" })).rejects.toMatchObject({
      status: 403,
      message: "quota exceeded",
    });
  });
});

describe("YouTube Data API client behavior", () => {
  it("refreshes access tokens without requiring a replacement refresh token and surfaces invalid_grant", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "new-access", expires_in: 3600, token_type: "Bearer", scope: "https://www.googleapis.com/auth/youtube" }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "invalid_grant", error_description: "Token has been expired or revoked." }), { status: 400 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const ok = await refreshGoogleAccessToken({ refreshToken: "refresh-1", clientId: "id", clientSecret: "secret" });
    expect(ok.access_token).toBe("new-access");
    expect(ok.refresh_token).toBeUndefined();
    await expect(refreshGoogleAccessToken({ refreshToken: "refresh-1", clientId: "id", clientSecret: "secret" })).rejects.toMatchObject({ code: "invalid_grant", status: 400 });
    const callBody = String(fetchMock.mock.calls[0][1]?.body);
    expect(callBody).toContain("grant_type=refresh_token");
    expect(callBody).toContain("refresh_token=refresh-1");
  });

  it("lists channels and handles API errors", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [{ id: "UC123", snippet: { title: "Indie Society", customUrl: "@indiesociety" } }] }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "quota exceeded" } }), { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const channels = await fetchAuthorizedChannels("token");
    expect(channels).toEqual([{ id: "UC123", title: "Indie Society", customUrl: "@indiesociety" }]);
    await expect(fetchAuthorizedChannels("token")).rejects.toMatchObject({ status: 403, message: "quota exceeded" });
  });

  it("initiates a resumable upload with privacyStatus private and returns the confirmed video id", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      requests.push({ url: href, init });
      if (href === "https://creator.example/film.mp4") {
        return new Response("video-bytes", { status: 200, headers: { "content-type": "video/mp4", "content-length": "11" } });
      }
      if (href.startsWith("https://www.googleapis.com/upload/youtube/v3/videos")) {
        return new Response(null, { status: 200, headers: { location: "https://upload.youtube.test/session-1" } });
      }
      if (href === "https://upload.youtube.test/session-1") {
        return new Response(JSON.stringify({ id: "vid12345678" }), { status: 200 });
      }
      return new Response("unexpected", { status: 500 });
    }) as unknown as typeof fetch;
    const result = await uploadVideoResumable({
      accessToken: "access-token",
      metadata: { title: "Lanterns", description: "Credits...", privacyStatus: "private" },
      sourceUrl: "https://creator.example/film.mp4",
      fetchImpl,
    });
    expect(result).toEqual({ videoId: "vid12345678", url: "https://www.youtube.com/watch?v=vid12345678" });
    const initCall = requests.find((request) => request.url.includes("uploadType=resumable"));
    expect(initCall?.init?.method).toBe("POST");
    expect(String(initCall?.init?.body)).toContain('"privacyStatus":"private"');
    expect(initCall?.init?.headers).toMatchObject({ "X-Upload-Content-Length": "11", "X-Upload-Content-Type": "video/mp4" });
  });

  it("rejects uploads from non-https or non-video sources and reports update/delete failures safely", async () => {
    await expect(
      uploadVideoResumable({
        accessToken: "a",
        metadata: { title: "x", description: "", privacyStatus: "private" },
        sourceUrl: "http://example.com/film.mp4",
        fetchImpl: vi.fn() as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(YoutubeApiError);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "forbidden" } }), { status: 403 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(updateYoutubeVideo({ accessToken: "a", videoId: "vid12345678", title: "t", description: "d", privacyStatus: "public" })).rejects.toMatchObject({ status: 403, message: "forbidden" });
    await expect(deleteYoutubeVideo({ accessToken: "a", videoId: "vid12345678" })).resolves.toBeUndefined();
  });
});

describe("Series and episode validation", () => {
  const details = {
    title: "Harbour Lights",
    tagline: "Small town, long nights.",
    synopsis: "A multi-season series following a harbour community through changing tides.",
    description: "Longer description.",
    releaseYear: 2025,
    primaryGenreId: UUID_A,
    additionalGenreIds: [],
    country: "United Kingdom",
    language: "English",
    productionCompany: "Tide Pictures",
    creators: ["Jane Doe"],
    officialWebsiteUrl: "https://harbour.example",
    trailerUrl: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
    posterPath: "",
    backdropPath: "",
  };

  it("accepts a complete series draft and requires a real title", () => {
    expect(seriesDraftSaveSchema.safeParse({ title: "Draft only" }).success).toBe(true);
    expect(seriesDetailsSchema.safeParse(details).success).toBe(true);
    for (const year of [2026, 2027, 2028, 2100]) {
      expect(seriesDetailsSchema.safeParse({ ...details, releaseYear: year }).success).toBe(true);
      expect(seriesDraftSaveSchema.safeParse({ title: "Draft only", releaseYear: year }).success).toBe(true);
    }
    expect(seriesDetailsSchema.safeParse({ ...details, releaseYear: 2101 }).success).toBe(false);
    expect(seriesDetailsSchema.safeParse({ ...details, synopsis: "too short" }).success).toBe(false);
    expect(seriesDetailsSchema.safeParse({ ...details, creators: [] }).success).toBe(false);
  });

  it("validates episode drafts and blocks incomplete review submissions", () => {
    const base = episodeSchema.parse({
      seasonNumber: 1,
      episodeNumber: 1,
      title: "Pilot",
      synopsis: "",
      runtimeMinutes: null,
      thumbnailPath: "",
      viewingUrl: "",
      directors: [],
      writers: [],
      producers: [],
      cast: [],
      productionCompany: "",
      rights: { music: false, footage: false, artwork: false, performances: false, other_third_party: false, notes: "" },
      aiVisualUse: "",
      aiVisualUseExplanation: "",
    });
    expect(validateEpisodeForReview(base).length).toBeGreaterThan(0);
    const complete = {
      ...base,
      synopsis: "A pilot episode with a sufficiently detailed synopsis.",
      runtimeMinutes: 24,
      thumbnailPath: "user/series/thumb.jpg",
      viewingUrl: "https://video.example/episode.mp4",
      directors: ["Jane Doe"],
      rights: { music: true, footage: true, artwork: true, performances: true, other_third_party: true, notes: "" },
      aiVisualUse: "none" as const,
    };
    expect(validateEpisodeForReview(complete)).toEqual([]);
  });

  it("accepts film or episode playback progress but not both or neither", () => {
    expect(playbackProgressSchema.safeParse({ filmId: UUID_A, positionSeconds: 30, durationSeconds: 100, completed: false }).success).toBe(true);
    expect(playbackProgressSchema.safeParse({ episodeId: UUID_B, positionSeconds: 30, durationSeconds: 100, completed: false }).success).toBe(true);
    expect(playbackProgressSchema.safeParse({ filmId: UUID_A, episodeId: UUID_B, positionSeconds: 30, durationSeconds: 100, completed: false }).success).toBe(false);
    expect(playbackProgressSchema.safeParse({ positionSeconds: 30, durationSeconds: 100, completed: false }).success).toBe(false);
  });

  it("validates TikTok and other public social URLs as https only", () => {
    const parsed = socialLinksSchema.parse({
      instagram: "https://instagram.com/indiesociety",
      tiktok: "https://tiktok.com/@indiesociety",
      youtube: "https://youtube.com/@indiesociety",
      x: "",
      letterboxd: "",
      vimeo: "",
    });
    expect(parsed.tiktok).toBe("https://tiktok.com/@indiesociety");
    expect(socialLinksSchema.safeParse({ ...parsed, tiktok: "javascript:alert(1)" }).success).toBe(false);
  });
});

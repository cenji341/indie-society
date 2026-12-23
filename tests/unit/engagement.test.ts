import { describe, expect, it } from "vitest";
import { detectImageMime, expectedImageMimeForPath, imageBytesMatchPath } from "@/lib/utils/image";
import {
  analyticsEventSchema,
  feedbackSchema,
  playbackProgressSchema,
  shouldResumeFrom,
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
} from "@/lib/validation/engagement";
import { filmmakerProfileSchema, isImdbUrl } from "@/lib/validation/profile";
import { buildFilmsHref, filmSearchParamsSchema, parseFilmSearchParams } from "@/lib/validation/queries";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const SVG_BYTES = new TextEncoder().encode("<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>");

describe("image signature validation", () => {
  it("detects real JPEG, PNG and WebP signatures", () => {
    expect(detectImageMime(PNG_BYTES)).toBe("image/png");
    expect(detectImageMime(JPEG_BYTES)).toBe("image/jpeg");
    expect(detectImageMime(WEBP_BYTES)).toBe("image/webp");
  });

  it("rejects SVG, HTML, executable and unknown bytes", () => {
    expect(detectImageMime(SVG_BYTES)).toBeNull();
    expect(detectImageMime(new TextEncoder().encode("MZ\u0090\u0000"))).toBeNull();
    expect(detectImageMime(new Uint8Array([]))).toBeNull();
  });

  it("requires the signature to match the stored path extension", () => {
    expect(expectedImageMimeForPath("user/poster.jpg")).toBe("image/jpeg");
    expect(expectedImageMimeForPath("user/poster.jpeg")).toBe("image/jpeg");
    expect(expectedImageMimeForPath("user/poster.png")).toBe("image/png");
    expect(expectedImageMimeForPath("user/poster.webp")).toBe("image/webp");
    expect(expectedImageMimeForPath("user/poster.svg")).toBeNull();
    expect(imageBytesMatchPath(PNG_BYTES, "user/poster.png")).toBe(true);
    expect(imageBytesMatchPath(PNG_BYTES, "user/poster.jpg")).toBe(false);
    expect(imageBytesMatchPath(SVG_BYTES, "user/poster.png")).toBe(false);
    expect(imageBytesMatchPath(JPEG_BYTES, "user/poster.jpeg")).toBe(true);
    expect(imageBytesMatchPath(WEBP_BYTES, "user/poster.webp")).toBe(true);
  });
});

describe("playback progress validation", () => {
  const filmId = "11111111-1111-4111-8111-111111111111";

  it("accepts valid progress and floors fractional seconds", () => {
    const parsed = playbackProgressSchema.safeParse({
      filmId,
      positionSeconds: 125.9,
      durationSeconds: 600.2,
      completed: false,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.positionSeconds).toBe(125);
      expect(parsed.data.durationSeconds).toBe(600);
    }
  });

  it("rejects negative, non-UUID and absurd values", () => {
    expect(
      playbackProgressSchema.safeParse({ filmId, positionSeconds: -1, durationSeconds: 10, completed: false }).success,
    ).toBe(false);
    expect(
      playbackProgressSchema.safeParse({ filmId: "nope", positionSeconds: 1, durationSeconds: 10, completed: false }).success,
    ).toBe(false);
    expect(
      playbackProgressSchema.safeParse({ filmId, positionSeconds: 999999, durationSeconds: 10, completed: false }).success,
    ).toBe(false);
  });

  it("resumes only meaningful in-progress positions and never completed films", () => {
    expect(shouldResumeFrom(0, 600, false)).toBe(false);
    expect(shouldResumeFrom(4, 600, false)).toBe(false);
    expect(shouldResumeFrom(120, 600, false)).toBe(true);
    expect(shouldResumeFrom(120, 600, true)).toBe(false);
    expect(shouldResumeFrom(595, 600, false)).toBe(false);
    expect(shouldResumeFrom(120, 0, false)).toBe(true);
  });
});

describe("feedback validation", () => {
  const base = {
    category: "bug" as const,
    subject: "Player freezes",
    message: "The film stops loading after ten seconds on mobile.",
    replyEmail: "",
    pagePath: "/films/sintel",
    filmId: "",
    website: "",
  };

  it("has a label for every category and accepts valid anonymous feedback", () => {
    for (const category of FEEDBACK_CATEGORIES) {
      expect(FEEDBACK_CATEGORY_LABELS[category]).toBeTruthy();
    }
    const parsed = feedbackSchema.safeParse(base);
    expect(parsed.success).toBe(true);
  });

  it("requires more detail for copyright and takedown topics", () => {
    expect(feedbackSchema.safeParse({ ...base, category: "copyright", message: "please remove" }).success).toBe(false);
    expect(
      feedbackSchema.safeParse({
        ...base,
        category: "copyright",
        message: "This film uses my copyrighted footage from 2019; link included.",
      }).success,
    ).toBe(true);
  });

  it("validates email, path and lengths", () => {
    expect(feedbackSchema.safeParse({ ...base, replyEmail: "not-an-email" }).success).toBe(false);
    expect(feedbackSchema.safeParse({ ...base, pagePath: "https://evil.test" }).success).toBe(false);
    expect(feedbackSchema.safeParse({ ...base, pagePath: "/films//evil" }).success).toBe(false);
    expect(feedbackSchema.safeParse({ ...base, subject: "ab" }).success).toBe(false);
    expect(feedbackSchema.safeParse({ ...base, message: "short" }).success).toBe(false);
    expect(feedbackSchema.safeParse({ ...base, message: "x".repeat(4001) }).success).toBe(false);
  });
});

describe("analytics event validation", () => {
  it("accepts allow-listed event types with sanitised metadata", () => {
    expect(
      analyticsEventSchema.safeParse({
        type: "search",
        path: "/films",
        metadata: { query_length: 12, result_count: 3 },
      }).success,
    ).toBe(true);
    expect(
      analyticsEventSchema.safeParse({
        type: "playback_error",
        filmId: "11111111-1111-4111-8111-111111111111",
        metadata: { provider: "Wikimedia", reason: "media_error_2" },
      }).success,
    ).toBe(true);
  });

  it("rejects unknown event types, external paths and unexpected metadata fields", () => {
    expect(analyticsEventSchema.safeParse({ type: "password_capture" }).success).toBe(false);
    expect(analyticsEventSchema.safeParse({ type: "page_view", path: "https://evil.test/" }).success).toBe(false);
    expect(
      analyticsEventSchema.safeParse({ type: "search", metadata: { query: "raw search text" } }).success,
    ).toBe(false);
    expect(
      analyticsEventSchema.safeParse({ type: "search", metadata: { query_length: 999 } }).success,
    ).toBe(false);
  });
});

describe("search filters and IMDb validation", () => {
  it("parses country and language filters and preserves them in URLs", () => {
    const parsed = filmSearchParamsSchema.parse({
      q: "stop motion",
      genre: "animation",
      country: "India",
      language: "No dialogue",
      year: "2017",
      runtime: "short",
      sort: "year_desc",
      page: "2",
    });
    expect(parsed.country).toBe("India");
    expect(parsed.language).toBe("No dialogue");
    const href = buildFilmsHref(parsed, { page: undefined });
    expect(href).toContain("country=India");
    expect(href).toContain("language=No+dialogue");
    expect(href).toContain("genre=animation");
  });

  it("strips unsafe characters from country/language and ignores invalid values", () => {
    const parsed = parseFilmSearchParams({
      country: "<script>alert(1)</script>",
      language: "  English  ",
      genre: "NOT A SLUG",
    });
    expect(parsed.country).not.toContain("<");
    expect(parsed.country).not.toContain(">");
    expect(parsed.language).toBe("English");
    expect(parsed.genre).toBeUndefined();
  });

  it("accepts only HTTPS IMDb profile links", () => {
    expect(isImdbUrl("https://www.imdb.com/name/nm0000001/")).toBe(true);
    expect(isImdbUrl("https://imdb.com/title/tt0000001")).toBe(true);
    expect(isImdbUrl("http://www.imdb.com/name/nm0000001/")).toBe(false);
    expect(isImdbUrl("https://imdb.com.evil.test/name/nm0000001/")).toBe(false);
    expect(isImdbUrl("https://example.com/name/nm0000001/")).toBe(false);
    const base = {
      professionalName: "Test Filmmaker",
      biography: "A filmmaker making short independent films in a small studio.",
      publicLocation: "",
      websiteUrl: "",
    };
    expect(filmmakerProfileSchema.safeParse(base).success).toBe(true);
    expect(filmmakerProfileSchema.safeParse({ ...base, imdbUrl: "https://www.imdb.com/name/nm0000001/" }).success).toBe(true);
    expect(filmmakerProfileSchema.safeParse({ ...base, imdbUrl: "https://evil.test/imdb" }).success).toBe(false);
  });
});

import { describe, expect, it, vi } from "vitest";
import {
  checkEmbedAvailability,
  validateWebsiteOnlySource,
  websiteOnlyExceptionSchema,
  websiteOnlyRemovalSchema,
  websiteOnlySourceLabel,
} from "@/lib/policy/website-only";
import { parseViewingVideo } from "@/lib/validation/urls";

const WORK_ID = "11111111-1111-4111-8111-111111111111";

describe("Website-only exception validation", () => {
  const base = {
    workType: "film",
    targetId: WORK_ID,
    internalNote: "Creator only granted website feature permission.",
    permissionReference: "Ops mailbox thread",
    websitePermissionDocumented: true,
    websitePermissionDetails: "Creator confirmed in writing that Indie Society may embed the existing video on the website.",
  };

  it("accepts a documented film/series exception and trims optional reference", () => {
    const film = websiteOnlyExceptionSchema.safeParse(base);
    expect(film.success).toBe(true);
    if (film.success) {
      expect(film.data).toMatchObject(base);
    }
    const series = websiteOnlyExceptionSchema.safeParse({
      ...base,
      workType: "series",
      permissionReference: "",
    });
    expect(series.success).toBe(true);
    if (series.success) expect(series.data.permissionReference).toBe("");
  });

  it("requires an internal note, explicit documented permission and documentation details", () => {
    expect(websiteOnlyExceptionSchema.safeParse({ ...base, internalNote: "x" }).success).toBe(false);
    expect(websiteOnlyExceptionSchema.safeParse({ ...base, internalNote: "     " }).success).toBe(false);
    expect(
      websiteOnlyExceptionSchema.safeParse({ ...base, websitePermissionDocumented: false }).success,
    ).toBe(false);
    expect(
      websiteOnlyExceptionSchema.safeParse({ ...base, websitePermissionDetails: " " }).success,
    ).toBe(false);
    expect(websiteOnlyExceptionSchema.safeParse({ ...base, targetId: "not-a-uuid" }).success).toBe(false);
    expect(
      websiteOnlyExceptionSchema.safeParse({ ...base, workType: "episode" }).success,
    ).toBe(false);
    expect(
      websiteOnlyExceptionSchema.safeParse({
        ...base,
        permissionReference: "x".repeat(1001),
      }).success,
    ).toBe(false);
  });

  it("validates optional removal reasons", () => {
    expect(websiteOnlyRemovalSchema.safeParse({ workType: "film", targetId: WORK_ID }).success).toBe(true);
    expect(
      websiteOnlyRemovalSchema.safeParse({ workType: "series", targetId: WORK_ID, reason: "Creator clarification" })
        .success,
    ).toBe(true);
    expect(
      websiteOnlyRemovalSchema.safeParse({ workType: "film", targetId: WORK_ID, reason: "x".repeat(4001) }).success,
    ).toBe(false);
  });
});

describe("Website-only external source validation", () => {
  it("requires an existing source accepted by parseViewingVideo", () => {
    expect(validateWebsiteOnlySource(null).ok).toBe(false);
    expect(validateWebsiteOnlySource("").ok).toBe(false);
    expect(validateWebsiteOnlySource("https://example.com/watch").ok).toBe(false);
    expect(validateWebsiteOnlySource("http://video.example/film.mp4").ok).toBe(false);
    expect(validateWebsiteOnlySource("https://localhost/film.mp4").ok).toBe(false);

    for (const url of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ",
      "https://vimeo.com/123456789",
      "https://video.example/film.mp4",
    ]) {
      const result = validateWebsiteOnlySource(url);
      expect(result.ok).toBe(true);
      expect(result.error).toBeNull();
      expect(result.embed).not.toBeNull();
      expect(parseViewingVideo(url)).not.toBeNull();
    }
  });

  it("labels the accepted embed provider for staff", () => {
    const youtube = validateWebsiteOnlySource("https://www.youtube.com/watch?v=dQw4w9WgXcQ").embed;
    const vimeo = validateWebsiteOnlySource("https://vimeo.com/123456789").embed;
    const file = validateWebsiteOnlySource("https://video.example/film.mp4").embed;
    if (!youtube || !vimeo || !file) throw new Error("expected valid embeds");
    expect(websiteOnlySourceLabel(youtube)).toBe("YouTube (dQw4w9WgXcQ)");
    expect(websiteOnlySourceLabel(vimeo)).toBe("Vimeo (123456789)");
    expect(websiteOnlySourceLabel(file)).toContain("MP4 file on video.example");
  });
});

describe("Embed availability detection", () => {
  it("uses provider oEmbed endpoints and detects unavailable/private/embedding-disabled embeds", async () => {
    const youtube = validateWebsiteOnlySource("https://www.youtube.com/watch?v=dQw4w9WgXcQ").embed;
    const vimeo = validateWebsiteOnlySource("https://vimeo.com/123456789").embed;
    if (!youtube || !vimeo) throw new Error("expected valid embeds");

    const okFetch = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    await expect(checkEmbedAvailability(youtube, okFetch)).resolves.toEqual({ status: "available", reason: null });
    expect(vi.mocked(okFetch)).toHaveBeenCalledWith(
      expect.stringContaining("https://www.youtube.com/oembed"),
      expect.objectContaining({ method: "GET" }),
    );
    const calledUrl = vi.mocked(okFetch).mock.calls[0]?.[0] as string;
    expect(calledUrl).toContain(encodeURIComponent("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));

    const privateFetch = vi.fn(async () => new Response("Unauthorized", { status: 401 })) as unknown as typeof fetch;
    const privateResult = await checkEmbedAvailability(youtube, privateFetch);
    expect(privateResult.status).toBe("unavailable");
    expect(privateResult.reason ?? "").toMatch(/unavailable, private, removed or embedding is disabled/i);

    const vimeoDisabled = vi.fn(async () => new Response("Forbidden", { status: 403 })) as unknown as typeof fetch;
    const vimeoResult = await checkEmbedAvailability(vimeo, vimeoDisabled);
    expect(vimeoResult.status).toBe("unavailable");
    expect(vi.mocked(vimeoDisabled).mock.calls[0]?.[0]).toContain("https://vimeo.com/api/oembed.json");
  });

  it("treats provider/network failures as unknown and never fetches direct video files", async () => {
    const youtube = validateWebsiteOnlySource("https://www.youtube.com/watch?v=dQw4w9WgXcQ").embed;
    const file = validateWebsiteOnlySource("https://video.example/film.mp4").embed;
    if (!youtube || !file) throw new Error("expected valid embeds");

    const serverError = vi.fn(async () => new Response("error", { status: 503 })) as unknown as typeof fetch;
    const unknownResult = await checkEmbedAvailability(youtube, serverError);
    expect(unknownResult.status).toBe("unknown");
    expect(unknownResult.reason ?? "").toMatch(/HTTP 503/);

    const throwing = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    const networkResult = await checkEmbedAvailability(youtube, throwing);
    expect(networkResult.status).toBe("unknown");
    expect(networkResult.reason ?? "").toMatch(/could not reach/i);

    const fileFetch = vi.fn(async () => new Response("", { status: 200 })) as unknown as typeof fetch;
    const fileResult = await checkEmbedAvailability(file, fileFetch);
    expect(fileResult.status).toBe("unknown");
    expect(fileResult.reason ?? "").toMatch(/cannot be verified safely/i);
    expect(fileFetch).not.toHaveBeenCalled();
  });
});

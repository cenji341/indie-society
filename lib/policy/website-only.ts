import { z } from "zod";
import { parseViewingVideo, type ViewingVideoEmbed } from "@/lib/validation/urls";

export const WEBSITE_ONLY_WORK_TYPES = ["film", "series"] as const;
export type WebsiteOnlyWorkType = (typeof WEBSITE_ONLY_WORK_TYPES)[number];

export const websiteOnlyExceptionSchema = z.object({
  workType: z.enum(WEBSITE_ONLY_WORK_TYPES),
  targetId: z.uuid("Invalid work target."),
  internalNote: z
    .string()
    .trim()
    .min(5, "Enter an internal note (at least 5 characters).")
    .max(2000, "Internal note must be 2000 characters or fewer."),
  permissionReference: z
    .string()
    .trim()
    .max(1000, "Permission/conversation reference must be 1000 characters or fewer.")
    .optional()
    .default(""),
  websitePermissionDocumented: z.literal(true, {
    error: "Confirm that the creator's website-feature permission is documented.",
  }),
  websitePermissionDetails: z
    .string()
    .trim()
    .min(5, "Describe the documented website permission (at least 5 characters).")
    .max(4000, "Website-permission documentation must be 4000 characters or fewer."),
});
export type WebsiteOnlyExceptionInput = z.infer<typeof websiteOnlyExceptionSchema>;

export const websiteOnlyRemovalSchema = z.object({
  workType: z.enum(WEBSITE_ONLY_WORK_TYPES),
  targetId: z.uuid("Invalid work target."),
  reason: z.string().trim().max(4000, "Reason must be 4000 characters or fewer.").optional().default(""),
});
export type WebsiteOnlyRemovalInput = z.infer<typeof websiteOnlyRemovalSchema>;

export interface WebsiteOnlySourceValidation {
  ok: boolean;
  embed: ViewingVideoEmbed | null;
  error: string | null;
}

/**
 * Website-only publishing requires a valid existing external video source using
 * the exact allowlist/security rules of parseViewingVideo.
 */
export function validateWebsiteOnlySource(viewingUrl: string | null | undefined): WebsiteOnlySourceValidation {
  const raw = (viewingUrl ?? "").trim();
  if (!raw) {
    return {
      ok: false,
      embed: null,
      error:
        "Website-only publishing requires an existing external video source URL. Add a YouTube, Vimeo or direct MP4/WebM/OGV https link.",
    };
  }
  const embed = parseViewingVideo(raw);
  if (!embed) {
    return {
      ok: false,
      embed: null,
      error:
        "Website-only publishing requires a valid https external video source that can be embedded (YouTube, Vimeo or direct MP4/WebM/OGV link).",
    };
  }
  return { ok: true, embed, error: null };
}

export type EmbedAvailabilityStatus = "available" | "unavailable" | "unknown";

export interface EmbedAvailabilityResult {
  status: EmbedAvailabilityStatus;
  reason: string | null;
}

const EMBED_CHECK_TIMEOUT_MS = 5000;

/**
 * Best-effort detection of unavailable/private/embedding-disabled provider
 * embeds using the public oEmbed endpoints for YouTube and Vimeo. Direct video
 * files are not fetched server-side (to avoid SSRF/unbounded downloads) and
 * report "unknown".
 */
export async function checkEmbedAvailability(
  embed: ViewingVideoEmbed,
  fetchImpl: typeof fetch = fetch,
): Promise<EmbedAvailabilityResult> {
  if (embed.kind !== "iframe") {
    return {
      status: "unknown",
      reason:
        "Direct video file availability cannot be verified safely from the server; verify the source link is public and plays in a browser.",
    };
  }
  const providerLabel = embed.provider === "youtube" ? "YouTube" : "Vimeo";
  const endpoint =
    embed.provider === "youtube"
      ? `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${embed.id}`)}&format=json`
      : `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${embed.id}`)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EMBED_CHECK_TIMEOUT_MS);
  try {
    const response = await fetchImpl(endpoint, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (response.ok) {
      return { status: "available", reason: null };
    }
    if ([400, 401, 403, 404, 410].includes(response.status)) {
      return {
        status: "unavailable",
        reason: `${providerLabel} reports that the video is unavailable, private, removed or embedding is disabled (oEmbed HTTP ${response.status}).`,
      };
    }
    return {
      status: "unknown",
      reason: `${providerLabel} availability check returned HTTP ${response.status}; verify the source is public and embeddable.`,
    };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "AbortError"
        ? "The embed availability check timed out."
        : "The embed availability check could not reach the provider.";
    return {
      status: "unknown",
      reason: `${reason} Verify the source is public and embeddable.`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function websiteOnlySourceLabel(embed: ViewingVideoEmbed): string {
  return embed.kind === "iframe" ? `${embed.label} (${embed.id})` : embed.label;
}

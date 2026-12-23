import { z } from "zod";
import { AI_VISUAL_USE_OPTIONS } from "@/lib/policy/ai-visuals";
import { parseViewingVideo } from "./urls";
import { optionalHttpsUrlSchema, optionalTrailerUrlSchema } from "./urls";

const httpsUrl = (label: string) =>
  z
    .string()
    .trim()
    .max(2048, `${label} is too long`)
    .refine((value) => /^https:\/\/[^\s]+$/.test(value), `${label} must be an https:// URL`);

const optionalText = (max: number) => z.string().trim().max(max, `Must be ${max} characters or fewer`);

export const CURATED_LIMITS = { maxStills: 8, maxFileBytes: 10 * 1024 * 1024 } as const;

export const curatedFilmFormSchema = z
  .object({
    filmId: z.union([z.uuid(), z.literal("")]).optional(),
    title: z.string().trim().min(1, "A film title is required").max(150),
    slug: z
      .string()
      .trim()
      .max(80)
      .refine((value) => value === "" || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value), "Use lowercase letters, numbers and single hyphens"),
    tagline: optionalText(200),
    synopsis: z.string().trim().min(20, "Synopsis must be at least 20 characters").max(5000),
    releaseYear: z.coerce.number().int().min(1888).max(2100),
    runtimeMinutes: z.coerce.number().int().min(1).max(600),
    runtimeSeconds: z.coerce.number().int().min(1).max(36000),
    country: z.string().trim().min(1, "Country is required").max(80),
    language: z.string().trim().min(1, "Language is required").max(80),
    primaryGenreId: z.uuid("Choose a primary genre"),
    genreIds: z.array(z.uuid()).min(1, "Choose at least one genre"),
    productionCompany: optionalText(150),
    releaseInfo: optionalText(500),
    viewingUrl: z
      .string()
      .trim()
      .max(2048)
      .refine((value) => parseViewingVideo(value) !== null, "Viewing URL must be a YouTube/Vimeo video or direct HTTPS MP4/WebM/OGV file"),
    trailerUrl: optionalTrailerUrlSchema,
    officialWebsiteUrl: optionalHttpsUrlSchema(),
    existingPosterPath: z.string().trim().max(500).optional(),
    director: z.string().trim().min(1, "At least one director is required").max(400),
    writer: optionalText(400),
    producer: optionalText(400),
    cast: optionalText(800),
    creatorName: z.string().trim().min(1, "Original creator is required").max(200),
    productionStudio: z.string().trim().min(1, "Production studio is required").max(200),
    licenseName: z.string().trim().min(2, "License name is required").max(120),
    licenseUrl: httpsUrl("License URL"),
    requiredAttribution: z.string().trim().min(1, "Required attribution is required").max(1000),
    copyrightNotice: z.string().trim().min(1, "Copyright notice is required").max(500),
    licenseExceptions: optionalText(2000),
    modifications: optionalText(2000),
    originalSourceUrl: httpsUrl("Original source URL"),
    videoSourceUrl: z
      .string()
      .trim()
      .max(2048)
      .refine((value) => parseViewingVideo(value) !== null, "Video source must be the verified YouTube/Vimeo/direct video URL"),
    videoSourceLabel: z.string().trim().min(2, "Video source label is required").max(200),
    evidenceUrl: httpsUrl("Evidence URL"),
    evidenceNotes: z.string().trim().min(1, "Evidence notes are required").max(4000),
    noAiEvidence: z
      .string()
      .trim()
      .min(20, "Describe available information about visual authorship and AI use (at least 20 characters)")
      .max(4000),
    aiVisualUse: z.enum(AI_VISUAL_USE_OPTIONS),
    aiVisualUseExplanation: optionalText(2000),
    verifiedOn: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date"),
    posterSourceUrl: httpsUrl("Poster source URL"),
    posterUsageNotes: z.string().trim().min(1, "Poster/artwork usage notes are required").max(2000),
    stillSourcesJson: z.string().trim().max(12000),
    endCreditsNotes: optionalText(2000),
    playbackNotes: optionalText(2000),
  })
  .superRefine((value, ctx) => {
    if (!value.genreIds.includes(value.primaryGenreId)) {
      ctx.addIssue({ code: "custom", path: ["genreIds"], message: "Genres must include the primary genre." });
    }
    const today = new Date().toISOString().slice(0, 10);
    if (value.verifiedOn > today) {
      ctx.addIssue({ code: "custom", path: ["verifiedOn"], message: "Verification date cannot be in the future." });
    }
    if (Math.abs(value.runtimeMinutes * 60 - value.runtimeSeconds) > 60) {
      ctx.addIssue({
        code: "custom",
        path: ["runtimeSeconds"],
        message: "Runtime seconds must match runtime minutes within one minute.",
      });
    }
    if (value.viewingUrl !== value.videoSourceUrl) {
      ctx.addIssue({
        code: "custom",
        path: ["videoSourceUrl"],
        message: "Video source URL must match the viewing URL so playback and provenance stay identical.",
      });
    }
    if (value.stillSourcesJson !== "") {
      try {
        const parsed = JSON.parse(value.stillSourcesJson);
        if (!Array.isArray(parsed)) throw new Error("not an array");
      } catch {
        ctx.addIssue({ code: "custom", path: ["stillSourcesJson"], message: "Still sources must be a valid JSON array." });
      }
    }
  });

export type CuratedFilmFormInput = z.infer<typeof curatedFilmFormSchema>;

export function parseFilmCredits(input: {
  director: string;
  writer: string;
  producer: string;
  cast: string;
}): Array<{ person_name: string; credit_type: "director" | "writer" | "producer" | "cast" }> {
  const split = (value: string) =>
    value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  const credits: Array<{ person_name: string; credit_type: "director" | "writer" | "producer" | "cast" }> = [];
  for (const credit_type of ["director", "writer", "producer", "cast"] as const) {
    for (const person_name of split(input[credit_type])) {
      if (person_name.length <= 120) credits.push({ person_name, credit_type });
    }
  }
  return credits;
}

export function parseStillSourcesJson(value: string): Array<Record<string, unknown>> {
  if (!value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
  } catch {
    return [];
  }
}

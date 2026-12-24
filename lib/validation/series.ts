import { z } from "zod";
import { optionalHttpsUrlSchema, optionalTrailerUrlSchema } from "./urls";
import {
  AI_VISUAL_USE_OPTIONS,
  AI_VISUAL_USE_REQUIRED_ERROR,
  HUMAN_CREATED_FILM_POLICY_VERSION,
} from "@/lib/policy/ai-visuals";
import { FILM_LIMITS, creditPersonSchema } from "./film";
import { rightsDeclarationsSchema } from "./authorization";

const currentMaxYear = () => new Date().getFullYear() + 2;

export const SERIES_LIMITS = {
  titleMax: 150,
  synopsisMin: 20,
  synopsisMax: 5000,
  descriptionMax: 10000,
  maxSeasons: 30,
  maxEpisodesPerSeason: 100,
  episodeSynopsisMax: 5000,
  runtimeMax: 600,
} as const;

export const seriesDetailsSchema = z.object({
  title: z.string().trim().min(1, "A series title is required").max(SERIES_LIMITS.titleMax),
  tagline: z.string().trim().max(FILM_LIMITS.taglineMax),
  synopsis: z
    .string()
    .trim()
    .min(SERIES_LIMITS.synopsisMin, `Synopsis must be at least ${SERIES_LIMITS.synopsisMin} characters`)
    .max(SERIES_LIMITS.synopsisMax),
  description: z.string().trim().max(SERIES_LIMITS.descriptionMax),
  releaseYear: z
    .number({ error: "Enter a release year" })
    .int()
    .min(FILM_LIMITS.minReleaseYear, "Enter a valid release year")
    .refine((year) => year <= currentMaxYear(), "Release year is too far in the future"),
  primaryGenreId: z.uuid("Choose a primary genre"),
  additionalGenreIds: z.array(z.uuid()).max(FILM_LIMITS.maxAdditionalGenres),
  country: z.string().trim().min(1, "Enter the country of production").max(FILM_LIMITS.countryMax),
  language: z.string().trim().min(1, "Enter the primary language").max(FILM_LIMITS.languageMax),
  productionCompany: z.string().trim().max(FILM_LIMITS.productionCompanyMax),
  creators: z.array(creditPersonSchema).min(1, "Add at least one creator or director credit").max(FILM_LIMITS.maxCreditsPerType),
  officialWebsiteUrl: optionalHttpsUrlSchema("Enter a valid https:// website URL"),
  trailerUrl: optionalTrailerUrlSchema,
  posterPath: z.string().trim().max(300).refine((p) => p === "" || (!p.includes("..") && !p.startsWith("/")), "Invalid poster path"),
  backdropPath: z.string().trim().max(300).refine((p) => p === "" || (!p.includes("..") && !p.startsWith("/")), "Invalid backdrop path"),
});
export type SeriesDetailsInput = z.infer<typeof seriesDetailsSchema>;

const currentMaxYearDraft = () => new Date().getFullYear() + 2;

export const seriesDraftSaveSchema = z.object({
  title: z.string().trim().min(1, "A series title is required").max(SERIES_LIMITS.titleMax),
  tagline: z.string().trim().max(FILM_LIMITS.taglineMax).default(""),
  synopsis: z.string().trim().max(SERIES_LIMITS.synopsisMax).default(""),
  description: z.string().trim().max(SERIES_LIMITS.descriptionMax).default(""),
  releaseYear: z.number().int().min(FILM_LIMITS.minReleaseYear).refine((y) => y <= currentMaxYearDraft()).nullable().optional(),
  primaryGenreId: z.uuid().nullable().optional(),
  additionalGenreIds: z.array(z.uuid()).max(FILM_LIMITS.maxAdditionalGenres).default([]),
  country: z.string().trim().max(FILM_LIMITS.countryMax).default(""),
  language: z.string().trim().max(FILM_LIMITS.languageMax).default(""),
  productionCompany: z.string().trim().max(FILM_LIMITS.productionCompanyMax).default(""),
  creators: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType).default([]),
  officialWebsiteUrl: optionalHttpsUrlSchema().default(""),
  trailerUrl: optionalTrailerUrlSchema.default(""),
  posterPath: z.string().trim().max(300).refine((p) => p === "" || (!p.includes("..") && !p.startsWith("/")), "Invalid poster path").default(""),
  backdropPath: z.string().trim().max(300).refine((p) => p === "" || (!p.includes("..") && !p.startsWith("/")), "Invalid backdrop path").default(""),
});

export const seasonSchema = z.object({
  id: z.uuid().optional(),
  seasonNumber: z.number().int().min(1, "Season number must be 1 or higher").max(100),
  title: z.string().trim().max(150),
  description: z.string().trim().max(3000),
  artworkPath: z.string().trim().max(300).refine((p) => p === "" || (!p.includes("..") && !p.startsWith("/")), "Invalid artwork path").optional().default(""),
});
export type SeasonInput = z.infer<typeof seasonSchema>;

export const episodeSchema = z.object({
  id: z.uuid().optional(),
  seasonId: z.uuid("Choose a season").optional(),
  seasonNumber: z.number().int().min(1).max(100),
  episodeNumber: z.number().int().min(1, "Episode number must be 1 or higher").max(200),
  title: z.string().trim().min(1, "An episode title is required").max(SERIES_LIMITS.titleMax),
  synopsis: z.string().trim().max(SERIES_LIMITS.episodeSynopsisMax),
  runtimeMinutes: z.number().int().min(1).max(SERIES_LIMITS.runtimeMax).nullable(),
  releaseDate: z.string().trim().max(10).refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use YYYY-MM-DD").default(""),
  thumbnailPath: z.string().trim().max(300).refine((p) => p === "" || (!p.includes("..") && !p.startsWith("/")), "Invalid thumbnail path"),
  viewingUrl: optionalHttpsUrlSchema("Enter a valid https:// viewing link"),
  directors: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType).default([]),
  writers: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType).default([]),
  producers: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType).default([]),
  cast: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType).default([]),
  productionCompany: z.string().trim().max(FILM_LIMITS.productionCompanyMax),
  rights: rightsDeclarationsSchema.default({
    music: false,
    footage: false,
    artwork: false,
    performances: false,
    other_third_party: false,
    notes: "",
  }),
  aiVisualUse: z.union([z.enum(AI_VISUAL_USE_OPTIONS), z.literal("")]),
  aiVisualUseExplanation: z.string().trim().max(2000),
});
export type EpisodeInput = z.infer<typeof episodeSchema>;

export const seriesSubmissionCheckSchema = z.object({
  seriesId: z.uuid(),
  guidelinesAccepted: z.literal(true, { error: "Confirm that you have read and agree to the submission guidelines." }),
});
export type SeriesSubmissionCheckInput = z.infer<typeof seriesSubmissionCheckSchema>;

export const seriesModerationSchema = z.object({
  seriesId: z.uuid(),
  decision: z.enum(["approved", "rejected", "changes_requested"]),
  privateNotes: z.string().trim().max(4000).optional().default(""),
  filmmakerFeedback: z.string().trim().max(4000).optional().default(""),
  reason: z.string().trim().max(4000).optional().default(""),
  violationCategory: z.enum(["", "ai_generated_visuals", "rights_issue", "misleading_information", "inappropriate_content", "other"]).optional().default(""),
});

export const episodeModerationSchema = z.object({
  episodeId: z.uuid(),
  decision: z.enum(["approved", "rejected", "changes_requested"]),
  privateNotes: z.string().trim().max(4000).optional().default(""),
  filmmakerFeedback: z.string().trim().max(4000).optional().default(""),
  reason: z.string().trim().max(4000).optional().default(""),
  violationCategory: z.enum(["", "ai_generated_visuals", "rights_issue", "misleading_information", "inappropriate_content", "other"]).optional().default(""),
});

export function emptyEpisodeDraft(seasonNumber = 1): EpisodeInput {
  return {
    seasonNumber,
    episodeNumber: 1,
    title: "",
    synopsis: "",
    runtimeMinutes: null,
    releaseDate: "",
    thumbnailPath: "",
    viewingUrl: "",
    directors: [""],
    writers: [],
    producers: [],
    cast: [],
    productionCompany: "",
    rights: { music: false, footage: false, artwork: false, performances: false, other_third_party: false, notes: "" },
    aiVisualUse: "",
    aiVisualUseExplanation: "",
  };
}

export function validateEpisodeForReview(episode: EpisodeInput): string[] {
  const errors: string[] = [];
  if (!episode.title.trim()) errors.push("Episode title is required.");
  if (episode.synopsis.trim().length < 20) errors.push("Episode synopsis must be at least 20 characters.");
  if (!episode.runtimeMinutes) errors.push("Episode runtime is required.");
  if (!episode.viewingUrl.trim()) errors.push("Episode viewing link is required.");
  if (!episode.thumbnailPath.trim()) errors.push("Episode thumbnail is required.");
  if (episode.directors.filter((name) => name.trim()).length < 1) errors.push("Add at least one episode director credit.");
  if (!episode.aiVisualUse) errors.push(AI_VISUAL_USE_REQUIRED_ERROR);
  if (!episode.rights.music || !episode.rights.footage || !episode.rights.artwork || !episode.rights.performances || !episode.rights.other_third_party) {
    errors.push("All required rights confirmations must be accepted for this episode.");
  }
  return errors;
}

export const EPISODE_AI_POLICY_VERSION = HUMAN_CREATED_FILM_POLICY_VERSION;

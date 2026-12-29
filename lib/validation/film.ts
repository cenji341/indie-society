import { z } from "zod";
import { optionalHttpsUrlSchema, optionalTrailerUrlSchema } from "./urls";
import { AI_VISUAL_USE_OPTIONS, AI_VISUAL_USE_REQUIRED_ERROR } from "@/lib/policy/ai-visuals";

export const CREDIT_TYPES = ["director", "writer", "producer", "cast", "other"] as const;
export type CreditType = (typeof CREDIT_TYPES)[number];

export const CREDIT_TYPE_LABELS: Record<CreditType, string> = {
  director: "Director",
  writer: "Writer",
  producer: "Producer",
  cast: "Cast",
  other: "Other",
};

export const FILM_LIMITS = {
  titleMax: 150,
  taglineMax: 200,
  synopsisMin: 20,
  synopsisMax: 5000,
  runtimeMin: 1,
  runtimeMax: 600,
  minReleaseYear: 1888,
  maxReleaseYear: 2100,
  maxCreditsPerType: 25,
  maxStills: 8,
  maxAdditionalGenres: 4,
  countryMax: 80,
  languageMax: 80,
  productionCompanyMax: 150,
  releaseInfoMax: 500,
  filmmakerNoteMax: 2000,
  creativeProcessNotesMax: 2000,
  aiVisualUseExplanationMax: 2000,
} as const;

export const NO_AI_DECLARATION_ERROR = AI_VISUAL_USE_REQUIRED_ERROR;


export const TITLE_FIELD = z
  .string()
  .trim()
  .min(1, "A film title is required")
  .max(FILM_LIMITS.titleMax, `Title must be ${FILM_LIMITS.titleMax} characters or fewer`);

export const creditPersonSchema = z
  .string()
  .trim()
  .min(1, "Enter a name")
  .max(120, "Name must be 120 characters or fewer");

export const basicInfoSchema = z.object({
  title: TITLE_FIELD,
  tagline: z
    .string()
    .trim()
    .max(FILM_LIMITS.taglineMax, `Tagline must be ${FILM_LIMITS.taglineMax} characters or fewer`),
  synopsis: z
    .string()
    .trim()
    .min(FILM_LIMITS.synopsisMin, `Synopsis must be at least ${FILM_LIMITS.synopsisMin} characters`)
    .max(FILM_LIMITS.synopsisMax, `Synopsis must be ${FILM_LIMITS.synopsisMax} characters or fewer`),
  releaseYear: z
    .number({ error: "Enter a release year" })
    .int("Enter a whole year")
    .min(FILM_LIMITS.minReleaseYear, "Enter a valid release year")
    .max(FILM_LIMITS.maxReleaseYear, "Enter a release year of 2100 or earlier"),
  runtimeMinutes: z
    .number({ error: "Enter a runtime" })
    .int("Enter whole minutes")
    .min(FILM_LIMITS.runtimeMin, "Runtime must be at least 1 minute")
    .max(FILM_LIMITS.runtimeMax, "Runtime must be 600 minutes or fewer"),
  primaryGenreId: z.uuid("Choose a primary genre"),
  additionalGenreIds: z
    .array(z.uuid())
    .max(FILM_LIMITS.maxAdditionalGenres, `Choose up to ${FILM_LIMITS.maxAdditionalGenres} additional genres`),
  country: z
    .string()
    .trim()
    .min(1, "Enter the country of production")
    .max(FILM_LIMITS.countryMax, "Country must be 80 characters or fewer"),
  language: z
    .string()
    .trim()
    .min(1, "Enter the primary language")
    .max(FILM_LIMITS.languageMax, "Language must be 80 characters or fewer"),
});
export type BasicInfoInput = z.infer<typeof basicInfoSchema>;

export const creditsSchema = z.object({
  directors: z
    .array(creditPersonSchema)
    .min(1, "Add at least one director")
    .max(FILM_LIMITS.maxCreditsPerType, "Too many entries"),
  writers: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType, "Too many entries"),
  producers: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType, "Too many entries"),
  cast: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType, "Too many entries"),
  productionCompany: z
    .string()
    .trim()
    .max(FILM_LIMITS.productionCompanyMax, "Production company must be 150 characters or fewer"),
});
export type CreditsInput = z.infer<typeof creditsSchema>;

export const stillSchema = z.object({
  id: z.string().min(1),
  storagePath: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .refine((path) => !path.includes("..") && !path.startsWith("/"), "Invalid media path"),
  altText: z.string().trim().max(200, "Alt text must be 200 characters or fewer"),
});

export const mediaSchema = z.object({
  posterPath: z
    .string()
    .trim()
    .min(1, "Upload a poster image")
    .max(300, "Invalid poster path")
    .refine((path) => !path.includes("..") && !path.startsWith("/"), "Invalid poster path"),
  stills: z.array(stillSchema).max(FILM_LIMITS.maxStills, `Add up to ${FILM_LIMITS.maxStills} stills`),
  trailerUrl: optionalTrailerUrlSchema,
  viewingUrl: optionalHttpsUrlSchema("Enter a valid https:// viewing link"),
  officialWebsiteUrl: optionalHttpsUrlSchema("Enter a valid https:// website URL"),
});
export type MediaInput = z.infer<typeof mediaSchema>;

export const declarationsSchema = z.object({
  isOriginalWork: z.boolean(),
  hasArtworkPermission: z.boolean(),
  isPubliclyAvailable: z.boolean(),
  hasMatureContent: z.boolean(),
  hasGraphicViolence: z.boolean(),
  hasSensitiveSubject: z.boolean(),
  /**
   * Human-Created Film Policy disclosure: never preselected. Empty only while
   * saving an incomplete draft; submission requires one of the three options.
   */
  aiVisualUse: z.union([z.enum(AI_VISUAL_USE_OPTIONS), z.literal("")]),
  aiVisualUseExplanation: z
    .string()
    .trim()
    .max(
      FILM_LIMITS.aiVisualUseExplanationMax,
      `AI use explanation must be ${FILM_LIMITS.aiVisualUseExplanationMax} characters or fewer`,
    ),
});
export type DeclarationsInput = z.infer<typeof declarationsSchema>;

export const creativeProcessNotesSchema = z
  .string()
  .trim()
  .max(
    FILM_LIMITS.creativeProcessNotesMax,
    `Creative process notes must be ${FILM_LIMITS.creativeProcessNotesMax} characters or fewer`,
  );

export const EMPTY_CREDITS: CreditsInput = {
  directors: [""],
  writers: [],
  producers: [],
  cast: [],
  productionCompany: "",
};

export const EMPTY_DECLARATIONS: DeclarationsInput = {
  isOriginalWork: false,
  hasArtworkPermission: false,
  isPubliclyAvailable: false,
  hasMatureContent: false,
  hasGraphicViolence: false,
  hasSensitiveSubject: false,
  aiVisualUse: "",
  aiVisualUseExplanation: "",
};

/** Full validation applied before a film can be submitted for review. */
export const submissionReviewSchema = z
  .object({
    basic: basicInfoSchema,
    credits: creditsSchema,
    media: mediaSchema,
    declarations: declarationsSchema,
    creativeProcessNotes: creativeProcessNotesSchema.default(""),
    guidelinesAccepted: z.literal(true, {
      error: "You must confirm the submission guidelines before submitting.",
    }),
  })
  .superRefine((data, ctx) => {
    if (data.basic.additionalGenreIds.includes(data.basic.primaryGenreId)) {
      ctx.addIssue({
        code: "custom",
        path: ["basic", "additionalGenreIds"],
        message: "The primary genre cannot also be listed as an additional genre",
      });
    }
    if (!data.declarations.isOriginalWork) {
      ctx.addIssue({
        code: "custom",
        path: ["declarations", "isOriginalWork"],
        message: "Confirm that this is your original work or that you are authorised to submit it.",
      });
    }
    if (!data.declarations.hasArtworkPermission) {
      ctx.addIssue({
        code: "custom",
        path: ["declarations", "hasArtworkPermission"],
        message: "Confirm that you have permission to use the supplied artwork.",
      });
    }
    if (!data.declarations.aiVisualUse) {
      ctx.addIssue({
        code: "custom",
        path: ["declarations", "aiVisualUse"],
        message: AI_VISUAL_USE_REQUIRED_ERROR,
      });
    }
  });

export type SubmissionPayload = {
  basic: BasicInfoInput;
  credits: CreditsInput;
  media: MediaInput;
  declarations: DeclarationsInput;
  creativeProcessNotes?: string;
};

/**
 * Validation for a revision proposal. Ordinary revisions inherit the approved
 * film's Human-Created Film Policy disclosure, so the AI answer is not required
 * here; the server action requires a current confirmation only when a material
 * change (or a missing original disclosure) requires one.
 */
export const revisionSubmissionSchema = z
  .object({
    basic: basicInfoSchema,
    credits: creditsSchema,
    media: mediaSchema,
    declarations: declarationsSchema,
    creativeProcessNotes: creativeProcessNotesSchema.default(""),
    guidelinesAccepted: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.basic.additionalGenreIds.includes(data.basic.primaryGenreId)) {
      ctx.addIssue({
        code: "custom",
        path: ["basic", "additionalGenreIds"],
        message: "The primary genre cannot also be listed as an additional genre",
      });
    }
    if (!data.declarations.isOriginalWork) {
      ctx.addIssue({
        code: "custom",
        path: ["declarations", "isOriginalWork"],
        message: "Confirm that this is your original work or that you are authorised to submit it.",
      });
    }
    if (!data.declarations.hasArtworkPermission) {
      ctx.addIssue({
        code: "custom",
        path: ["declarations", "hasArtworkPermission"],
        message: "Confirm that you have permission to use the supplied artwork.",
      });
    }
  });

/**
 * Looser schema used when persisting a work-in-progress draft. It only requires
 * a title; every other field must still respect database limits when present.
 */
export const draftSaveSchema = z.object({
  title: TITLE_FIELD,
  tagline: z.string().trim().max(FILM_LIMITS.taglineMax),
  synopsis: z.string().trim().max(FILM_LIMITS.synopsisMax),
  releaseYear: z
    .number()
    .int()
    .min(FILM_LIMITS.minReleaseYear)
    .max(FILM_LIMITS.maxReleaseYear, "Enter a release year of 2100 or earlier")
    .nullable(),
  runtimeMinutes: z.number().int().min(FILM_LIMITS.runtimeMin).max(FILM_LIMITS.runtimeMax).nullable(),
  primaryGenreId: z.uuid().nullable(),
  additionalGenreIds: z.array(z.uuid()).max(FILM_LIMITS.maxAdditionalGenres),
  country: z.string().trim().max(FILM_LIMITS.countryMax),
  language: z.string().trim().max(FILM_LIMITS.languageMax),
  credits: z.object({
    directors: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType),
    writers: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType),
    producers: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType),
    cast: z.array(creditPersonSchema).max(FILM_LIMITS.maxCreditsPerType),
    productionCompany: z.string().trim().max(FILM_LIMITS.productionCompanyMax),
  }),
  posterPath: z
    .string()
    .trim()
    .max(300)
    .refine((path) => path === "" || (!path.includes("..") && !path.startsWith("/")), "Invalid poster path"),
  releaseInfo: z.string().trim().max(FILM_LIMITS.releaseInfoMax),
  filmmakerNote: z.string().trim().max(FILM_LIMITS.filmmakerNoteMax).default(""),
  stills: z
    .array(
      z.object({
        storagePath: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .refine((path) => !path.includes("..") && !path.startsWith("/"), "Invalid media path"),
        altText: z.string().trim().max(200),
      }),
    )
    .max(FILM_LIMITS.maxStills),
  trailerUrl: optionalTrailerUrlSchema,
  viewingUrl: optionalHttpsUrlSchema("Enter a valid https:// viewing link"),
  officialWebsiteUrl: optionalHttpsUrlSchema("Enter a valid https:// website URL"),
  declarations: declarationsSchema,
  creativeProcessNotes: creativeProcessNotesSchema.default(""),
});
export type DraftSaveInput = z.infer<typeof draftSaveSchema>;

/** The exact schema used by the server action, including persistence metadata. */
export const draftPayloadSchema = draftSaveSchema.extend({
  filmId: z.uuid().optional(),
  productionCompany: z.string().trim().max(FILM_LIMITS.productionCompanyMax),
});

/** Converts the credit form shape into normalised credit rows. */
export function buildCreditRows(credits: CreditsInput): Array<{
  person_name: string;
  credit_type: CreditType;
  display_order: number;
}> {
  const rows: Array<{ person_name: string; credit_type: CreditType; display_order: number }> = [];
  const push = (names: string[], type: CreditType) => {
    names
      .map((name) => name.trim())
      .filter(Boolean)
      .forEach((name, index) => rows.push({ person_name: name, credit_type: type, display_order: index }));
  };
  push(credits.directors, "director");
  push(credits.writers, "writer");
  push(credits.producers, "producer");
  push(credits.cast, "cast");
  return rows;
}

/** Rebuilds the grouped credit form shape from database rows. */
export function creditsFromRows(
  rows: Array<{ person_name: string; credit_type: string }> | null | undefined,
): CreditsInput {
  const out: CreditsInput = { directors: [], writers: [], producers: [], cast: [], productionCompany: "" };
  for (const row of rows ?? []) {
    if (row.credit_type === "director") out.directors.push(row.person_name);
    else if (row.credit_type === "writer") out.writers.push(row.person_name);
    else if (row.credit_type === "producer") out.producers.push(row.person_name);
    else if (row.credit_type === "cast") out.cast.push(row.person_name);
  }
  if (out.directors.length === 0) out.directors = [""];
  return out;
}

export function createEmptySubmission(): SubmissionPayload & { releaseInfo: string; guidelinesAccepted: boolean } {
  return {
    basic: {
      title: "",
      tagline: "",
      synopsis: "",
      releaseYear: new Date().getFullYear(),
      runtimeMinutes: 0,
      primaryGenreId: "",
      additionalGenreIds: [],
      country: "",
      language: "",
    },
    credits: { directors: [""], writers: [], producers: [], cast: [], productionCompany: "" },
    media: { posterPath: "", stills: [], trailerUrl: "", viewingUrl: "", officialWebsiteUrl: "" },
    declarations: { ...EMPTY_DECLARATIONS },
    creativeProcessNotes: "",
    releaseInfo: "",
    guidelinesAccepted: false,
  };
}

/** Shape stored in film_revisions.proposed_data and re-validated on apply. */
export const revisionProposedDataSchema = z.object({
  title: TITLE_FIELD,
  tagline: z.string().trim().max(FILM_LIMITS.taglineMax),
  synopsis: z.string().trim().min(FILM_LIMITS.synopsisMin).max(FILM_LIMITS.synopsisMax),
  release_year: z.number().int().min(FILM_LIMITS.minReleaseYear).max(FILM_LIMITS.maxReleaseYear),
  runtime_minutes: z.number().int().min(1).max(FILM_LIMITS.runtimeMax),
  primary_genre_id: z.uuid(),
  genre_ids: z.array(z.uuid()).min(1).max(5),
  country: z.string().trim().min(1).max(FILM_LIMITS.countryMax),
  language: z.string().trim().min(1).max(FILM_LIMITS.languageMax),
  production_company: z.string().trim().max(FILM_LIMITS.productionCompanyMax),
  release_info: z.string().trim().max(FILM_LIMITS.releaseInfoMax),
  filmmaker_note: z.string().trim().max(FILM_LIMITS.filmmakerNoteMax).optional(),
  creative_process_notes: z.string().trim().max(FILM_LIMITS.creativeProcessNotesMax),
  trailer_url: optionalTrailerUrlSchema,
  viewing_url: optionalHttpsUrlSchema(),
  official_website_url: optionalHttpsUrlSchema(),
  poster_path: z.string().trim().min(1).max(300).refine((p) => !p.includes("..") && !p.startsWith("/")),
  credits: z
    .array(
      z.object({
        person_name: creditPersonSchema,
        credit_type: z.enum(CREDIT_TYPES),
        display_order: z.number().int().min(0).max(100),
      }),
    )
    .min(1)
    .max(100),
  media: z
    .array(
      z.object({
        storage_path: z.string().trim().min(1).max(300).refine((p) => !p.includes("..") && !p.startsWith("/")),
        alt_text: z.string().trim().max(200),
        display_order: z.number().int().min(0).max(50),
      }),
    )
    .max(FILM_LIMITS.maxStills),
  is_original_work: z.literal(true),
  has_artwork_permission: z.literal(true),
  is_publicly_available: z.boolean(),
  has_mature_content: z.boolean(),
  has_graphic_violence: z.boolean(),
  has_sensitive_subject: z.boolean(),
  // The disclosure may be absent on legacy/ordinary proposals that inherit the
  // approved film's documented disclosure. When present, null explanations are
  // normalised because the database trigger serialises "none" as JSON null.
  ai_visual_use: z.enum(AI_VISUAL_USE_OPTIONS).nullish(),
  ai_visual_use_explanation: z
    .string()
    .trim()
    .max(FILM_LIMITS.aiVisualUseExplanationMax)
    .nullish()
    .transform((value) => value ?? ""),
  // Accept legacy policy versions: an inherited disclosure remains valid even
  // when it was recorded under an earlier policy version.
  ai_policy_version: z.string().trim().min(1).max(80).nullish(),
  ai_confirmed_at: z.string().trim().min(1).nullish(),
});
export type RevisionProposedData = z.infer<typeof revisionProposedDataSchema>;

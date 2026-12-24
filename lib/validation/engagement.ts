import { z } from "zod";

/* -------------------------------------------------------------------------- */
/* Playback progress                                                          */
/* -------------------------------------------------------------------------- */

export const MAX_FILM_SECONDS = 86400;

export const playbackProgressSchema = z
  .object({
    filmId: z.uuid("Invalid film").optional(),
    episodeId: z.uuid("Invalid episode").optional(),
    positionSeconds: z
      .number()
      .finite()
      .min(0)
      .max(MAX_FILM_SECONDS)
      .transform((value) => Math.floor(value)),
    durationSeconds: z
      .number()
      .finite()
      .min(0)
      .max(MAX_FILM_SECONDS)
      .transform((value) => Math.floor(value)),
    completed: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if ((!data.filmId && !data.episodeId) || (Boolean(data.filmId) && Boolean(data.episodeId))) {
      ctx.addIssue({
        code: "custom",
        path: ["filmId"],
        message: "Provide exactly one filmId or episodeId",
      });
    }
  });
export type PlaybackProgressInput = z.infer<typeof playbackProgressSchema>;

/** Resume only meaningful positions (not the first seconds or the final credits). */
export function shouldResumeFrom(positionSeconds: number, durationSeconds: number, completed: boolean): boolean {
  if (completed) return false;
  if (!Number.isFinite(positionSeconds) || positionSeconds < 5) return false;
  if (Number.isFinite(durationSeconds) && durationSeconds > 0) {
    if (positionSeconds >= durationSeconds - 10) return false;
    return positionSeconds < durationSeconds * 0.98;
  }
  return positionSeconds >= 5;
}

/* -------------------------------------------------------------------------- */
/* Feedback / takedown reporting                                              */
/* -------------------------------------------------------------------------- */

export const FEEDBACK_CATEGORIES = [
  "bug",
  "playback",
  "mobile",
  "account",
  "feature",
  "metadata",
  "copyright",
  "attribution",
  "unauthorized_upload",
  "misleading_creator",
  "policy",
  "security",
  "other",
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  bug: "Site bug or error",
  playback: "Playback problem",
  mobile: "Mobile layout problem",
  account: "Account or sign-in problem",
  feature: "Feature suggestion",
  metadata: "Film metadata or credits correction",
  copyright: "Copyright / takedown concern",
  attribution: "Incorrect attribution or licensing credit",
  unauthorized_upload: "Unauthorized upload",
  misleading_creator: "Misleading creator claim",
  policy: "Policy violation (including AI disclosure)",
  security: "Security issue (privately)",
  other: "Something else",
};

export const FEEDBACK_STATUSES = ["open", "reviewing", "resolved", "dismissed"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
  open: "Open",
  reviewing: "Reviewing",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

export const MAX_FEEDBACK_SUBJECT = 150;
export const MAX_FEEDBACK_MESSAGE = 4000;

export const feedbackSchema = z
  .object({
    category: z.enum(FEEDBACK_CATEGORIES, { error: "Choose a topic" }),
    subject: z
      .string()
      .trim()
      .min(3, "Subject must be at least 3 characters")
      .max(MAX_FEEDBACK_SUBJECT, "Subject must be 150 characters or fewer"),
    message: z
      .string()
      .trim()
      .min(10, "Please add at least 10 characters so staff can help")
      .max(MAX_FEEDBACK_MESSAGE, "Message must be 4000 characters or fewer"),
    replyEmail: z
      .string()
      .trim()
      .max(254, "Email must be 254 characters or fewer")
      .refine((value) => value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Enter a valid email address or leave it blank"),
    pagePath: z
      .string()
      .trim()
      .max(300)
      .refine((value) => value === "" || (value.startsWith("/") && !value.includes("//")), "Invalid page path"),
    filmId: z.union([z.uuid(), z.literal("")]).optional(),
    /** Honeypot field: real users leave it empty. */
    website: z.string().max(200).optional(),
  })
  .superRefine((data, ctx) => {
    const needsDetail: FeedbackCategory[] = [
      "copyright",
      "attribution",
      "unauthorized_upload",
      "misleading_creator",
      "policy",
    ];
    if (needsDetail.includes(data.category) && data.message.length < 20) {
      ctx.addIssue({
        code: "custom",
        path: ["message"],
        message: "Please describe the concern and include links or details (at least 20 characters).",
      });
    }
  });
export type FeedbackInput = z.infer<typeof feedbackSchema>;

export const feedbackUpdateSchema = z.object({
  feedbackId: z.uuid(),
  status: z.enum(FEEDBACK_STATUSES),
  resolutionNotes: z.string().trim().max(4000, "Notes must be 4000 characters or fewer"),
});
export type FeedbackUpdateInput = z.infer<typeof feedbackUpdateSchema>;

/* -------------------------------------------------------------------------- */
/* Account deletion request                                                   */
/* -------------------------------------------------------------------------- */

export const accountDeletionRequestSchema = z.object({
  reason: z.string().trim().max(1000, "Please keep this under 1000 characters"),
  confirm: z.literal("on", { error: "Please confirm you want to request account deletion" }),
});
export type AccountDeletionRequestInput = z.infer<typeof accountDeletionRequestSchema>;

export const accountDeletionResolutionSchema = z.object({
  requestId: z.uuid(),
  status: z.enum(["completed", "declined"]),
  notes: z.string().trim().max(2000, "Notes must be 2000 characters or fewer"),
});

/* -------------------------------------------------------------------------- */
/* Analytics event names                                                      */
/* -------------------------------------------------------------------------- */

export const ANALYTICS_EVENT_TYPES = [
  "page_view",
  "film_view",
  "playback_start",
  "playback_error",
  "playback_complete",
  "search",
  "submission_start",
  "submission_complete",
] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];

export const analyticsEventSchema = z.object({
  type: z.enum(ANALYTICS_EVENT_TYPES),
  filmId: z.uuid().nullable().optional(),
  path: z
    .string()
    .max(300)
    .refine((value) => value.startsWith("/"), "Path must be site-relative")
    .optional(),
  metadata: z
    .object({
      query_length: z.number().int().min(0).max(200).optional(),
      result_count: z.number().int().min(0).max(100000).optional(),
      seconds: z.number().int().min(0).max(86400).optional(),
      provider: z.string().max(40).optional(),
      reason: z.string().max(80).optional(),
    })
    .strict()
    .optional(),
});
export type AnalyticsEventInput = z.infer<typeof analyticsEventSchema>;

export const analyticsBatchSchema = z.object({
  events: z.array(analyticsEventSchema).min(1).max(12),
});

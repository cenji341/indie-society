import { z } from "zod";
import { ROLES } from "@/lib/permissions/roles";
import {
  AI_VISUALS_VIOLATION_CATEGORY,
  MODERATION_VIOLATION_CATEGORIES,
} from "@/lib/policy/ai-visuals";

export const MODERATION_DECISIONS = ["approved", "rejected", "changes_requested"] as const;
export type ModerationDecision = (typeof MODERATION_DECISIONS)[number];

const violationCategoryField = z
  .union([z.enum(MODERATION_VIOLATION_CATEGORIES), z.literal("")])
  .optional()
  .default("");

export const moderationDecisionSchema = z
  .object({
    filmId: z.uuid(),
    decision: z.enum(MODERATION_DECISIONS),
    filmmakerFeedback: z.string().trim().max(4000, "Feedback must be 4000 characters or fewer"),
    privateNotes: z.string().trim().max(4000, "Private notes must be 4000 characters or fewer"),
    reason: z.string().trim().max(500, "Reason must be 500 characters or fewer"),
    violationCategory: violationCategoryField,
  })
  .superRefine((data, ctx) => {
    if (data.decision !== "approved" && data.filmmakerFeedback.length < 5) {
      ctx.addIssue({
        code: "custom",
        path: ["filmmakerFeedback"],
        message: "Explain the decision to the filmmaker (at least 5 characters).",
      });
    }
    if (data.violationCategory && data.decision !== "rejected") {
      ctx.addIssue({
        code: "custom",
        path: ["violationCategory"],
        message: "A violation category can only be recorded when rejecting a submission.",
      });
    }
    if (data.violationCategory === AI_VISUALS_VIOLATION_CATEGORY && data.decision !== "rejected") {
      ctx.addIssue({
        code: "custom",
        path: ["violationCategory"],
        message: "Primarily/substantially AI-generated visual violations require rejecting the submission.",
      });
    }
  });
export type ModerationDecisionInput = z.infer<typeof moderationDecisionSchema>;

export const publicationActionSchema = z.object({
  filmId: z.uuid(),
  action: z.enum(["publish", "unpublish"]),
});

export const featuredActionSchema = z.object({
  filmId: z.uuid(),
  featured: z.boolean(),
  order: z.number().int().min(0).max(10000).nullable(),
});

export const roleChangeSchema = z.object({
  userId: z.uuid(),
  role: z.enum(ROLES),
});

export const spotlightSchema = z.object({
  userId: z.union([z.uuid(), z.literal("")]),
});

export const revisionDecisionSchema = z
  .object({
    revisionId: z.uuid(),
    decision: z.enum(["approved", "rejected"]),
    feedback: z.string().trim().max(4000),
    privateNotes: z.string().trim().max(4000),
    violationCategory: violationCategoryField,
  })
  .superRefine((data, ctx) => {
    if (data.decision === "rejected" && data.feedback.length < 5) {
      ctx.addIssue({
        code: "custom",
        path: ["feedback"],
        message: "Explain the decision to the filmmaker (at least 5 characters).",
      });
    }
    if (data.violationCategory && data.decision !== "rejected") {
      ctx.addIssue({
        code: "custom",
        path: ["violationCategory"],
        message: "A violation category can only be recorded when rejecting a revision.",
      });
    }
  });

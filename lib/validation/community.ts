import { z } from "zod";

export const REPORT_TARGET_TYPES = ["film", "filmmaker"] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_REASONS = [
  "copyright",
  "misleading",
  "inappropriate",
  "harassment",
  "ai_generated_visuals",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  copyright: "Copyright concern",
  misleading: "Misleading information",
  inappropriate: "Inappropriate content",
  harassment: "Harassment",
  ai_generated_visuals: "Suspected primarily/substantially AI-generated visuals",
  other: "Other",
};

export const REPORT_STATUSES = ["open", "under_review", "resolved", "dismissed"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  open: "Open",
  under_review: "Under review",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

export const MAX_REPORT_DETAILS = 2000;

export const reportSchema = z
  .object({
    targetType: z.enum(REPORT_TARGET_TYPES),
    targetId: z.uuid("Invalid report target"),
    reason: z.enum(REPORT_REASONS, { error: "Choose a reason" }),
    details: z.string().trim().max(MAX_REPORT_DETAILS, "Details must be 2000 characters or fewer"),
  })
  .superRefine((data, ctx) => {
    if (data.reason === "other" && data.details.length < 10) {
      ctx.addIssue({
        code: "custom",
        path: ["details"],
        message: "Please describe the issue (at least 10 characters) when choosing Other.",
      });
    }
    if (data.reason === "ai_generated_visuals" && data.details.length < 10) {
      ctx.addIssue({
        code: "custom",
        path: ["details"],
        message:
          "Briefly describe what makes you suspect the visuals are primarily or substantially AI-generated (at least 10 characters). A moderator will review your report by hand — no automated detection score is used.",
      });
    }
  });
export type ReportInput = z.infer<typeof reportSchema>;

export const reportUpdateSchema = z.object({
  reportId: z.uuid(),
  status: z.enum(REPORT_STATUSES),
  resolutionNotes: z.string().trim().max(4000, "Notes must be 4000 characters or fewer"),
});
export type ReportUpdateInput = z.infer<typeof reportUpdateSchema>;

export const notificationIdSchema = z.uuid();

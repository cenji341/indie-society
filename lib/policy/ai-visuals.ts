/**
 * Official Indie Society policy: No AI-Generated Visuals.
 * The policy version must match public.current_no_ai_policy_version() in
 * supabase/migrations/20261223090800_no_ai_visuals_policy.sql.
 */
export const NO_AI_VISUALS_POLICY_VERSION = "2026-12-23.1";

export const NO_AI_VISUALS_STATEMENT =
  "Indie Society is dedicated to human creativity. We do not accept films or artwork containing AI-generated visuals.";

export const NO_AI_VISUALS_DECLARATION =
  "I confirm that my film and all submitted visual materials contain no generative AI-created imagery, footage, animation, or other visual creative content.";

export const NO_AI_VISUALS_SHORT_EXPLANATION =
  "Films containing generative AI-created visuals are not eligible for publication. Traditional CGI, 3D animation, digital illustration, photography, practical effects, compositing and non-generative editing tools remain welcome.";

export const NO_AI_VISUALS_PROHIBITED_EXAMPLES = [
  "AI-generated video footage, scenes or shots",
  "AI-generated animation, characters, backgrounds or environments",
  "AI-generated visual effects",
  "AI-generated film posters, thumbnails, promo art or other submitted visual assets",
  "AI-generated imagery that has only been edited by hand afterwards — human editing does not make AI-generated visuals eligible",
] as const;

export const NO_AI_VISUALS_PERMITTED_EXAMPLES = [
  "Traditional CGI and computer-generated imagery created with conventional 3D/modeling/animation tools",
  "3D animation and hand-authored motion graphics",
  "Digital illustration, painting, photography and film scans",
  "Practical effects, miniatures, prosthetics and in-camera work",
  "Compositing, colour grading, rotoscoping, matte painting and non-generative editing tools",
  "Software that includes AI-assisted features, as long as no generative AI-created visual content is used in the film, artwork or other submitted visual materials",
] as const;

export const NO_AI_VISUALS_REVIEW_NOTE =
  "Moderation is always a human decision. Automated AI-detection scores alone are never grounds to reject or remove a film, and filmmakers can provide clarification or evidence of their creative process.";

/** Moderation violation categories (stored on rejected reviews). */
export const MODERATION_VIOLATION_CATEGORIES = [
  "ai_generated_visuals",
  "rights_issue",
  "misleading_information",
  "inappropriate_content",
  "other",
] as const;
export type ModerationViolationCategory = (typeof MODERATION_VIOLATION_CATEGORIES)[number];

export const AI_VISUALS_VIOLATION_CATEGORY: ModerationViolationCategory = "ai_generated_visuals";

export const MODERATION_VIOLATION_CATEGORY_LABELS: Record<ModerationViolationCategory, string> = {
  ai_generated_visuals: "AI-generated visual content",
  rights_issue: "Rights or ownership concern",
  misleading_information: "Misleading information",
  inappropriate_content: "Inappropriate content",
  other: "Other policy concern",
};

export function isModerationViolationCategory(value: unknown): value is ModerationViolationCategory {
  return typeof value === "string" && (MODERATION_VIOLATION_CATEGORIES as readonly string[]).includes(value);
}

export function violationCategoryLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  return isModerationViolationCategory(value) ? MODERATION_VIOLATION_CATEGORY_LABELS[value] : value;
}

export function isAiViolationCategory(value: string | null | undefined): boolean {
  return value === AI_VISUALS_VIOLATION_CATEGORY;
}

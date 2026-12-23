/**
 * Official Indie Society policy: Human-Created Films.
 *
 * AI may be used as a minor supporting tool, but films must remain
 * predominantly human-created. The policy version must match
 * public.current_human_created_film_policy_version() in
 * supabase/migrations/20261223120000_human_created_film_policy.sql.
 */
export const HUMAN_CREATED_FILM_POLICY_VERSION = "2026-12-23.2";

export const HUMAN_CREATED_FILM_POLICY_STATEMENT =
  "Indie Society is a platform dedicated to human creativity and independent filmmaking. We welcome films that use AI as a minor supporting tool, but we do not accept films where AI-generated visuals make up a substantial part of the creative work. Our focus is on celebrating real filmmakers, original storytelling, and human artistic expression.";

export const AI_VISUAL_USE_QUESTION =
  "Was generative AI used to create any visual elements in this film?";

export const AI_VISUAL_USE_OPTIONS = ["none", "minor_supporting", "substantial"] as const;
export type AiVisualUse = (typeof AI_VISUAL_USE_OPTIONS)[number];

export const AI_VISUAL_USE_LABELS: Record<AiVisualUse, string> = {
  none: "No.",
  minor_supporting: "Yes, for minor supporting elements.",
  substantial: "Yes, for substantial visual content.",
};

export const AI_VISUAL_USE_DESCRIPTIONS: Record<AiVisualUse, string> = {
  none: "No generative AI was used to create visual elements in the film or its submitted artwork.",
  minor_supporting:
    "AI was a minor supporting tool (for example cleanup, small incidental elements or assistive production tools) and the film remains predominantly human-created.",
  substantial:
    "Generative AI makes up a substantial part of the film's visual content. This may not qualify under Indie Society's Human-Created Film Policy; a moderator will review the actual creative contribution.",
};

export const AI_VISUAL_USE_REQUIRED_ERROR =
  "Tell us whether generative AI was used to create any visual elements in this film.";

export const AI_VISUAL_USE_SUBSTANTIAL_WARNING =
  "Generative AI visual content that is substantial may not qualify under Indie Society's Human-Created Film Policy. A moderator will evaluate the actual contribution of AI to the finished film.";

export const AI_VISUAL_USE_MINOR_NOTE =
  "Minor AI assistance does not automatically prevent approval. Moderators evaluate the film's overall creative contribution.";

export const AI_VISUAL_USE_DISCLOSURE_NOTE =
  "Your disclosure is stored with its policy version and confirmation time, and is reviewed by a human moderator. Do not misrepresent the extent of generative AI used.";

export const HUMAN_CREATED_FILM_SHORT_EXPLANATION =
  "AI may be used as a minor supporting tool, but films must remain predominantly human-created. We do not reject a film simply because AI was used somewhere in its workflow — we evaluate the actual contribution of AI to the finished film.";

export const HUMAN_CREATED_FILM_ALLOWED_EXAMPLES = [
  "Traditional filmmaking and animation",
  "Human-created digital art and visual effects",
  "AI-assisted editing, restoration, or cleanup",
  "AI-powered audio cleanup and technical enhancements",
  "Minor AI-generated visual effects",
  "Small amounts of incidental AI-generated background imagery",
  "AI-assisted production tools that do not replace the filmmaker's primary creative work",
] as const;

export const HUMAN_CREATED_FILM_PROHIBITED_EXAMPLES = [
  "Films that are primarily AI-generated",
  "Films with substantial AI-generated scenes or sequences",
  "Films that depend on AI-generated imagery as their main visual identity",
  "Films that present largely AI-generated animation as human-created work",
  "Misrepresenting the extent of generative AI used",
] as const;

export const HUMAN_CREATED_FILM_REVIEW_NOTE =
  "Moderation is always a human decision. Moderators distinguish human-created films from human-created films with minor AI assistance and primarily AI-generated films, and evaluate the overall creative contribution rather than an arbitrary percentage threshold. Automated AI-detection scores alone are never grounds to reject or remove a film.";

/** Curated open-film notation: curated imports record available visual-authorship information rather than demanding proof of zero AI use. */
export const HUMAN_CREATED_FILM_CURATED_NOTES_LABEL =
  "Visual authorship & AI disclosure notes";

/** Moderation violation categories (stored on rejected reviews). Internal value retained for compatibility. */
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
  ai_generated_visuals: "Primarily or substantially AI-generated visuals",
  rights_issue: "Rights or ownership concern",
  misleading_information: "Misleading information / AI disclosure mismatch",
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

/* -------------------------------------------------------------------------- */
/* Legacy export names (kept so older imports fail soft and show new wording) */
/* -------------------------------------------------------------------------- */

/** @deprecated Use HUMAN_CREATED_FILM_POLICY_VERSION */
export const NO_AI_VISUALS_POLICY_VERSION = HUMAN_CREATED_FILM_POLICY_VERSION;
/** @deprecated Use HUMAN_CREATED_FILM_POLICY_STATEMENT */
export const NO_AI_VISUALS_STATEMENT = HUMAN_CREATED_FILM_POLICY_STATEMENT;
/** @deprecated Use AI_VISUAL_USE_REQUIRED_ERROR / AI_VISUAL_USE_QUESTION */
export const NO_AI_VISUALS_DECLARATION = AI_VISUAL_USE_REQUIRED_ERROR;
/** @deprecated Use HUMAN_CREATED_FILM_SHORT_EXPLANATION */
export const NO_AI_VISUALS_SHORT_EXPLANATION = HUMAN_CREATED_FILM_SHORT_EXPLANATION;
/** @deprecated Use HUMAN_CREATED_FILM_PROHIBITED_EXAMPLES */
export const NO_AI_VISUALS_PROHIBITED_EXAMPLES = HUMAN_CREATED_FILM_PROHIBITED_EXAMPLES;
/** @deprecated Use HUMAN_CREATED_FILM_ALLOWED_EXAMPLES */
export const NO_AI_VISUALS_PERMITTED_EXAMPLES = HUMAN_CREATED_FILM_ALLOWED_EXAMPLES;
/** @deprecated Use HUMAN_CREATED_FILM_REVIEW_NOTE */
export const NO_AI_VISUALS_REVIEW_NOTE = HUMAN_CREATED_FILM_REVIEW_NOTE;

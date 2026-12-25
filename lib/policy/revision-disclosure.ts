/**
 * Human-Created Film Policy inheritance rules for revisions of approved films.
 *
 * An ordinary revision of an already-approved film inherits the documented
 * policy disclosure and rights declarations that authorized the original film.
 * The inherited disclosure may have been recorded under an earlier policy
 * version; it stays valid for ordinary updates. A new, current-policy disclosure
 * is required only when the revision materially changes the declared AI
 * involvement, rights declarations or ownership, or when the original film has
 * no documented disclosure at all — missing evidence is never invented.
 */
import {
  AI_VISUAL_USE_OPTIONS,
  HUMAN_CREATED_FILM_POLICY_VERSION,
  type AiVisualUse,
} from "./ai-visuals";

export type RevisionDisclosureSource = "inherited" | "revision";

export interface DisclosureSourceFields {
  ai_visual_use?: string | null;
  ai_visual_use_explanation?: string | null;
  ai_policy_version?: string | null;
  ai_confirmed_at?: string | null;
  /** Legacy pre-2026-12-23.2 fields, accepted only when fully documented. */
  no_ai_visuals_confirmed?: boolean | null;
  no_ai_policy_version?: string | null;
  no_ai_confirmed_at?: string | null;
}

export interface RevisionPolicyFilmFields extends DisclosureSourceFields {
  owner_id?: string | null;
  is_original_work?: boolean | null;
  has_artwork_permission?: boolean | null;
  guidelines_accepted_at?: string | null;
}

export interface RevisionPolicyRevisionFields extends DisclosureSourceFields {
  ai_disclosure_source?: RevisionDisclosureSource | null;
  proposed_data?: Record<string, unknown> | null;
}

export interface DocumentedDisclosure {
  use: AiVisualUse;
  explanation: string;
  policyVersion: string;
  confirmedAt: string;
}

export interface ProposedDisclosure {
  use: AiVisualUse;
  explanation: string;
}

export interface RevisionMaterialChanges {
  aiDisclosureChanged: boolean;
  rightsChanged: boolean;
  ownershipChanged: boolean;
}

export interface RevisionDisclosureEvaluation {
  original: DocumentedDisclosure | null;
  proposed: ProposedDisclosure | null;
  material: RevisionMaterialChanges;
  source: RevisionDisclosureSource | "missing";
  effective: DocumentedDisclosure | null;
  valid: boolean;
  inherited: boolean;
  requiresUpdatedDisclosure: boolean;
}

/** Serializable subset of the approved film passed to the revision wizard. */
export interface RevisionPolicyBaseline {
  owner_id: string | null;
  ai_visual_use: AiVisualUse | null;
  ai_visual_use_explanation: string | null;
  ai_policy_version: string | null;
  ai_confirmed_at: string | null;
  no_ai_visuals_confirmed: boolean;
  no_ai_policy_version: string | null;
  no_ai_confirmed_at: string | null;
  is_original_work: boolean;
  has_artwork_permission: boolean;
  guidelines_accepted_at: string | null;
}

export function isAiVisualUse(value: unknown): value is AiVisualUse {
  return typeof value === "string" && (AI_VISUAL_USE_OPTIONS as readonly string[]).includes(value);
}

export function normalizeAiExplanation(use: string | null | undefined, explanation: unknown): string {
  if (use === "none") return "";
  return typeof explanation === "string" ? explanation.trim() : "";
}

/** Returns a disclosure only when the answer, policy version and timestamp are all recorded. */
export function extractDocumentedDisclosure(row: DisclosureSourceFields | null | undefined): DocumentedDisclosure | null {
  if (!row) return null;
  const policyVersion = typeof row.ai_policy_version === "string" ? row.ai_policy_version.trim() : "";
  const confirmedAt = typeof row.ai_confirmed_at === "string" ? row.ai_confirmed_at.trim() : "";
  if (isAiVisualUse(row.ai_visual_use) && policyVersion && confirmedAt) {
    return {
      use: row.ai_visual_use,
      explanation: normalizeAiExplanation(row.ai_visual_use, row.ai_visual_use_explanation),
      policyVersion,
      confirmedAt,
    };
  }
  // Legacy approvals are valid only if the old declaration also recorded a
  // policy version and confirmation time. A bare boolean is not enough.
  const legacyVersion = typeof row.no_ai_policy_version === "string" ? row.no_ai_policy_version.trim() : "";
  const legacyConfirmedAt = typeof row.no_ai_confirmed_at === "string" ? row.no_ai_confirmed_at.trim() : "";
  if (row.no_ai_visuals_confirmed === true && legacyVersion && legacyConfirmedAt) {
    return {
      use: "none",
      explanation: "",
      policyVersion: legacyVersion,
      confirmedAt: legacyConfirmedAt,
    };
  }
  return null;
}

export function extractProposedDisclosure(proposedData: Record<string, unknown> | null | undefined): ProposedDisclosure | null {
  if (!proposedData || typeof proposedData !== "object") return null;
  let use: unknown = typeof proposedData.ai_visual_use === "string" ? proposedData.ai_visual_use.trim() : "";
  if (!use && (proposedData.no_ai_visuals_confirmed === true || String(proposedData.no_ai_visuals_confirmed).toLowerCase() === "true")) {
    use = "none";
  }
  if (!isAiVisualUse(use)) return null;
  return {
    use,
    explanation: normalizeAiExplanation(use, proposedData.ai_visual_use_explanation),
  };
}

export function detectRevisionMaterialChanges(
  film: RevisionPolicyFilmFields,
  proposedData: Record<string, unknown> | null | undefined,
): RevisionMaterialChanges {
  const original = extractDocumentedDisclosure(film);
  const proposed = extractProposedDisclosure(proposedData);
  let aiDisclosureChanged = false;
  if (proposed) {
    // If the original disclosure is undocumented, any proposed answer is new.
    aiDisclosureChanged =
      !original ||
      proposed.use !== original.use ||
      proposed.explanation !== original.explanation;
  }

  let rightsChanged = false;
  if (proposedData && typeof proposedData === "object") {
    if (
      Object.prototype.hasOwnProperty.call(proposedData, "is_original_work") &&
      typeof proposedData.is_original_work === "boolean" &&
      proposedData.is_original_work !== Boolean(film.is_original_work)
    ) {
      rightsChanged = true;
    }
    if (
      Object.prototype.hasOwnProperty.call(proposedData, "has_artwork_permission") &&
      typeof proposedData.has_artwork_permission === "boolean" &&
      proposedData.has_artwork_permission !== Boolean(film.has_artwork_permission)
    ) {
      rightsChanged = true;
    }
  }

  let ownershipChanged = false;
  if (
    proposedData &&
    typeof proposedData === "object" &&
    Object.prototype.hasOwnProperty.call(proposedData, "owner_id") &&
    proposedData.owner_id !== null &&
    proposedData.owner_id !== undefined &&
    String(proposedData.owner_id) !== String(film.owner_id ?? "")
  ) {
    ownershipChanged = true;
  }

  return { aiDisclosureChanged, rightsChanged, ownershipChanged };
}

/** True when a revision must carry a freshly confirmed, current-policy disclosure. */
export function revisionNeedsUpdatedDisclosure(
  film: RevisionPolicyFilmFields,
  proposedData: Record<string, unknown> | null | undefined,
): boolean {
  if (!extractDocumentedDisclosure(film)) return true;
  const material = detectRevisionMaterialChanges(film, proposedData);
  return material.aiDisclosureChanged || material.rightsChanged || material.ownershipChanged;
}

/**
 * Evaluates whether a pending revision is authorized by either its inherited
 * original disclosure or a current-policy disclosure confirmed in the revision.
 */
export function evaluateRevisionDisclosure(
  film: RevisionPolicyFilmFields,
  revision: RevisionPolicyRevisionFields,
  currentPolicyVersion: string = HUMAN_CREATED_FILM_POLICY_VERSION,
): RevisionDisclosureEvaluation {
  const original = extractDocumentedDisclosure(film);
  const proposed = extractProposedDisclosure(revision.proposed_data);
  const material = detectRevisionMaterialChanges(film, revision.proposed_data);
  const materialChange = material.aiDisclosureChanged || material.rightsChanged || material.ownershipChanged;
  const documentedRevision = extractDocumentedDisclosure(revision);
  const explicitSource: RevisionDisclosureSource | null =
    revision.ai_disclosure_source === "inherited" || revision.ai_disclosure_source === "revision"
      ? revision.ai_disclosure_source
      : null;

  const revisionIsCurrent = Boolean(
    documentedRevision && documentedRevision.policyVersion === currentPolicyVersion,
  );

  if (!original || materialChange) {
    // A material change (or missing original disclosure) requires an updated
    // disclosure confirmed in this revision under the current policy version.
    if (
      explicitSource !== "inherited" &&
      (proposed !== null || explicitSource === "revision") &&
      revisionIsCurrent &&
      documentedRevision
    ) {
      return {
        original,
        proposed,
        material,
        source: "revision",
        effective: documentedRevision,
        valid: true,
        inherited: false,
        requiresUpdatedDisclosure: true,
      };
    }
    return {
      original,
      proposed,
      material,
      source: "revision",
      effective: null,
      valid: false,
      inherited: false,
      requiresUpdatedDisclosure: true,
    };
  }

  if (explicitSource === "revision") {
    if (revisionIsCurrent && documentedRevision) {
      return {
        original,
        proposed,
        material,
        source: "revision",
        effective: documentedRevision,
        valid: true,
        inherited: false,
        requiresUpdatedDisclosure: false,
      };
    }
    return {
      original,
      proposed,
      material,
      source: "revision",
      effective: null,
      valid: false,
      inherited: false,
      requiresUpdatedDisclosure: true,
    };
  }

  // Ordinary revision: inherit the documented original disclosure, including
  // one recorded under an earlier policy version. Legacy pending revisions have
  // no ai_disclosure_source column value but are still handled here.
  if (original) {
    return {
      original,
      proposed,
      material,
      source: "inherited",
      effective: original,
      valid: true,
      inherited: true,
      requiresUpdatedDisclosure: false,
    };
  }

  return {
    original,
    proposed,
    material,
    source: "missing",
    effective: null,
    valid: false,
    inherited: false,
    requiresUpdatedDisclosure: true,
  };
}

export const REVISION_PROPOSAL_INCOMPLETE_MESSAGE =
  "This proposal is incomplete and cannot be approved until the required fields are provided. Reject it or ask the filmmaker to resubmit.";

/** Single user-facing blocker message shared by the admin UI and server action. */
export function revisionApprovalBlocker(
  proposedPresent: boolean,
  evaluation: RevisionDisclosureEvaluation | null,
): string | null {
  if (!proposedPresent) return REVISION_PROPOSAL_INCOMPLETE_MESSAGE;
  if (!evaluation || evaluation.valid) return null;
  const material = evaluation.material;
  const materialChange = material.aiDisclosureChanged || material.rightsChanged || material.ownershipChanged;
  return materialChange
    ? "This revision materially changes the declared AI involvement, rights or ownership and needs an updated current Human-Created Film Policy disclosure. It cannot be approved until the filmmaker resubmits with that confirmation."
    : "This revision has no documented Human-Created Film Policy disclosure on the approved film or in the proposal, so it cannot be approved. Reject it or ask the filmmaker to confirm a disclosure.";
}

export function revisionPolicyBaselineFromFilm(film: RevisionPolicyFilmFields & { owner_id?: string | null }): RevisionPolicyBaseline {
  return {
    owner_id: film.owner_id ?? null,
    ai_visual_use: isAiVisualUse(film.ai_visual_use) ? film.ai_visual_use : null,
    ai_visual_use_explanation: film.ai_visual_use_explanation ?? null,
    ai_policy_version: film.ai_policy_version ?? null,
    ai_confirmed_at: film.ai_confirmed_at ?? null,
    no_ai_visuals_confirmed: Boolean(film.no_ai_visuals_confirmed),
    no_ai_policy_version: film.no_ai_policy_version ?? null,
    no_ai_confirmed_at: film.no_ai_confirmed_at ?? null,
    is_original_work: Boolean(film.is_original_work),
    has_artwork_permission: Boolean(film.has_artwork_permission),
    guidelines_accepted_at: film.guidelines_accepted_at ?? null,
  };
}

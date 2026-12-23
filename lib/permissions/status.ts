export const MODERATION_STATUSES = [
  "draft",
  "pending_review",
  "changes_requested",
  "approved",
  "rejected",
] as const;
export type ModerationStatus = (typeof MODERATION_STATUSES)[number];

export const PUBLICATION_STATUSES = ["unpublished", "published"] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

export const MODERATION_STATUS_LABELS: Record<ModerationStatus, string> = {
  draft: "Draft",
  pending_review: "Pending review",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
};

export const PUBLICATION_STATUS_LABELS: Record<PublicationStatus, string> = {
  unpublished: "Unpublished",
  published: "Published",
};

/**
 * State machine for moderation_status. Publication is a separate axis
 * (unpublished <-> published) that requires moderation_status = 'approved'.
 */
export const MODERATION_TRANSITIONS: Record<ModerationStatus, readonly ModerationStatus[]> = {
  draft: ["pending_review"],
  pending_review: ["approved", "changes_requested", "rejected"],
  changes_requested: ["pending_review"],
  approved: [],
  rejected: [],
};

export type ActorRole = "owner" | "moderator" | "admin" | "public";

export function canTransitionModeration(
  from: ModerationStatus,
  to: ModerationStatus,
  actor: ActorRole,
): boolean {
  if (!MODERATION_TRANSITIONS[from].includes(to)) return false;
  if (actor === "owner") {
    // Owners may only submit drafts or resubmit films with requested changes.
    return (from === "draft" || from === "changes_requested") && to === "pending_review";
  }
  if (actor === "moderator" || actor === "admin") {
    return from === "pending_review" && ["approved", "changes_requested", "rejected"].includes(to);
  }
  return false;
}

export function canPublishFilm(
  moderationStatus: ModerationStatus,
  publicationStatus: PublicationStatus,
): boolean {
  return moderationStatus === "approved" && publicationStatus === "unpublished";
}

export function canUnpublishFilm(publicationStatus: PublicationStatus): boolean {
  return publicationStatus === "published";
}

/** Owners can edit drafts and films with requested changes; approved films need a revision. */
export function ownerCanEditFilm(moderationStatus: ModerationStatus): boolean {
  return moderationStatus === "draft" || moderationStatus === "changes_requested";
}

export function isPubliclyVisible(moderationStatus: ModerationStatus, publicationStatus: PublicationStatus): boolean {
  return moderationStatus === "approved" && publicationStatus === "published";
}

export function moderationStatusLabel(status: string): string {
  return MODERATION_STATUS_LABELS[status as ModerationStatus] ?? status;
}

export function publicationStatusLabel(status: string): string {
  return PUBLICATION_STATUS_LABELS[status as PublicationStatus] ?? status;
}

const STATUS_TONES: Record<string, string> = {
  draft: "border-border bg-elevated text-secondary",
  pending_review: "border-warning/40 bg-warning/10 text-warning",
  changes_requested: "border-info/40 bg-info/10 text-info",
  approved: "border-success/40 bg-success/10 text-success",
  rejected: "border-accent/40 bg-accent/10 text-accent-hover",
  unpublished: "border-border bg-elevated text-secondary",
  published: "border-success/40 bg-success/10 text-success",
};

export function statusTone(status: string): string {
  return STATUS_TONES[status] ?? "border-border bg-elevated text-secondary";
}

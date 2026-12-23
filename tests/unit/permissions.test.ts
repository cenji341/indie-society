import { describe, expect, it } from "vitest";
import {
  ROLE_LABELS,
  ROLES,
  canAdminister,
  canFeatureFilms,
  canModerate,
  canSubmitFilms,
  isRole,
  isStaff,
} from "@/lib/permissions/roles";
import {
  MODERATION_STATUSES,
  MODERATION_TRANSITIONS,
  canPublishFilm,
  canTransitionModeration,
  canUnpublishFilm,
  isPubliclyVisible,
  moderationStatusLabel,
  ownerCanEditFilm,
  publicationStatusLabel,
  statusTone,
} from "@/lib/permissions/status";

describe("role helpers", () => {
  it("recognises valid roles only", () => {
    for (const role of ROLES) expect(isRole(role)).toBe(true);
    expect(isRole("superadmin")).toBe(false);
    expect(isRole(null)).toBe(false);
    expect(isRole(42)).toBe(false);
    expect(ROLE_LABELS).toEqual({
      member: "Member",
      filmmaker: "Filmmaker",
      moderator: "Moderator",
      admin: "Administrator",
    });
  });

  it("separates moderators from administrators", () => {
    expect(isStaff("member")).toBe(false);
    expect(isStaff("filmmaker")).toBe(false);
    expect(isStaff("moderator")).toBe(true);
    expect(isStaff("admin")).toBe(true);
    expect(canModerate("filmmaker")).toBe(false);
    expect(canModerate("moderator")).toBe(true);
    expect(canAdminister("moderator")).toBe(false);
    expect(canAdminister("admin")).toBe(true);
  });

  it("allows only filmmaker and staff accounts to submit films", () => {
    expect(canSubmitFilms("member")).toBe(false);
    expect(canSubmitFilms("filmmaker")).toBe(true);
    expect(canSubmitFilms("moderator")).toBe(true);
    expect(canSubmitFilms("admin")).toBe(true);
    expect(canSubmitFilms(null)).toBe(false);
  });

  it("allows only administrators to feature films", () => {
    expect(canFeatureFilms("moderator")).toBe(false);
    expect(canFeatureFilms("filmmaker")).toBe(false);
    expect(canFeatureFilms("admin")).toBe(true);
  });
});

describe("submission status state machine", () => {
  it("allows owners to submit drafts and resubmit requested changes only", () => {
    expect(canTransitionModeration("draft", "pending_review", "owner")).toBe(true);
    expect(canTransitionModeration("changes_requested", "pending_review", "owner")).toBe(true);
    expect(canTransitionModeration("pending_review", "changes_requested", "owner")).toBe(false);
    expect(canTransitionModeration("draft", "approved", "owner")).toBe(false);
    expect(canTransitionModeration("pending_review", "approved", "owner")).toBe(false);
    expect(canTransitionModeration("approved", "pending_review", "owner")).toBe(false);
    expect(canTransitionModeration("rejected", "pending_review", "owner")).toBe(false);
  });

  it("allows moderators and administrators to decide pending submissions only", () => {
    for (const actor of ["moderator", "admin"] as const) {
      expect(canTransitionModeration("pending_review", "approved", actor)).toBe(true);
      expect(canTransitionModeration("pending_review", "changes_requested", actor)).toBe(true);
      expect(canTransitionModeration("pending_review", "rejected", actor)).toBe(true);
      expect(canTransitionModeration("draft", "approved", actor)).toBe(false);
      expect(canTransitionModeration("changes_requested", "approved", actor)).toBe(false);
      expect(canTransitionModeration("approved", "rejected", actor)).toBe(false);
    }
  });

  it("never allows public users to transition submissions", () => {
    for (const from of MODERATION_STATUSES) {
      for (const to of MODERATION_STATUSES) {
        expect(canTransitionModeration(from, to, "public")).toBe(false);
      }
    }
  });

  it("keeps publication separate from moderation approval", () => {
    expect(canPublishFilm("approved", "unpublished")).toBe(true);
    expect(canPublishFilm("approved", "published")).toBe(false);
    expect(canPublishFilm("pending_review", "unpublished")).toBe(false);
    expect(canPublishFilm("rejected", "unpublished")).toBe(false);
    expect(canPublishFilm("draft", "unpublished")).toBe(false);
    expect(canPublishFilm("changes_requested", "unpublished")).toBe(false);
    expect(canUnpublishFilm("published")).toBe(true);
    expect(canUnpublishFilm("unpublished")).toBe(false);
  });

  it("defines only safe transitions in the transition table", () => {
    for (const from of MODERATION_STATUSES) {
      for (const to of MODERATION_TRANSITIONS[from]) {
        expect(canTransitionModeration(from, to, "owner") || canTransitionModeration(from, to, "moderator")).toBe(true);
      }
    }
    expect(MODERATION_TRANSITIONS.approved).toEqual([]);
    expect(MODERATION_TRANSITIONS.rejected).toEqual([]);
  });

  it("lets owners edit drafts and films with requested changes only", () => {
    expect(ownerCanEditFilm("draft")).toBe(true);
    expect(ownerCanEditFilm("changes_requested")).toBe(true);
    expect(ownerCanEditFilm("pending_review")).toBe(false);
    expect(ownerCanEditFilm("approved")).toBe(false);
    expect(ownerCanEditFilm("rejected")).toBe(false);
  });

  it("treats only approved + published films as publicly visible", () => {
    expect(isPubliclyVisible("approved", "published")).toBe(true);
    expect(isPubliclyVisible("approved", "unpublished")).toBe(false);
    expect(isPubliclyVisible("pending_review", "unpublished")).toBe(false);
    expect(isPubliclyVisible("rejected", "published")).toBe(false);
    expect(isPubliclyVisible("draft", "unpublished")).toBe(false);
  });

  it("provides human-readable labels and status tones", () => {
    expect(moderationStatusLabel("draft")).toBe("Draft");
    expect(moderationStatusLabel("pending_review")).toBe("Pending review");
    expect(moderationStatusLabel("changes_requested")).toBe("Changes requested");
    expect(moderationStatusLabel("approved")).toBe("Approved");
    expect(moderationStatusLabel("rejected")).toBe("Rejected");
    expect(moderationStatusLabel("something_else")).toBe("something_else");
    expect(publicationStatusLabel("published")).toBe("Published");
    expect(publicationStatusLabel("unpublished")).toBe("Unpublished");
    expect(statusTone("published")).toContain("success");
    expect(statusTone("rejected")).toContain("accent");
    expect(statusTone("unknown")).toContain("border-border");
  });
});

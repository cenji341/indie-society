import { describe, expect, it } from "vitest";
import { projectMatchesStatus } from "@/lib/submissions/project-status";

describe("project status filtering", () => {
  const published = { moderation_status: "approved", publication_status: "published" } as const;
  const waiting = { moderation_status: "approved", publication_status: "unpublished" } as const;
  const changes = { moderation_status: "changes_requested", publication_status: "unpublished" } as const;

  it("includes any project in the all filter", () => {
    expect(projectMatchesStatus(changes, "all")).toBe(true);
  });

  it("distinguishes approval from publication", () => {
    expect(projectMatchesStatus(waiting, "approved")).toBe(true);
    expect(projectMatchesStatus(waiting, "published")).toBe(false);
    expect(projectMatchesStatus(published, "published")).toBe(true);
  });

  it("matches the selected moderation state", () => {
    expect(projectMatchesStatus(changes, "changes_requested")).toBe(true);
    expect(projectMatchesStatus(changes, "pending_review")).toBe(false);
  });
});

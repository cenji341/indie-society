// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/lib/actions/moderation", () => ({
  changeUserRoleAction: vi.fn(),
  moderateFilmAction: vi.fn(),
  reviewRevisionAction: vi.fn(async () => ({})),
  setFeaturedFilmAction: vi.fn(),
  setPublicationAction: vi.fn(),
  setSpotlightAction: vi.fn(),
  updateReportAction: vi.fn(),
}));

import { RevisionReviewForm } from "@/components/moderation/moderation-controls";

afterEach(() => cleanup());

describe("RevisionReviewForm", () => {
  it("enables Approve & apply changes when the proposal is eligible", () => {
    render(<RevisionReviewForm revisionId="rev-1" approvalBlockedReason={null} />);
    expect(screen.getByRole("radio", { name: "Approve & apply changes" })).toBeEnabled();
    expect(screen.getByRole("radio", { name: "Reject proposal" })).toBeEnabled();
    expect(screen.queryByText(/Approval is unavailable/)).not.toBeInTheDocument();
  });

  it("disables approval when blocked while still allowing rejection with one clear note", () => {
    render(
      <RevisionReviewForm
        revisionId="rev-1"
        approvalBlockedReason="This revision has no documented disclosure."
      />,
    );
    expect(screen.getByRole("radio", { name: "Approve & apply changes" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Reject proposal" })).toBeEnabled();
    expect(screen.getByText(/Approval is unavailable while the blocker above applies/)).toBeVisible();
  });
});

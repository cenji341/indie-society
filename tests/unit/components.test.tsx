// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form-controls";
import { EmptyState, SectionHeading } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import { CommunityCard } from "@/components/home/community-card";
import { EmptyCatalogueHero } from "@/components/home/empty-catalogue-hero";
import { HumanCreatedFilmBadge, OfficialSelectionBadge } from "@/components/films/trust-badges";

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  window.localStorage.clear();
});

describe("Button", () => {
  it("renders an accessible button and fires click handlers", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<Button onClick={onClick}>Submit for review</Button>);
    const button = screen.getByRole("button", { name: "Submit for review" });
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not fire click handlers when disabled", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <Button onClick={onClick} disabled>
        Saving…
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Saving…" });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("form primitives", () => {
  it("associates labels with inputs, shows errors and marks inputs invalid", () => {
    render(
      <Field label="Film title" htmlFor="title" error="A film title is required" required>
        <Input id="title" aria-invalid aria-describedby="title-error" />
      </Field>,
    );
    const input = screen.getByLabelText(/Film title/);
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("A film title is required");
  });

  it("renders validation messages with appropriate roles", () => {
    render(
      <>
        <FormMessage message="Passwords do not match" />
        <FormMessage message="Profile updated." tone="success" />
      </>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Passwords do not match");
    expect(screen.getByRole("status")).toHaveTextContent("Profile updated.");
  });

  it("does not render empty form messages", () => {
    const { container } = render(<FormMessage message={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("status badges and editorial blocks", () => {
  it("shows friendly moderation and publication statuses", () => {
    render(
      <>
        <ModerationBadge status="pending_review" />
        <ModerationBadge status="changes_requested" />
        <PublicationBadge status="published" />
        <PublicationBadge status="unpublished" />
      </>,
    );
    expect(screen.getByText("Pending review")).toBeInTheDocument();
    expect(screen.getByText("Changes requested")).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("Unpublished")).toBeInTheDocument();
  });

  it("renders editorial section headings and empty states", () => {
    render(
      <SectionHeading
        index="01 — Featured selections"
        title="Selected by the Society"
        description="Films chosen by moderators."
      />,
    );
    expect(screen.getByRole("heading", { name: "Selected by the Society", level: 2 })).toBeInTheDocument();
    expect(screen.getByText("01 — Featured selections")).toBeInTheDocument();

    render(
      <EmptyState
        title="No films match those filters"
        description="Try a different title or genre."
        action={<button type="button">Clear all filters</button>}
      />,
    );
    expect(screen.getByRole("heading", { name: "No films match those filters", level: 3 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear all filters" })).toBeInTheDocument();
  });

  it("renders truthful trust badges without inventing ratings", () => {
    render(
      <>
        <OfficialSelectionBadge />
        <HumanCreatedFilmBadge />
      </>,
    );
    expect(screen.getByText("Official Selection")).toBeInTheDocument();
    expect(screen.getByText("Human-Created Film")).toBeInTheDocument();
    expect(screen.queryByText(/rating/i)).not.toBeInTheDocument();
  });

  it("renders the compact audience-first empty-catalogue hero without fake film actions", () => {
    render(<EmptyCatalogueHero />);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /A screening room for stories\s+outside the mainstream\./,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Explore the catalogue/ })).toHaveAttribute("href", "/films");
    expect(screen.getByRole("link", { name: /Meet the filmmakers/ })).toHaveAttribute("href", "/filmmakers");
    expect(screen.queryByRole("link", { name: /watch film/i })).not.toBeInTheDocument();
    expect(screen.getByText("Human-Created Film")).toBeInTheDocument();
  });

  it("shows the optional community invitation only with a URL and remembers dismissal", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<CommunityCard inviteUrl={null} />);
    expect(screen.queryByRole("complementary", { name: "Community invitation" })).not.toBeInTheDocument();

    rerender(<CommunityCard inviteUrl="https://discord.gg/indiesociety" />);
    const card = screen.getByRole("complementary", { name: "Community invitation" });
    expect(card).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Join our Discord" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Join Discord/ });
    expect(link).toHaveAttribute("href", "https://discord.gg/indiesociety");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    await user.click(screen.getByRole("button", { name: "Dismiss community invitation" }));
    expect(screen.queryByRole("complementary", { name: "Community invitation" })).not.toBeInTheDocument();
    expect(window.localStorage.getItem("indie-society-community-invite-dismissed")).toBe("1");
  });
});

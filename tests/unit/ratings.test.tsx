// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RatingDisplay } from "@/components/ratings/rating-display";
import { RatingControl } from "@/components/ratings/rating-control";
import {
  RATING_VALUES,
  formatRatingAverage,
  formatRatingCount,
  isValidRatingScore,
  normalizeRatingScore,
  normalizeRatingSummary,
  ratingSaveSchema,
  ratingValueSchema,
} from "@/lib/validation/ratings";

const { refreshMock, pushMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  pushMock: vi.fn(),
}));
const { setRatingMock, removeRatingMock } = vi.hoisted(() => ({
  setRatingMock: vi.fn(),
  removeRatingMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: pushMock }),
}));
vi.mock("@/lib/actions/ratings", () => ({
  setRatingAction: setRatingMock,
  removeRatingAction: removeRatingMock,
}));

const TARGET_ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  refreshMock.mockReset();
  pushMock.mockReset();
  setRatingMock.mockReset();
  removeRatingMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("rating validation and formatting", () => {
  it("accepts every half-star value from 0 to 5, including explicit zero", () => {
    expect(RATING_VALUES).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]);
    for (const value of RATING_VALUES) {
      expect(isValidRatingScore(value)).toBe(true);
      expect(ratingValueSchema.safeParse(value).success).toBe(true);
      expect(normalizeRatingScore(value)).toBe(value === 0 ? 0 : value);
    }
    expect(normalizeRatingScore(-0)).toBe(0);
    expect(Object.is(normalizeRatingScore(-0), 0)).toBe(true);
  });

  it("rejects out-of-range, non-half-step and non-numeric values", () => {
    for (const value of [-0.5, 5.5, 4.3, 2.25, Number.NaN, Number.POSITIVE_INFINITY, "4.5", null, undefined]) {
      expect(isValidRatingScore(value)).toBe(false);
      expect(ratingValueSchema.safeParse(value).success).toBe(false);
    }
    expect(
      ratingSaveSchema.safeParse({ targetType: "film", targetId: TARGET_ID, score: 4.5 }).success,
    ).toBe(true);
    expect(
      ratingSaveSchema.safeParse({ targetType: "episode", targetId: TARGET_ID, score: 4.5 }).success,
    ).toBe(false);
  });

  it("formats one-decimal averages and distinguishes zero ratings from no ratings", () => {
    expect(formatRatingAverage(4.7)).toBe("4.7");
    expect(formatRatingAverage(0)).toBe("0.0");
    expect(formatRatingAverage(null)).toBe("0.0");
    expect(formatRatingCount(0)).toBe("0 ratings");
    expect(formatRatingCount(1)).toBe("1 rating");
    expect(formatRatingCount(12)).toBe("12 ratings");
    expect(normalizeRatingSummary(null, 0)).toEqual({ average: null, count: 0 });
    expect(normalizeRatingSummary(0, 2)).toEqual({ average: 0, count: 2 });
    expect(normalizeRatingSummary("4.7", "3")).toEqual({ average: 4.7, count: 3 });
  });
});

describe("RatingDisplay", () => {
  it("shows Not yet rated when count is zero", () => {
    render(<RatingDisplay average={null} count={0} variant="detail" />);
    const display = screen.getByRole("img", { name: "Not yet rated" });
    expect(display).toHaveAttribute("data-rating-state", "empty");
    expect(display).toHaveTextContent("Not yet rated");
    expect(display).not.toHaveTextContent(/0\.0/);
  });

  it("shows 0.0 / 5 when members explicitly rated zero", () => {
    render(<RatingDisplay average={0} count={2} variant="detail" />);
    const display = screen.getByRole("img", { name: "Rated 0.0 out of 5 from 2 ratings" });
    expect(display).toHaveAttribute("data-rating-state", "rated");
    expect(display.textContent?.replace(/\s+/g, " ")).toContain("0.0 / 5");
    expect(display.textContent?.replace(/\s+/g, " ")).toContain("2 ratings");
  });

  it("renders fractional star fill for decimal averages", () => {
    const { container } = render(<RatingDisplay average={4.7} count={3} variant="detail" />);
    expect(screen.getByRole("img", { name: "Rated 4.7 out of 5 from 3 ratings" })).toBeInTheDocument();
    const stars = container.querySelectorAll<HTMLElement>("[data-rating-star]");
    expect(stars).toHaveLength(1);
    expect(stars[0]).toHaveAttribute("data-rating-fill", "4.70");
    // 4.7 / 5 = 94% of the five-star gradient (70% of the fifth star).
    expect(stars[0]).toHaveAttribute("data-rating-fill-percent", "94.00");
    expect(stars[0].style.backgroundImage).toContain("94.00%");
    expect(stars[0].style.width).toBe("100px");
  });

  it("renders compact card summaries with rated and empty states", () => {
    const { rerender } = render(<RatingDisplay average={4.5} count={5} variant="compact" />);
    expect(screen.getByRole("img", { name: "Rated 4.5 out of 5 from 5 ratings" })).toHaveTextContent(
      "4.5(5)",
    );
    rerender(<RatingDisplay average={null} count={0} variant="compact" />);
    expect(screen.getByRole("img", { name: "Not yet rated" })).toHaveTextContent("Not yet rated");
  });
});

describe("RatingControl", () => {
  it("shows the aggregate and a sign-in prompt that returns to the work when signed out", () => {
    render(
      <RatingControl
        targetType="film"
        targetId={TARGET_ID}
        slug="test-film"
        initialAverage={4.2}
        initialCount={3}
        initialUserRating={null}
        isAuthenticated={false}
        loginHref="/login?next=%2Ffilms%2Ftest-film"
      />,
    );
    expect(screen.getByRole("img", { name: "Rated 4.2 out of 5 from 3 ratings" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Sign in to rate" });
    expect(link).toHaveAttribute("href", "/login?next=%2Ffilms%2Ftest-film");
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("previews on hover, selects half stars, submits, and updates the summary", async () => {
    const user = userEvent.setup();
    setRatingMock.mockResolvedValue({ ok: true, score: 4.5, average: 4.5, count: 1 });
    const { container } = render(
      <RatingControl
        targetType="film"
        targetId={TARGET_ID}
        slug="test-film"
        initialAverage={null}
        initialCount={0}
        initialUserRating={null}
        isAuthenticated
        loginHref="/login?next=%2Ffilms%2Ftest-film"
      />,
    );

    expect(screen.getByRole("radiogroup", { name: "Rate this film" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(11);

    const fourAndHalf = screen.getByRole("radio", { name: "Rate 4.5 out of 5" });
    await user.hover(fourAndHalf);
    expect(screen.getByText("Preview 4.5 / 5")).toBeInTheDocument();
    expect(container.querySelector('[data-rating-selection]')).toHaveTextContent("Preview 4.5 / 5");

    await user.click(fourAndHalf);
    expect(fourAndHalf).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Your rating 4.5 / 5")).toBeInTheDocument();

    const submit = screen.getByRole("button", { name: "Submit rating" });
    await user.click(submit);
    await screen.findByText("Rating submitted.");
    expect(setRatingMock).toHaveBeenCalledWith({
      targetType: "film",
      targetId: TARGET_ID,
      slug: "test-film",
      score: 4.5,
    });
    expect(screen.getByRole("img", { name: "Rated 4.5 out of 5 from 1 rating" })).toHaveTextContent(
      /4\.5\s*\/\s*5/,
    );
    expect(screen.getByRole("button", { name: "Remove rating" })).toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalled();
  });

  it("supports an explicit zero rating and displays 0.0 / 5", async () => {
    const user = userEvent.setup();
    setRatingMock.mockResolvedValue({ ok: true, score: 0, average: 0, count: 1 });
    render(
      <RatingControl
        targetType="series"
        targetId={TARGET_ID}
        slug="test-series"
        initialAverage={null}
        initialCount={0}
        initialUserRating={null}
        isAuthenticated
        loginHref="/login?next=%2Fseries%2Ftest-series"
      />,
    );
    expect(screen.getByRole("radiogroup", { name: "Rate this series" })).toBeInTheDocument();
    const zero = screen.getByRole("radio", { name: "Rate 0 out of 5 (zero stars)" });
    await user.click(zero);
    expect(zero).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Your rating 0.0 / 5")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Submit rating" }));
    await screen.findByText("Rating submitted.");
    expect(setRatingMock).toHaveBeenCalledWith({
      targetType: "series",
      targetId: TARGET_ID,
      slug: "test-series",
      score: 0,
    });
    expect(screen.getByRole("img", { name: "Rated 0.0 out of 5 from 1 rating" })).toBeInTheDocument();
  });

  it("moves between half-star values with arrow/Home/End keys", async () => {
    const user = userEvent.setup();
    render(
      <RatingControl
        targetType="film"
        targetId={TARGET_ID}
        slug="test-film"
        initialAverage={null}
        initialCount={0}
        initialUserRating={null}
        isAuthenticated
        loginHref="/login?next=%2Ffilms%2Ftest-film"
      />,
    );
    const zero = screen.getByRole("radio", { name: "Rate 0 out of 5 (zero stars)" });
    zero.focus();
    await user.keyboard("{ArrowRight}");
    const half = screen.getByRole("radio", { name: "Rate 0.5 out of 5" });
    expect(half).toHaveAttribute("aria-checked", "true");
    expect(half).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Rate 1.0 out of 5" })).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{ArrowLeft}");
    expect(half).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{End}");
    expect(screen.getByRole("radio", { name: "Rate 5.0 out of 5" })).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{Home}");
    expect(zero).toHaveAttribute("aria-checked", "true");
    expect(zero).toHaveFocus();
  });

  it("changes an existing rating and removes it with updated summaries", async () => {
    const user = userEvent.setup();
    setRatingMock.mockResolvedValue({ ok: true, score: 2.5, average: 3.5, count: 2 });
    removeRatingMock.mockResolvedValue({ ok: true, score: null, average: 4, count: 1 });
    render(
      <RatingControl
        targetType="film"
        targetId={TARGET_ID}
        slug="test-film"
        initialAverage={4.5}
        initialCount={2}
        initialUserRating={4.5}
        isAuthenticated
        loginHref="/login?next=%2Ffilms%2Ftest-film"
      />,
    );
    expect(screen.getByRole("radio", { name: "Rate 4.5 out of 5" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: "Rate 2.5 out of 5" }));
    expect(screen.getByRole("button", { name: "Update rating" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Update rating" }));
    await screen.findByText("Rating updated.");
    expect(setRatingMock).toHaveBeenCalledWith({
      targetType: "film",
      targetId: TARGET_ID,
      slug: "test-film",
      score: 2.5,
    });
    expect(screen.getByRole("img", { name: "Rated 3.5 out of 5 from 2 ratings" })).toHaveTextContent(
      /3\.5\s*\/\s*5/,
    );

    await user.click(screen.getByRole("button", { name: "Remove rating" }));
    await screen.findByText("Rating removed.");
    expect(removeRatingMock).toHaveBeenCalledWith({
      targetType: "film",
      targetId: TARGET_ID,
      slug: "test-film",
    });
    expect(screen.getByRole("img", { name: "Rated 4.0 out of 5 from 1 rating" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove rating" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Update rating" })).not.toBeInTheDocument();
  });

  it("redirects to the return path if a submission discovers the session expired", async () => {
    const user = userEvent.setup();
    setRatingMock.mockResolvedValue({ ok: false, requiresAuth: true });
    render(
      <RatingControl
        targetType="film"
        targetId={TARGET_ID}
        slug="test-film"
        initialAverage={null}
        initialCount={0}
        initialUserRating={null}
        isAuthenticated
        loginHref="/login?next=%2Ffilms%2Ftest-film"
      />,
    );
    await user.click(screen.getByRole("radio", { name: "Rate 3.0 out of 5" }));
    await user.click(screen.getByRole("button", { name: "Submit rating" }));
    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith("/login?next=%2Ffilms%2Ftest-film"),
    );
  });
});

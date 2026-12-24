// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CinematicHero, type HeroSlide } from "@/components/home/cinematic-hero";

vi.mock("next/image", () => ({
  default: function MockImage({
    src,
    alt,
    onLoad,
    onError,
    className,
    sizes,
    loading,
    draggable,
  }: {
    src: string;
    alt: string;
    onLoad?: () => void;
    onError?: () => void;
    className?: string;
    sizes?: string;
    loading?: "eager" | "lazy";
    draggable?: boolean;
  }) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        onLoad={onLoad}
        onError={onError}
        className={className}
        sizes={sizes}
        loading={loading}
        draggable={draggable}
      />
    );
  },
}));

vi.mock("next/link", () => ({
  default: function MockLink({
    href,
    children,
    ...rest
  }: { href: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

vi.mock("@/components/films/favorite-button", () => ({
  FavoriteButton: ({
    filmId,
    slug,
    initialSaved,
    loginHref,
  }: {
    filmId: string;
    slug: string;
    initialSaved: boolean;
    isAuthenticated: boolean;
    loginHref: string;
    className?: string;
  }) => (
    <a
      href={loginHref}
      data-testid="favorite-button"
      data-film-id={filmId}
      data-slug={slug}
      data-saved={String(initialSaved)}
    >
      Save to watchlist
    </a>
  ),
}));

const TITLES = ["First Film", "Second Film", "Third Film", "Fourth Film"];

function makeSlides(count = 3): HeroSlide[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `film-${index + 1}`,
    slug: `film-${index + 1}`,
    title: TITLES[index] ?? `Film ${index + 1}`,
    synopsis: `Synopsis for ${TITLES[index] ?? `Film ${index + 1}`}`,
    releaseYear: 2020 + index,
    runtimeMinutes: 100 + index,
    genreName: "Drama",
    filmmakerName: `Director ${index + 1}`,
    filmmakerUsername: `director-${index + 1}`,
    studioName: null,
    isFeatured: true,
    isCurated: false,
    posterUrl: `https://example.test/poster-${index + 1}.jpg`,
    backdropUrl: `https://example.test/backdrop-${index + 1}.jpg`,
    hasStillBackdrop: true,
    watchHref: `/films/film-${index + 1}#watch-film`,
    watchKind: "internal" as const,
  }));
}

class MockIntersectionObserver {
  static last: MockIntersectionObserver | null = null;
  callback: IntersectionObserverCallback;
  root = null;
  rootMargin = "0px";
  thresholds = [0];

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    MockIntersectionObserver.last = this;
  }

  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  trigger(isIntersecting: boolean) {
    this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

let prefersReducedMotion = false;

function installMatchMedia() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: prefersReducedMotion && query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  fireEvent(document, new Event("visibilitychange"));
}

function renderHero(
  overrides: Partial<{
    slides: HeroSlide[];
    favoriteIds: string[];
    isAuthenticated: boolean;
  }> = {},
) {
  const props = {
    slides: makeSlides(3),
    favoriteIds: [] as string[],
    isAuthenticated: false,
    ...overrides,
  };
  const view = render(<CinematicHero {...props} />);
  const section = screen.getByRole("region", { name: "Featured films" });
  return { ...view, section };
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function dispatchPointer(
  target: Element,
  type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel",
  options: {
    clientX: number;
    clientY?: number;
    pointerId?: number;
    pointerType?: string;
    button?: number;
    isPrimary?: boolean;
  },
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: options.clientX,
    clientY: options.clientY ?? 100,
    button: options.button ?? 0,
  });
  Object.defineProperty(event, "pointerId", { value: options.pointerId ?? 1 });
  Object.defineProperty(event, "pointerType", { value: options.pointerType ?? "mouse" });
  Object.defineProperty(event, "isPrimary", { value: options.isPrimary ?? true });
  fireEvent(target, event);
}

function drag(
  section: Element,
  fromX: number,
  toX: number,
  options: { pointerType?: string; pointerId?: number; target?: Element } = {},
) {
  const target = options.target ?? section;
  const pointerType = options.pointerType ?? "mouse";
  const pointerId = options.pointerId ?? 1;
  act(() => {
    dispatchPointer(target, "pointerdown", { clientX: fromX, pointerType, pointerId });
  });
  act(() => {
    dispatchPointer(target, "pointermove", {
      clientX: fromX + (toX - fromX) / 2,
      pointerType,
      pointerId,
    });
  });
  act(() => {
    dispatchPointer(target, "pointermove", { clientX: toX, pointerType, pointerId });
  });
  act(() => {
    dispatchPointer(target, "pointerup", { clientX: toX, pointerType, pointerId });
  });
}

function heading() {
  return screen.getByRole("heading", { level: 1 }).textContent;
}

beforeEach(() => {
  vi.useFakeTimers();
  prefersReducedMotion = false;
  installMatchMedia();
  MockIntersectionObserver.last = null;
  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
  setVisibility("visible");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("CinematicHero", () => {
  it("renders the first featured film immediately with synchronized controls and actions", () => {
    renderHero({
      slides: makeSlides(4),
      favoriteIds: ["film-2"],
      isAuthenticated: true,
    });

    expect(heading()).toBe("First Film");
    expect(screen.getByRole("link", { name: /Watch film/ })).toHaveAttribute("href", "/films/film-1#watch-film");
    expect(screen.getByRole("link", { name: /More info/ })).toHaveAttribute("href", "/films/film-1");
    expect(screen.getByTestId("favorite-button")).toHaveAttribute("data-film-id", "film-1");
    expect(screen.getByTestId("favorite-button")).toHaveAttribute("data-saved", "false");

    const thumbnails = screen.getAllByRole("button", { name: /Show featured film thumbnail/ });
    const dots = screen.getAllByRole("button", { name: /^Show featured film (?!thumbnail )/ });
    expect(thumbnails).toHaveLength(4);
    expect(dots).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Show featured film thumbnail First Film" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Show featured film First Film" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Show featured film thumbnail Second Film" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(document.querySelector("[data-hero-progress]")).not.toBeNull();
  });

  it("autoplays every 6 seconds, loops, and keeps all film information synchronized", () => {
    renderHero({ slides: makeSlides(3) });

    expect(heading()).toBe("First Film");
    advance(5999);
    expect(heading()).toBe("First Film");
    advance(1);
    expect(heading()).toBe("Second Film");
    expect(screen.getByRole("link", { name: /Watch film/ })).toHaveAttribute("href", "/films/film-2#watch-film");
    expect(screen.getByRole("link", { name: /More info/ })).toHaveAttribute("href", "/films/film-2");
    expect(screen.getByTestId("favorite-button")).toHaveAttribute("data-film-id", "film-2");
    expect(screen.getByRole("button", { name: "Show featured film thumbnail Second Film" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Show featured film Second Film" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    advance(6000);
    expect(heading()).toBe("Third Film");
    advance(6000);
    expect(heading()).toBe("First Film");

    // A single interval: no double-advance after repeated cycles.
    advance(6000);
    expect(heading()).toBe("Second Film");
  });

  it("switches films immediately from thumbnails and pagination dots, resetting the countdown", () => {
    renderHero({ slides: makeSlides(3) });

    advance(4000);
    fireEvent.click(screen.getByRole("button", { name: "Show featured film thumbnail Third Film" }));
    expect(heading()).toBe("Third Film");
    advance(5999);
    expect(heading()).toBe("Third Film");
    advance(1);
    expect(heading()).toBe("First Film");

    advance(3000);
    fireEvent.click(screen.getByRole("button", { name: "Show featured film Second Film" }));
    expect(heading()).toBe("Second Film");
    advance(5999);
    expect(heading()).toBe("Second Film");
    advance(1);
    expect(heading()).toBe("Third Film");

    // Re-selecting the active film still restarts the full interval.
    advance(5000);
    fireEvent.click(screen.getByRole("button", { name: "Show featured film Third Film" }));
    expect(heading()).toBe("Third Film");
    advance(5999);
    expect(heading()).toBe("Third Film");
    advance(1);
    expect(heading()).toBe("First Film");
  });

  it("supports keyboard arrow navigation and updates the live region only for manual changes", () => {
    const { section } = renderHero({ slides: makeSlides(3) });
    const status = screen.getByRole("status");

    advance(6000);
    expect(heading()).toBe("Second Film");
    expect(status).toHaveTextContent("");

    fireEvent.keyDown(section, { key: "ArrowRight" });
    expect(heading()).toBe("Third Film");
    expect(status).toHaveTextContent("Featured film 3 of 3: Third Film");

    fireEvent.keyDown(section, { key: "ArrowRight" });
    expect(heading()).toBe("First Film");

    fireEvent.keyDown(section, { key: "ArrowLeft" });
    expect(heading()).toBe("Third Film");
  });

  it("pauses autoplay on hero and thumbnail hover and resumes the remaining time", () => {
    const { section } = renderHero({ slides: makeSlides(3) });

    advance(3000);
    fireEvent.mouseEnter(section);
    advance(10000);
    expect(heading()).toBe("First Film");
    expect(document.querySelector("[data-hero-progress]")).toHaveStyle({ animationPlayState: "paused" });

    fireEvent.mouseLeave(section);
    advance(2999);
    expect(heading()).toBe("First Film");
    advance(1);
    expect(heading()).toBe("Second Film");

    const thumbnails = screen.getByRole("group", { name: "Featured film thumbnails" });
    advance(2000);
    fireEvent.mouseEnter(thumbnails);
    advance(9000);
    expect(heading()).toBe("Second Film");
    fireEvent.mouseLeave(thumbnails);
    advance(4000);
    expect(heading()).toBe("Third Film");
  });

  it("pauses autoplay when the browser tab or hero is hidden", () => {
    renderHero({ slides: makeSlides(3) });

    advance(2000);
    act(() => setVisibility("hidden"));
    advance(12000);
    expect(heading()).toBe("First Film");
    act(() => setVisibility("visible"));
    advance(4000);
    expect(heading()).toBe("Second Film");

    const observer = MockIntersectionObserver.last;
    expect(observer).not.toBeNull();
    act(() => observer?.trigger(false));
    advance(12000);
    expect(heading()).toBe("Second Film");
    act(() => observer?.trigger(true));
    advance(6000);
    expect(heading()).toBe("Third Film");
  });

  it("pauses autoplay while keyboard focus is inside the carousel and resumes after focus leaves", () => {
    renderHero({ slides: makeSlides(3) });
    const thumbnail = screen.getByRole("button", { name: "Show featured film thumbnail First Film" });
    vi.spyOn(thumbnail, "matches").mockImplementation((selector) => selector === ":focus-visible");

    advance(2000);
    act(() => {
      thumbnail.focus();
    });
    advance(10000);
    expect(heading()).toBe("First Film");

    act(() => {
      thumbnail.blur();
    });
    advance(4000);
    expect(heading()).toBe("Second Film");
  });

  it("navigates with mouse drag, ignores small or vertical movement and interactive controls", () => {
    const { section } = renderHero({ slides: makeSlides(4) });

    // Below threshold.
    drag(section, 400, 340);
    expect(heading()).toBe("First Film");

    // Drag left -> next film, then timer resets.
    advance(4000);
    drag(section, 400, 310);
    expect(heading()).toBe("Second Film");
    advance(5999);
    expect(heading()).toBe("Second Film");
    advance(1);
    expect(heading()).toBe("Third Film");

    // Drag right -> previous film.
    drag(section, 300, 390);
    expect(heading()).toBe("Second Film");

    // Vertical motion is not treated as carousel navigation.
    drag(section, 400, 400);
    act(() => {
      dispatchPointer(section, "pointerdown", { clientX: 400, clientY: 100 });
      dispatchPointer(section, "pointermove", { clientX: 410, clientY: 160 });
      dispatchPointer(section, "pointerup", { clientX: 410, clientY: 160 });
    });
    expect(heading()).toBe("Second Film");

    // Starting on a thumbnail must keep the thumbnail independently clickable.
    const thumbnail = screen.getByRole("button", { name: "Show featured film thumbnail Third Film" });
    drag(section, 400, 280, { target: thumbnail });
    expect(heading()).toBe("Second Film");
  });

  it("supports touch swiping on mobile with a swipe threshold", () => {
    renderHero({ slides: makeSlides(3) });
    const section = screen.getByRole("region", { name: "Featured films" });

    drag(section, 300, 260, { pointerType: "touch", pointerId: 7 });
    expect(heading()).toBe("First Film");

    drag(section, 300, 240, { pointerType: "touch", pointerId: 8 });
    expect(heading()).toBe("Second Film");

    drag(section, 220, 290, { pointerType: "touch", pointerId: 9 });
    expect(heading()).toBe("First Film");
  });

  it("handles rapid manual navigation without leaving stale outgoing layers or duplicate timers", () => {
    renderHero({ slides: makeSlides(4) });

    const thumbnails = ["Second Film", "Third Film", "Fourth Film", "Second Film"];
    thumbnails.forEach((title) => {
      act(() => {
        fireEvent.click(screen.getByRole("button", { name: `Show featured film thumbnail ${title}` }));
      });
    });
    expect(heading()).toBe("Second Film");
    advance(6000);
    expect(heading()).toBe("Third Film");
  });

  it("disables rotation and unnecessary navigation controls for a single film", () => {
    renderHero({ slides: makeSlides(1) });

    expect(heading()).toBe("First Film");
    expect(screen.queryByRole("group", { name: "Choose featured film" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Featured film thumbnails" })).not.toBeInTheDocument();
    expect(document.querySelector("[data-hero-progress]")).toBeNull();

    advance(30000);
    expect(heading()).toBe("First Film");
  });

  it("respects prefers-reduced-motion by disabling autoplay while keeping manual navigation", () => {
    prefersReducedMotion = true;
    installMatchMedia();
    renderHero({ slides: makeSlides(3) });

    advance(30000);
    expect(heading()).toBe("First Film");
    expect(document.querySelector("[data-hero-progress]")).toHaveStyle({ animationPlayState: "paused" });

    fireEvent.click(screen.getByRole("button", { name: "Show featured film thumbnail Second Film" }));
    expect(heading()).toBe("Second Film");
    fireEvent.click(screen.getByRole("button", { name: "Show featured film Third Film" }));
    expect(heading()).toBe("Third Film");
  });
});

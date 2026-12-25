"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { toOptimizedImageSrc } from "@/lib/utils/images";
import Link from "next/link";
import { ArrowRight, ExternalLink, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FavoriteButton } from "@/components/films/favorite-button";
import { CuratedFilmBadge, HumanCreatedFilmBadge, OfficialSelectionBadge } from "@/components/films/trust-badges";
import { formatRuntime, getInitials } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";

export interface HeroSlide {
  id: string;
  slug: string;
  title: string;
  synopsis: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  genreName: string | null;
  filmmakerName: string;
  filmmakerUsername: string | null;
  studioName: string | null;
  isFeatured: boolean;
  isCurated: boolean;
  posterUrl: string | null;
  backdropUrl: string | null;
  /** True when backdropUrl is a real film still; false when it falls back to the poster. */
  hasStillBackdrop: boolean;
  watchHref: string | null;
  watchKind: "internal" | "external" | null;
}

const AUTOPLAY_INTERVAL_MS = 6000;
const CROSSFADE_MS = 600;
const MOUSE_DRAG_THRESHOLD_PX = 70;
const TOUCH_SWIPE_THRESHOLD_PX = 50;
const DRAG_START_THRESHOLD_PX = 8;
const NEXT_IMAGE_PRELOAD_DELAY_MS = 1200;
const DRAG_IGNORE_SELECTOR = 'a, button, input, select, textarea, label, [role="button"], [data-hero-selector]';

interface CarouselState {
  index: number;
  outgoing: number | null;
  timerKey: number;
}

type PointerPhase = "idle" | "pressed" | "dragging";

interface DragState {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  active: boolean;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", update);
      return () => media.removeEventListener("change", update);
    }
    media.addListener(update);
    return () => media.removeListener(update);
  }, []);

  return reduced;
}

function usePageVisible(): boolean {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  return visible;
}

function useElementInView(ref: RefObject<HTMLElement | null>): boolean {
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0.01 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return inView;
}

/**
 * Full-bleed cinematic hero built from real published films. Autoplay,
 * thumbnails, pagination dots, keyboard arrows, mouse drag and touch swipe all
 * drive the same active index so the artwork, metadata, actions and watchlist
 * state stay synchronized. Autoplay pauses while the visitor is hovering,
 * dragging, focused inside the carousel, or when the page/hero is hidden.
 */
export function CinematicHero({
  slides,
  favoriteIds,
  isAuthenticated,
}: {
  slides: HeroSlide[];
  favoriteIds: string[];
  isAuthenticated: boolean;
}) {
  if (slides.length === 0) return null;
  return <HeroCarousel slides={slides} favoriteIds={favoriteIds} isAuthenticated={isAuthenticated} />;
}

function HeroCarousel({
  slides,
  favoriteIds,
  isAuthenticated,
}: {
  slides: HeroSlide[];
  favoriteIds: string[];
  isAuthenticated: boolean;
}) {
  const slideCount = slides.length;
  const showSelector = slideCount > 1;

  const [carousel, setCarousel] = useState<CarouselState>({ index: 0, outgoing: null, timerKey: 0 });
  const safeIndex = Math.min(carousel.index, slideCount - 1);
  const film = slides[safeIndex];

  const [hoverHero, setHoverHero] = useState(false);
  const [hoverSelector, setHoverSelector] = useState(false);
  const [selectorPointerActive, setSelectorPointerActive] = useState(false);
  const [pointerPhase, setPointerPhase] = useState<PointerPhase>("idle");
  const [keyboardFocusWithin, setKeyboardFocusWithin] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [preloadReady, setPreloadReady] = useState(false);
  const [loadedIds, setLoadedIds] = useState<ReadonlySet<string>>(() => new Set());

  const sectionRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const reducedMotion = usePrefersReducedMotion();
  const pageVisible = usePageVisible();
  const heroInView = useElementInView(sectionRef);

  const canAutoplay = showSelector && !reducedMotion;
  const autoplayPaused =
    !canAutoplay ||
    hoverHero ||
    hoverSelector ||
    selectorPointerActive ||
    pointerPhase !== "idle" ||
    keyboardFocusWithin ||
    !pageVisible ||
    !heroInView;

  const savedSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const backdropSrc = film.backdropUrl ?? film.posterUrl;

  const goTo = useCallback(
    (rawIndex: number) => {
      setCarousel((prev) => {
        if (slides.length <= 1) return prev;
        const count = slides.length;
        const next = ((rawIndex % count) + count) % count;
        return {
          index: next,
          outgoing: next === prev.index ? null : prev.index,
          timerKey: prev.timerKey + 1,
        };
      });
    },
    [slides.length],
  );

  const advance = useCallback(() => {
    setCarousel((prev) => {
      const count = slides.length;
      if (count <= 1) return prev;
      const current = Math.min(prev.index, count - 1);
      const next = (current + 1) % count;
      return { index: next, outgoing: current, timerKey: prev.timerKey + 1 };
    });
  }, [slides.length]);

  const selectFilm = useCallback(
    (rawIndex: number) => {
      const count = slides.length;
      if (count <= 1) return;
      const next = ((rawIndex % count) + count) % count;
      goTo(next);
      setAnnouncement(`Featured film ${next + 1} of ${count}: ${slides[next].title}`);
    },
    [goTo, slides],
  );

  // Single managed autoplay timer. Pausing stores the remaining time and
  // resuming continues from there; every manual selection resets it to 6s.
  const remainingRef = useRef(AUTOPLAY_INTERVAL_MS);
  const startedAtRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastTimerKeyRef = useRef(carousel.timerKey);

  useEffect(() => {
    if (lastTimerKeyRef.current !== carousel.timerKey) {
      lastTimerKeyRef.current = carousel.timerKey;
      remainingRef.current = AUTOPLAY_INTERVAL_MS;
      startedAtRef.current = null;
    }
    if (!canAutoplay || autoplayPaused) return;

    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      startedAtRef.current = null;
      remainingRef.current = AUTOPLAY_INTERVAL_MS;
      advance();
    }, Math.max(0, remainingRef.current));

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (startedAtRef.current !== null) {
        const elapsed = Date.now() - startedAtRef.current;
        remainingRef.current = Math.max(0, remainingRef.current - elapsed);
        startedAtRef.current = null;
      }
    };
  }, [advance, autoplayPaused, canAutoplay, carousel.timerKey]);

  // Remove the outgoing backdrop once the fade has completed and the incoming
  // artwork is ready, preventing empty/black frames on slower connections.
  const markLoaded = useCallback((id: string) => {
    setLoadedIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);
  const activeReady = !backdropSrc || loadedIds.has(film.id);

  useEffect(() => {
    if (carousel.outgoing === null || !activeReady) return;
    const delay = reducedMotion ? 0 : CROSSFADE_MS + 50;
    const timeout = window.setTimeout(() => {
      setCarousel((prev) =>
        prev.outgoing === carousel.outgoing && prev.index === carousel.index
          ? { ...prev, outgoing: null }
          : prev,
      );
    }, delay);
    return () => window.clearTimeout(timeout);
  }, [activeReady, carousel.index, carousel.outgoing, reducedMotion]);

  // Defer warming the next hero backdrop until after the initial LCP image.
  useEffect(() => {
    if (slideCount <= 1) return;
    const timeout = window.setTimeout(() => setPreloadReady(true), NEXT_IMAGE_PRELOAD_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [slideCount]);

  // Safety net: release a touch/mouse press that ends outside the hero.
  useEffect(() => {
    if (pointerPhase === "idle") return;
    const cancel = () => {
      dragRef.current = null;
      setPointerPhase("idle");
    };
    window.addEventListener("pointerup", cancel);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("pointerup", cancel);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
    };
  }, [pointerPhase]);

  useEffect(() => {
    if (!selectorPointerActive) return;
    const clear = () => setSelectorPointerActive(false);
    window.addEventListener("pointerup", clear);
    window.addEventListener("pointercancel", clear);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("pointerup", clear);
      window.removeEventListener("pointercancel", clear);
      window.removeEventListener("blur", clear);
    };
  }, [selectorPointerActive]);

  const releasePointer = (currentTarget: HTMLElement, pointerId: number) => {
    dragRef.current = null;
    setPointerPhase("idle");
    if (typeof currentTarget.hasPointerCapture === "function" && typeof currentTarget.releasePointerCapture === "function") {
      try {
        if (currentTarget.hasPointerCapture(pointerId)) currentTarget.releasePointerCapture(pointerId);
      } catch {
        // Pointer capture may already have been released by the browser.
      }
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.isPrimary === false) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("[data-hero-selector]")) {
      setSelectorPointerActive(true);
      return;
    }
    if (!showSelector) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (dragRef.current) return;
    if (target?.closest(DRAG_IGNORE_SELECTOR)) return;

    dragRef.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType || "mouse",
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
    setPointerPhase("pressed");
    if (typeof event.currentTarget.setPointerCapture === "function") {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture is an enhancement; bubbling pointer events still work.
      }
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.active) {
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      if (absY > 12 && absY > absX) {
        releasePointer(event.currentTarget, event.pointerId);
        return;
      }
      if (absX < DRAG_START_THRESHOLD_PX || absX <= absY) return;
      drag.active = true;
      setPointerPhase("dragging");
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
        // Selection API may be unavailable.
      }
    }
    if (event.cancelable) event.preventDefault();
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    setSelectorPointerActive(false);
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const threshold = drag.pointerType === "mouse" ? MOUSE_DRAG_THRESHOLD_PX : TOUCH_SWIPE_THRESHOLD_PX;
    const shouldNavigate = showSelector && absX >= threshold && absX > absY;
    releasePointer(event.currentTarget, event.pointerId);
    if (shouldNavigate) {
      selectFilm(safeIndex + (dx < 0 ? 1 : -1));
    }
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLElement>) => {
    setSelectorPointerActive(false);
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    releasePointer(event.currentTarget, event.pointerId);
  };

  const handleLostPointerCapture = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      dragRef.current = null;
      setPointerPhase("idle");
    }
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (!showSelector) return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectFilm(safeIndex + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectFilm(safeIndex - 1);
    }
  };

  const handleFocus = (event: ReactFocusEvent<HTMLElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    let focusVisible = true;
    try {
      focusVisible = target.matches(":focus-visible");
    } catch {
      focusVisible = true;
    }
    setKeyboardFocusWithin(focusVisible);
  };

  const handleBlur = (event: ReactFocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
      setKeyboardFocusWithin(false);
    }
  };

  const handleMouseEnter = () => setHoverHero(true);
  const handleMouseLeave = () => {
    setHoverHero(false);
    setSelectorPointerActive(false);
  };

  const isDragging = pointerPhase === "dragging";
  const isInitialRender = carousel.timerKey === 0;

  const outgoingIndex =
    !reducedMotion &&
    carousel.outgoing !== null &&
    carousel.outgoing !== safeIndex &&
    carousel.outgoing >= 0 &&
    carousel.outgoing < slideCount
      ? carousel.outgoing
      : null;
  const nextIndex = (safeIndex + 1) % slideCount;
  const preloadIndex =
    preloadReady && showSelector && nextIndex !== safeIndex && nextIndex !== outgoingIndex ? nextIndex : null;

  const backgroundLayers: Array<{ slide: HeroSlide; index: number; kind: "active" | "outgoing" | "preload" }> = [
    { slide: film, index: safeIndex, kind: "active" },
  ];
  if (outgoingIndex !== null) {
    backgroundLayers.push({ slide: slides[outgoingIndex], index: outgoingIndex, kind: "outgoing" });
  }
  if (preloadIndex !== null) {
    backgroundLayers.push({ slide: slides[preloadIndex], index: preloadIndex, kind: "preload" });
  }

  return (
    <section
      ref={sectionRef}
      aria-roledescription="carousel"
      aria-label="Featured films"
      onKeyDown={handleKeyDown}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handleLostPointerCapture}
      onDragStart={(event) => event.preventDefault()}
      className={cn(
        "relative isolate flex w-full flex-col overflow-hidden bg-card",
        "min-h-[540px] sm:min-h-[580px] lg:h-[min(62vh,600px)] lg:min-h-[540px]",
        isDragging && "select-none",
      )}
    >
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
        {backgroundLayers.map(({ slide, index, kind }) => {
          const layerSrc = slide.backdropUrl ?? slide.posterUrl;
          const active = kind === "active";
          const preload = kind === "preload";
          const initial = active && isInitialRender && index === 0;
          return (
            <div
              key={slide.id}
              className={cn(
                "absolute inset-0",
                active ? "z-20" : preload ? "z-0 opacity-0" : "z-10",
                active && !isInitialRender && !reducedMotion && "hero-slide-enter",
              )}
            >
              {layerSrc ? (
                <ResponsiveImage
                  src={toOptimizedImageSrc(layerSrc) ?? layerSrc}
                  alt=""
                  fill
                  priority={initial}
                  loading="eager"
                  fetchPriority={initial ? "high" : preload ? "low" : undefined}
                  sizes="100vw"
                  draggable={false}
                  onLoad={() => markLoaded(slide.id)}
                  onError={() => markLoaded(slide.id)}
                  className={cn(
                    "object-cover",
                    slide.hasStillBackdrop ? "object-center" : "scale-110 object-center opacity-60 blur-sm",
                  )}
                />
              ) : (
                <>
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_20%,rgba(212,175,55,0.14),transparent_55%)]" />
                  <div className="absolute inset-0 bg-gradient-to-br from-elevated via-background to-background" />
                </>
              )}
            </div>
          );
        })}
        {/* Left-to-right readability gradient keeps the artwork visible on the right. */}
        <div className="absolute inset-0 z-30 bg-gradient-to-r from-background via-background/75 to-background/5 sm:via-background/55" />
        <div className="absolute inset-0 z-30 bg-gradient-to-t from-background via-background/30 to-background/25" />
        <div className="absolute inset-x-0 bottom-0 z-30 h-24 bg-gradient-to-t from-background to-transparent" />
      </div>

      {/* Full-hero drag surface. touch-action pan-y keeps vertical page scrolling
          native while horizontal gestures reach the carousel. */}
      <div aria-hidden="true" className="absolute inset-0 z-0 touch-pan-y" />

      <div className="pointer-events-none relative z-10 mx-auto flex w-full max-w-[1800px] flex-1 flex-col justify-end px-4 pb-7 pt-20 sm:px-6 sm:pb-9 sm:pt-28 lg:px-10 lg:pb-11 lg:pt-16">
        <div className="flex w-full flex-col gap-4 sm:gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
          <div
            key={film.id}
            data-hero-info
            className={cn(
              "pointer-events-auto min-w-0 w-full max-w-[660px] touch-pan-y",
              !isInitialRender && !reducedMotion && "hero-info-enter",
            )}
          >
            <p className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.2em] text-foreground/70">
              <span className="accent-dot" aria-hidden="true" />
              Independent cinema, considered
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {film.isFeatured ? <OfficialSelectionBadge /> : null}
              {film.isCurated ? <CuratedFilmBadge /> : null}
              <HumanCreatedFilmBadge />
            </div>

            <h1
              id="hero-title"
              className="display-title mt-3 text-[clamp(2.3rem,4.9vw,4.7rem)] leading-[0.98] text-foreground text-shadow-cinema"
            >
              {film.title}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-foreground/85">
              {film.releaseYear ? <span>{film.releaseYear}</span> : null}
              {film.releaseYear && film.runtimeMinutes ? (
                <span className="text-foreground/40" aria-hidden="true">
                  ·
                </span>
              ) : null}
              {film.runtimeMinutes ? <span>{formatRuntime(film.runtimeMinutes)}</span> : null}
              {film.genreName ? (
                <>
                  <span className="text-foreground/40" aria-hidden="true">
                    ·
                  </span>
                  <span>{film.genreName}</span>
                </>
              ) : null}
              <span className="text-foreground/40" aria-hidden="true">
                ·
              </span>
              <span>
                {film.isCurated || !film.filmmakerUsername ? (
                  <>
                    {film.filmmakerName}
                    {film.studioName ? ` · ${film.studioName}` : ""}
                  </>
                ) : (
                  <Link
                    href={`/filmmakers/${film.filmmakerUsername}`}
                    className="underline-offset-4 transition-colors hover:text-accent-hover hover:underline"
                  >
                    {film.filmmakerName}
                  </Link>
                )}
              </span>
            </div>

            <p className="mt-3 max-w-[560px] whitespace-pre-line text-sm leading-relaxed text-foreground/80 sm:text-[15px]">
              <span className="line-clamp-2 sm:line-clamp-3">{film.synopsis}</span>
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              {film.watchHref && film.watchKind === "internal" ? (
                <Button asChild size="md" className="h-10 px-5">
                  <Link href={film.watchHref}>
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    Watch film
                  </Link>
                </Button>
              ) : film.watchHref && film.watchKind === "external" ? (
                <Button asChild size="md" className="h-10 px-5">
                  <a href={film.watchHref} target="_blank" rel="noopener noreferrer nofollow">
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    Watch film
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </Button>
              ) : null}
              <Button
                asChild
                size="md"
                variant={film.watchHref ? "outline" : "primary"}
                className="h-10 border-foreground/20 bg-background/45 px-5 text-foreground backdrop-blur-sm hover:border-accent/60 hover:bg-elevated/80"
              >
                <Link href={`/films/${film.slug}`}>
                  More info
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <FavoriteButton
                key={film.id}
                filmId={film.id}
                slug={film.slug}
                initialSaved={savedSet.has(film.id)}
                isAuthenticated={isAuthenticated}
                loginHref={`/login?next=${encodeURIComponent(`/films/${film.slug}`)}`}
                className="[&>a]:h-10 [&>a]:border-foreground/20 [&>a]:bg-background/45 [&>a]:px-4 [&>a]:text-foreground [&>a]:backdrop-blur-sm [&>a]:hover:border-accent/60 [&>a]:hover:bg-elevated/80 [&>button]:h-10 [&>button]:border-foreground/20 [&>button]:bg-background/45 [&>button]:px-4 [&>button]:text-foreground [&>button]:backdrop-blur-sm [&>button]:hover:border-accent/60 [&>button]:hover:bg-elevated/80"
              />
            </div>

            {showSelector ? (
              <div className="mt-5 flex items-center gap-1" role="group" aria-label="Choose featured film">
                {slides.map((slide, index) => {
                  const selected = index === safeIndex;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => selectFilm(index)}
                      aria-label={`Show featured film ${slide.title}`}
                      aria-pressed={selected}
                      className="flex h-7 w-7 items-center justify-center rounded-full focus-visible:outline-offset-1"
                    >
                      <span
                        className={cn(
                          "relative block h-1.5 overflow-hidden rounded-full transition-all duration-200",
                          selected
                            ? "w-8 bg-accent/35"
                            : "w-1.5 bg-muted/45 hover:bg-muted/75",
                        )}
                        aria-hidden="true"
                      >
                        {selected ? (
                          <span
                            key={carousel.timerKey}
                            data-hero-progress
                            className="hero-progress-fill absolute inset-0 rounded-full bg-accent"
                            style={{
                              animationDuration: `${AUTOPLAY_INTERVAL_MS}ms`,
                              animationPlayState: autoplayPaused ? "paused" : "running",
                            }}
                          />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {showSelector ? (
            <div
              data-hero-selector
              className="pointer-events-auto no-scrollbar flex w-full snap-x gap-2 overflow-x-auto overscroll-x-contain p-1 lg:w-[148px] lg:shrink-0 lg:snap-none lg:flex-col lg:gap-2 lg:overflow-visible lg:p-0 xl:w-[166px]"
              role="group"
              aria-label="Featured film thumbnails"
              onMouseEnter={() => setHoverSelector(true)}
              onMouseLeave={() => setHoverSelector(false)}
            >
              {slides.map((slide, index) => {
                const thumbSrc = slide.backdropUrl ?? slide.posterUrl;
                const selected = index === safeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => selectFilm(index)}
                    aria-label={`Show featured film thumbnail ${slide.title}`}
                    aria-pressed={selected}
                    className={cn(
                      "group relative aspect-[16/9] w-[136px] shrink-0 snap-start overflow-hidden rounded-sm border text-left transition-all duration-200 focus-visible:outline-offset-1 sm:w-[156px] lg:w-full lg:focus-visible:outline-offset-2",
                      selected
                        ? "border-accent opacity-100 shadow-[0_0_0_1px_rgba(212,175,55,0.28)]"
                        : "border-border/70 opacity-70 hover:border-accent/60 hover:opacity-100",
                    )}
                  >
                    {thumbSrc ? (
                      <ResponsiveImage
                        src={toOptimizedImageSrc(thumbSrc) ?? thumbSrc}
                        alt=""
                        fill
                        sizes="(min-width: 1024px) 170px, 156px"
                        loading="eager"
                        draggable={false}
                        className="object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center bg-elevated font-display text-sm text-secondary">
                        {getInitials(slide.title)}
                      </span>
                    )}
                    <span className="absolute inset-0 bg-gradient-to-t from-background/95 via-background/25 to-transparent" />
                    <span className="absolute inset-x-2 bottom-1.5 line-clamp-1 text-[10.5px] font-medium leading-tight text-foreground">
                      {slide.title}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </section>
  );
}

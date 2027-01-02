"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { FilmCard } from "./film-card";
import { cn } from "@/lib/utils/cn";
import type { PublishedFilm } from "@/types/domain";

/**
 * Dense horizontal, scroll-snapped poster row of real published films with
 * accessible previous/next controls. Native horizontal scrolling keeps touch,
 * trackpad, keyboard focus and screen readers working without a carousel library.
 */
export function FilmRow({
  id,
  title,
  eyebrow,
  films,
  viewAllHref,
  viewAllLabel = "See all",
  priorityCount = 0,
  className,
  progressByFilmId,
}: {
  id: string;
  title: string;
  eyebrow?: string;
  description?: string;
  films: PublishedFilm[];
  viewAllHref?: string;
  viewAllLabel?: string;
  priorityCount?: number;
  className?: string;
  progressByFilmId?: Record<string, number>;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateControls = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = track.scrollWidth - track.clientWidth;
    setCanScrollLeft(track.scrollLeft > 4);
    setCanScrollRight(maxScroll > 4 && track.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    updateControls();
    const track = trackRef.current;
    if (!track) return;
    const observer = new ResizeObserver(updateControls);
    observer.observe(track);
    return () => observer.disconnect();
  }, [updateControls, films.length]);

  const scrollByCards = (direction: 1 | -1) => {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>("[data-row-card]");
    const distance = card ? (card.offsetWidth + (Number.parseFloat(getComputedStyle(track).columnGap) || 12)) * 2 : Math.max(280, track.clientWidth * 0.8);
    track.scrollBy({ left: direction * distance, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <section aria-labelledby={`${id}-heading`} className={cn("group/row relative", className)}>
      <div className="mb-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          {eyebrow ? (
            <p className="mb-0.5 flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.18em] text-secondary">
              <span className="accent-dot" aria-hidden="true" />
              {eyebrow}
            </p>
          ) : null}
          <h2
            id={`${id}-heading`}
            className="cinema-row-heading font-display text-xl leading-tight text-foreground sm:text-2xl"
          >
            {title}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {viewAllHref ? (
            <Link
              href={viewAllHref}
              aria-label={`${viewAllLabel}: ${title}`}
              className="mr-1 inline-flex items-center gap-1 rounded-sm px-2 py-1.5 text-[11px] font-medium text-secondary transition-colors hover:text-accent-hover focus-visible:outline-offset-2"
            >
              {viewAllLabel}
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => scrollByCards(-1)}
            disabled={!canScrollLeft}
            aria-label={`Scroll ${title} backward`}
            className="row-arrow inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/80 bg-surface/80 text-foreground transition-colors hover:border-accent/60 hover:text-accent-hover disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border/80 disabled:hover:text-foreground focus-visible:outline-offset-2"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollByCards(1)}
            disabled={!canScrollRight}
            aria-label={`Scroll ${title} forward`}
            className="row-arrow inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/80 bg-surface/80 text-foreground transition-colors hover:border-accent/60 hover:text-accent-hover disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border/80 disabled:hover:text-foreground focus-visible:outline-offset-2"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        onScroll={updateControls}
        role="region"
        aria-roledescription="carousel"
        aria-label={`${title} films`}
        tabIndex={0}
        className="cinema-stagger scroll-row -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 focus-visible:outline-offset-4 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0"
      >
        {films.map((film, index) => (
          <div
            key={film.id}
            data-row-card
            className="w-[136px] shrink-0 snap-start sm:w-[148px] lg:w-[160px] xl:w-[172px]"
          >
            <FilmCard
              film={film}
              priority={index < priorityCount}
              className="h-full"
              progressPercent={progressByFilmId?.[film.id]}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

export function FilmRowSkeleton({ cards = 7 }: { cards?: number }) {
  return (
    <div aria-hidden="true" className="space-y-3">
      <div className="h-5 w-36 animate-shimmer rounded-xs" />
      <div className="flex gap-3 overflow-hidden">
        {Array.from({ length: cards }).map((_, index) => (
          <div
            key={index}
            className="w-[136px] shrink-0 space-y-2 sm:w-[148px] lg:w-[160px] xl:w-[172px]"
          >
            <div className="aspect-[2/3] w-full animate-shimmer rounded-xs" />
            <div className="h-4 w-4/5 animate-shimmer rounded-xs" />
            <div className="h-3 w-3/5 animate-shimmer rounded-xs" />
          </div>
        ))}
      </div>
    </div>
  );
}

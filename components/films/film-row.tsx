"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { FilmCard } from "./film-card";
import { cn } from "@/lib/utils/cn";
import type { PublishedFilm } from "@/types/domain";

/**
 * Compact horizontal, scroll-snapped poster row of real published films with
 * accessible previous/next controls. Native horizontal scrolling keeps touch,
 * trackpad, keyboard focus and screen readers working without a carousel library.
 */
export function FilmRow({
  id,
  title,
  eyebrow,
  description,
  films,
  viewAllHref,
  viewAllLabel = "See all",
  priorityCount = 0,
  className,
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
    const distance = card ? (card.offsetWidth + 14) * 2 : Math.max(280, track.clientWidth * 0.8);
    track.scrollBy({ left: direction * distance, behavior: "smooth" });
  };

  return (
    <section aria-labelledby={`${id}-heading`} className={cn("group/row relative", className)}>
      <div className="mb-3 flex items-end justify-between gap-3 sm:mb-3.5">
        <div className="min-w-0">
          {eyebrow ? (
            <p className="mb-1 flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.18em] text-secondary">
              <span className="accent-dot" aria-hidden="true" />
              {eyebrow}
            </p>
          ) : null}
          <h2
            id={`${id}-heading`}
            className="font-display text-[21px] leading-tight text-foreground sm:text-[23px]"
          >
            {title}
          </h2>
          {description ? (
            <p className="mt-1 hidden max-w-2xl text-xs leading-relaxed text-secondary sm:block">
              {description}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {viewAllHref ? (
            <Link
              href={viewAllHref}
              aria-label={`${viewAllLabel}: ${title}`}
              className="mr-1.5 inline-flex items-center gap-1 rounded-sm px-2 py-1.5 text-[11px] font-medium text-secondary transition-colors hover:text-accent-hover focus-visible:outline-offset-2"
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
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/80 bg-surface/80 text-foreground transition-colors hover:border-accent/60 hover:text-accent-hover disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border/80 disabled:hover:text-foreground focus-visible:outline-offset-2"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollByCards(1)}
            disabled={!canScrollRight}
            aria-label={`Scroll ${title} forward`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/80 bg-surface/80 text-foreground transition-colors hover:border-accent/60 hover:text-accent-hover disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border/80 disabled:hover:text-foreground focus-visible:outline-offset-2"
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
        className="scroll-row -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 focus-visible:outline-offset-4 sm:-mx-6 sm:gap-4 sm:px-6 lg:mx-0 lg:px-0"
      >
        {films.map((film, index) => (
          <div
            key={film.id}
            data-row-card
            className="w-[138px] shrink-0 snap-start sm:w-[152px] lg:w-[162px] xl:w-[172px]"
          >
            <FilmCard film={film} priority={index < priorityCount} className="h-full" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function FilmRowSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div aria-hidden="true" className="space-y-3.5">
      <div className="space-y-2">
        <div className="h-2.5 w-24 animate-shimmer rounded-xs" />
        <div className="h-6 w-44 animate-shimmer rounded-xs" />
      </div>
      <div className="flex gap-3 overflow-hidden sm:gap-4">
        {Array.from({ length: cards }).map((_, index) => (
          <div
            key={index}
            className="w-[138px] shrink-0 space-y-2.5 sm:w-[152px] lg:w-[162px] xl:w-[172px]"
          >
            <div className="aspect-[2/3] w-full animate-shimmer rounded-xs" />
            <div className="h-4 w-4/5 animate-shimmer rounded-xs" />
            <div className="h-3 w-3/5 animate-shimmer rounded-xs" />
            <div className="h-3 w-2/5 animate-shimmer rounded-xs" />
          </div>
        ))}
      </div>
    </div>
  );
}

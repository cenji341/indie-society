"use client";

import { useState } from "react";
import Image from "next/image";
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

/**
 * Full-bleed cinematic hero built from a real published film backdrop (or its
 * poster as a fallback). Artwork fills most of the frame with dark gradients
 * for readable metadata at the lower left, plus a selectable thumbnail stack
 * on the right when more than one featured film exists. No autoplay or audio.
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
  const [active, setActive] = useState(0);
  if (slides.length === 0) return null;

  const safeIndex = Math.min(active, slides.length - 1);
  const film = slides[safeIndex];
  const savedSet = new Set(favoriteIds);
  const backdropSrc = film.backdropUrl ?? film.posterUrl;
  const showSelector = slides.length > 1;

  const select = (index: number) => {
    const next = ((index % slides.length) + slides.length) % slides.length;
    setActive(next);
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured films"
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") {
          event.preventDefault();
          select(safeIndex + 1);
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          select(safeIndex - 1);
        }
      }}
      className="relative isolate h-[470px] w-full overflow-hidden bg-card sm:h-[520px] lg:h-[min(62vh,600px)] lg:min-h-[540px]"
    >
      <div className="absolute inset-0 -z-10" aria-hidden="true">
        {backdropSrc ? (
          <Image
            key={`${film.id}-backdrop`}
            src={backdropSrc}
            alt=""
            fill
            priority={safeIndex === 0}
            sizes="100vw"
            className={cn(
              "object-cover transition-opacity duration-500",
              film.hasStillBackdrop
                ? "object-center opacity-100"
                : "scale-110 object-center opacity-60 blur-sm",
            )}
          />
        ) : (
          <>
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_20%,rgba(212,175,55,0.14),transparent_55%)]" />
            <div className="absolute inset-0 bg-gradient-to-br from-elevated via-background to-background" />
          </>
        )}
        {/* Left-to-right readability gradient keeps the artwork visible on the right. */}
        <div className="absolute inset-0 bg-gradient-to-r from-background via-background/75 to-background/5 sm:via-background/55" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-background/25" />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="relative z-10 mx-auto flex h-full w-full max-w-[1800px] items-end px-4 pb-7 sm:px-6 sm:pb-9 lg:px-10 lg:pb-11">
        <div className="flex w-full items-end justify-between gap-8">
          <div key={film.id} className="min-w-0 max-w-[660px] animate-fade-up">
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
              <div
                className="mt-5 flex items-center gap-1"
                role="group"
                aria-label="Choose featured film"
              >
                {slides.map((slide, index) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => select(index)}
                    aria-label={`Show featured film ${slide.title}`}
                    aria-pressed={index === safeIndex}
                    className="flex h-7 w-7 items-center justify-center rounded-full focus-visible:outline-offset-1"
                  >
                    <span
                      className={cn(
                        "block h-1.5 rounded-full transition-all duration-200",
                        index === safeIndex
                          ? "w-5 bg-accent"
                          : "w-1.5 bg-foreground/35 hover:bg-foreground/65",
                      )}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            ) : null}

            <p className="sr-only" aria-live="polite">
              Featured film {safeIndex + 1} of {slides.length}: {film.title}
            </p>
          </div>

          {showSelector ? (
            <div
              className="hidden w-[148px] shrink-0 flex-col gap-2 xl:w-[166px] lg:flex"
              role="group"
              aria-label="Featured film thumbnails"
            >
              {slides.slice(0, 4).map((slide, index) => {
                const thumbSrc = slide.backdropUrl ?? slide.posterUrl;
                const selected = index === safeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => select(index)}
                    aria-label={`Show featured film thumbnail ${slide.title}`}
                    aria-pressed={selected}
                    className={cn(
                      "group relative aspect-[16/9] w-full overflow-hidden rounded-sm border text-left transition-all duration-200 focus-visible:outline-offset-2",
                      selected
                        ? "border-accent opacity-100 shadow-[0_0_0_1px_rgba(212,175,55,0.28)]"
                        : "border-border/70 opacity-70 hover:border-accent/60 hover:opacity-100",
                    )}
                  >
                    {thumbSrc ? (
                      <Image
                        src={thumbSrc}
                        alt=""
                        fill
                        sizes="170px"
                        loading="eager"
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
    </section>
  );
}

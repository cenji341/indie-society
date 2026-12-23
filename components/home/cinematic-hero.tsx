"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ExternalLink, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FavoriteButton } from "@/components/films/favorite-button";
import { CuratedFilmBadge, NoAiVisualsBadge, OfficialSelectionBadge } from "@/components/films/trust-badges";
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
 * Near-full-width cinematic hero with a real published film backdrop/still or
 * poster fallback. No autoplay or video/audio: switching slides is an explicit
 * user action through the accessible thumbnail/dot buttons.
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
      className="relative isolate min-h-[510px] overflow-hidden rounded-md border border-border-subtle bg-card sm:min-h-[540px] lg:min-h-[580px]"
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
              film.hasStillBackdrop ? "opacity-60" : "scale-105 object-center opacity-45 blur-[1px]",
            )}
          />
        ) : (
          <>
            <div className="darkroom-grid absolute inset-0 opacity-35" />
            <div className="absolute -right-24 top-[-160px] h-[520px] w-[520px] rounded-full bg-accent/[0.09] blur-3xl" />
          </>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/72 to-background/30" />
        <div className="absolute inset-0 bg-gradient-to-r from-background/80 via-background/15 to-background/65" />
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="relative z-10 flex min-h-[510px] flex-col justify-end p-5 sm:min-h-[540px] sm:p-8 lg:min-h-[580px] lg:p-10">
        <div className="grid w-full items-end gap-6 lg:grid-cols-[minmax(0,1fr)_140px] xl:grid-cols-[minmax(0,1fr)_156px]">
          <div key={film.id} className="mx-auto w-full max-w-3xl text-center">
            <p className="mb-3 flex items-center justify-center gap-2.5 text-[10px] font-medium uppercase tracking-[0.22em] text-foreground/75">
              <span className="accent-dot" aria-hidden="true" />
              Independent cinema, considered
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2">
              {film.isFeatured ? (
                <OfficialSelectionBadge />
              ) : film.isCurated ? null : (
                <span className="inline-flex items-center gap-2 rounded-xs border border-accent/45 bg-background/75 px-2.5 py-1 text-[10px] font-medium uppercase leading-4 tracking-[0.18em] text-accent-hover backdrop-blur-sm">
                  <span className="accent-dot" aria-hidden="true" />
                  Now screening
                </span>
              )}
              {film.isCurated ? <CuratedFilmBadge /> : null}
              <NoAiVisualsBadge />
            </div>

            <h1
              id="hero-title"
              className="display-title mt-4 text-[clamp(2.3rem,6.2vw,5rem)] text-foreground text-shadow-cinema"
            >
              {film.title}
            </h1>

            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-sm text-foreground/80">
              {film.releaseYear ? <span>{film.releaseYear}</span> : null}
              {film.releaseYear && film.runtimeMinutes ? (
                <span className="text-foreground/45" aria-hidden="true">
                  ·
                </span>
              ) : null}
              {film.runtimeMinutes ? <span>{formatRuntime(film.runtimeMinutes)}</span> : null}
              {film.genreName ? (
                <>
                  <span className="text-foreground/45" aria-hidden="true">
                    ·
                  </span>
                  <span>{film.genreName}</span>
                </>
              ) : null}
              <span className="text-foreground/45" aria-hidden="true">
                ·
              </span>
              <span>
                Directed by{" "}
                {film.isCurated || !film.filmmakerUsername ? (
                  <span className="text-foreground">
                    {film.filmmakerName}
                    {film.studioName ? ` · ${film.studioName}` : ""}
                  </span>
                ) : (
                  <Link
                    href={`/filmmakers/${film.filmmakerUsername}`}
                    className="text-foreground underline-offset-4 transition-colors hover:text-accent-hover hover:underline"
                  >
                    {film.filmmakerName}
                  </Link>
                )}
              </span>
            </div>

            <p className="mx-auto mt-4 max-w-2xl whitespace-pre-line text-[14px] leading-relaxed text-foreground/85 sm:text-[15px]">
              <span className="line-clamp-3">{film.synopsis}</span>
            </p>

            <div className="mt-6 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
              {film.watchHref && film.watchKind === "internal" ? (
                <Button asChild size="md" className="h-11 w-full px-5 sm:w-auto">
                  <Link href={film.watchHref}>
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    Watch film
                  </Link>
                </Button>
              ) : film.watchHref && film.watchKind === "external" ? (
                <Button asChild size="md" className="h-11 w-full px-5 sm:w-auto">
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
                className="h-11 w-full border-border bg-background/45 px-5 backdrop-blur-sm hover:border-accent/60 hover:bg-elevated/80 sm:w-auto"
              >
                <Link href={`/films/${film.slug}`}>
                  Details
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
                className="w-full sm:w-auto [&>a]:h-11 [&>a]:w-full [&>a]:border-border [&>a]:bg-background/45 [&>a]:px-5 [&>a]:backdrop-blur-sm [&>a]:hover:border-accent/60 [&>a]:hover:bg-elevated/80 [&>a]:sm:w-auto [&>button]:h-11 [&>button]:w-full [&>button]:border-border [&>button]:bg-background/45 [&>button]:px-5 [&>button]:backdrop-blur-sm [&>button]:hover:border-accent/60 [&>button]:hover:bg-elevated/80 [&>button]:sm:w-auto"
              />
            </div>

            {showSelector ? (
              <div
                className="mt-5 flex items-center justify-center gap-1"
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
                    className="flex h-6 w-6 items-center justify-center rounded-full focus-visible:outline-offset-1"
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
              className="hidden flex-col gap-2 lg:flex"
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
                        ? "border-accent opacity-100 shadow-[0_0_0_1px_rgba(212,175,55,0.25)]"
                        : "border-border/70 opacity-65 hover:border-accent/50 hover:opacity-100",
                    )}
                  >
                    {thumbSrc ? (
                      <Image
                        src={thumbSrc}
                        alt=""
                        fill
                        sizes="156px"
                        className="object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center bg-elevated font-display text-sm text-secondary">
                        {getInitials(slide.title)}
                      </span>
                    )}
                    <span className="absolute inset-0 bg-gradient-to-t from-background via-background/20 to-transparent" />
                    <span className="absolute inset-x-2 bottom-1.5 line-clamp-2 text-[10px] font-medium leading-tight text-foreground">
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

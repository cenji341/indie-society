import Link from "next/link";
import { Play, Star } from "lucide-react";
import { FilmPoster } from "./film-poster";
import { RatingDisplay } from "@/components/ratings/rating-display";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatRuntime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import type { PublishedFilm } from "@/types/domain";

export function FilmCard({
  film,
  priority = false,
  className,
  progressPercent,
}: {
  film: PublishedFilm;
  priority?: boolean;
  className?: string;
  /** 0-100 watched percentage for continue-watching rows. */
  progressPercent?: number;
}) {
  const poster = publicStorageUrl("film-posters", film.poster_public_path);

  return (
    <article className={cn("cinema-card group min-w-0", className)}>
      <Link href={`/films/${film.slug}`} className="block rounded-sm focus-visible:outline-offset-4">
        <div className="relative rounded-xs transition-shadow duration-200 group-hover:shadow-[0_0_0_1px_rgba(212,175,55,0.38)] group-focus-within:shadow-[0_0_0_1px_rgba(212,175,55,0.55)]">
          <FilmPoster
            src={poster}
            alt={poster ? `${film.title} poster` : ""}
            title={film.title}
            priority={priority}
            sizes="(min-width: 1280px) 190px, (min-width: 1024px) 170px, (min-width: 640px) 150px, 42vw"
          />
          {typeof progressPercent === "number" && progressPercent > 0 ? (
            <span
              className="absolute inset-x-0 bottom-0 h-1.5 overflow-hidden bg-black/70"
              role="progressbar"
              aria-label={`${film.title} watched progress`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, Math.max(0, Math.round(progressPercent)))}
            >
              <span
                className="block h-full bg-accent"
                style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
              />
            </span>
          ) : null}
          {film.is_featured ? (
            <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-xs border border-accent/40 bg-background/90 px-1.5 py-0.5 text-[8.5px] font-medium uppercase leading-3 tracking-[0.1em] text-accent-hover backdrop-blur-sm">
              <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              Official Selection
            </span>
          ) : null}
          <span
            className="pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-end bg-gradient-to-t from-black/70 to-transparent p-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100"
            aria-hidden="true"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-strong text-accent-ink shadow-lg">
              <Play className="ml-0.5 h-3 w-3 fill-current" />
            </span>
          </span>
        </div>
        <div className="mt-2.5 space-y-1">
          <h3 className="line-clamp-2 break-words font-display text-[15px] sm:text-base leading-[1.2] text-foreground transition-colors group-hover:text-accent-hover">
            {film.title}
          </h3>
          <RatingDisplay
            average={film.rating_average}
            count={film.rating_count}
            variant="compact"
            className="pt-0.5"
          />
          <p className="truncate text-xs leading-4 text-secondary">
            {film.release_year ?? "Year TBA"}
            {film.primary_genre_name ? ` · ${film.primary_genre_name}` : ""} ·{" "}
            {formatRuntime(film.runtime_minutes)}
          </p>
        </div>
      </Link>
      <p className="truncate pt-0.5 text-xs leading-4 text-muted">
        {film.filmmaker_username ? (
          <Link
            href={`/filmmakers/${encodeURIComponent(film.filmmaker_username)}`}
            className="rounded-sm transition-colors hover:text-accent-hover hover:underline focus-visible:outline-offset-2"
          >
            {film.filmmaker_name}
          </Link>
        ) : (
          <Link href={`/films/${film.slug}`} className="rounded-sm focus-visible:outline-offset-2">
            {film.filmmaker_name}
          </Link>
        )}
      </p>
    </article>
  );
}

export function FilmGrid({
  films,
  priorityCount = 0,
  className,
}: {
  films: PublishedFilm[];
  priorityCount?: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "cinema-stagger grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
        className,
      )}
    >
      {films.map((film, index) => (
        <FilmCard key={film.id} film={film} priority={index < priorityCount} />
      ))}
    </div>
  );
}

import Link from "next/link";
import { Play, Star, Tv } from "lucide-react";
import { FilmPoster } from "@/components/films/film-poster";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { RatingDisplay } from "@/components/ratings/rating-display";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatRuntime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import type { PublishedEpisode, PublishedSeries } from "@/types/domain";

export function SeriesCard({
  series,
  priority = false,
  className,
}: {
  series: PublishedSeries;
  priority?: boolean;
  className?: string;
}) {
  const poster = publicStorageUrl("series-media", series.poster_public_path);
  return (
    <article className={cn("cinema-card group min-w-0", className)}>
      <Link href={`/series/${series.slug}`} className="block rounded-sm focus-visible:outline-offset-4">
        <div className="relative rounded-xs transition-shadow duration-200 group-hover:shadow-[0_0_0_1px_rgba(212,175,55,0.38)] group-focus-within:shadow-[0_0_0_1px_rgba(212,175,55,0.55)]">
          <FilmPoster
            src={poster}
            alt={poster ? `${series.title} poster` : ""}
            title={series.title}
            priority={priority}
            sizes="(min-width: 1280px) 190px, (min-width: 1024px) 170px, (min-width: 640px) 150px, 42vw"
          />
          {series.is_featured ? (
            <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-xs border border-accent/40 bg-background/90 px-1.5 py-0.5 text-[8.5px] font-medium uppercase leading-3 tracking-[0.1em] text-accent-hover backdrop-blur-sm">
              <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" /> Official Selection
            </span>
          ) : null}
          <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-xs border border-border bg-background/90 px-1.5 py-0.5 text-[8.5px] font-medium uppercase leading-3 tracking-[0.1em] text-secondary backdrop-blur-sm">
            <Tv className="h-2.5 w-2.5" aria-hidden="true" /> Series
          </span>
          <span className="pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-end bg-gradient-to-t from-black/70 to-transparent p-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100" aria-hidden="true">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-strong text-accent-ink shadow-lg">
              <Play className="ml-0.5 h-3 w-3 fill-current" />
            </span>
          </span>
        </div>
        <div className="mt-2.5 space-y-1">
          <h3 className="line-clamp-2 break-words font-display text-[15px] sm:text-base leading-[1.2] text-foreground transition-colors group-hover:text-accent-hover">
            {series.title}
          </h3>
          <RatingDisplay
            average={series.rating_average}
            count={series.rating_count}
            variant="compact"
            className="pt-0.5"
          />
          <p className="truncate text-xs leading-4 text-secondary">
            {series.release_year ?? "Year TBA"}
            {series.primary_genre_name ? ` · ${series.primary_genre_name}` : ""} · {series.season_count} season{series.season_count === 1 ? "" : "s"} · {series.episode_count} episode{series.episode_count === 1 ? "" : "s"}
          </p>
          <p className="truncate pt-0.5 text-xs leading-4 text-muted">{series.filmmaker_name}</p>
        </div>
      </Link>
    </article>
  );
}

export function SeriesGrid({
  series,
  priorityCount = 0,
  className,
}: {
  series: PublishedSeries[];
  priorityCount?: number;
  className?: string;
}) {
  return (
    <div className={cn("cinema-stagger grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6", className)}>
      {series.map((item, index) => (
        <SeriesCard key={item.id} series={item} priority={index < priorityCount} />
      ))}
    </div>
  );
}

export function seriesEpisodeHref(episode: Pick<PublishedEpisode, "series_slug" | "season_number" | "episode_number">): string {
  return `/series/${episode.series_slug}/season/${episode.season_number}/episode/${episode.episode_number}`;
}

export function EpisodeCard({
  episode,
  href,
  progressPercent,
  priority = false,
  className,
}: {
  episode: PublishedEpisode;
  href?: string;
  progressPercent?: number;
  priority?: boolean;
  className?: string;
}) {
  const thumbnail = publicStorageUrl("series-media", episode.thumbnail_public_path);
  const fallbackPoster = publicStorageUrl("series-media", episode.series_poster_public_path);
  return (
    <article className={cn("cinema-card group min-w-0", className)}>
      <Link href={href ?? seriesEpisodeHref(episode)} className="block rounded-sm focus-visible:outline-offset-4">
        <div className="cinema-thumbnail relative aspect-video overflow-hidden rounded-xs border border-border-subtle bg-elevated">
          {thumbnail || fallbackPoster ? (
            <ResponsiveImage
              src={thumbnail ?? fallbackPoster ?? ""}
              alt={thumbnail ? `${episode.title} thumbnail` : ""}
              fill
              sizes="(min-width: 1024px) 320px, (min-width: 640px) 45vw, 100vw"
              priority={priority}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-muted">No thumbnail</div>
          )}
          {typeof progressPercent === "number" && progressPercent > 0 ? (
            <span className="absolute inset-x-0 bottom-0 h-1.5 overflow-hidden bg-black/70" role="progressbar" aria-label={`${episode.title} watched progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(progressPercent))}>
              <span className="block h-full bg-accent" style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }} />
            </span>
          ) : null}
        </div>
        <div className="mt-2.5 space-y-1">
          <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-accent-hover">
            S{episode.season_number} · E{episode.episode_number}
          </p>
          <h3 className="line-clamp-2 font-display text-[14px] leading-tight text-foreground transition-colors group-hover:text-accent-hover">
            {episode.title}
          </h3>
          <p className="truncate text-[11px] text-secondary">
            {episode.series_title} · {formatRuntime(episode.runtime_minutes)}
          </p>
        </div>
      </Link>
    </article>
  );
}

export function EpisodeRow({
  id,
  eyebrow,
  title,
  episodes,
  progressByEpisodeId,
  viewAllHref,
  viewAllLabel = "See all",
  priorityCount = 0,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  episodes: PublishedEpisode[];
  progressByEpisodeId?: Record<string, number>;
  viewAllHref?: string;
  viewAllLabel?: string;
  priorityCount?: number;
}) {
  if (episodes.length === 0) return null;
  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h2 id={`${id}-heading`} className="cinema-row-heading mt-0.5 font-display text-xl text-foreground sm:text-2xl">
            {title}
          </h2>
        </div>
        {viewAllHref ? (
          <Link href={viewAllHref} className="shrink-0 text-xs text-secondary transition-colors hover:text-foreground">
            {viewAllLabel}
          </Link>
        ) : null}
      </div>
      <div role="region" aria-label={title} tabIndex={0} className="cinema-stagger scroll-row no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:scroll-px-0 sm:px-0">
        {episodes.map((episode, index) => (
          <EpisodeCard
            key={episode.id}
            episode={episode}
            progressPercent={progressByEpisodeId?.[episode.id]}
            priority={index < priorityCount}
            className="w-[220px] shrink-0 snap-start sm:w-[240px]"
          />
        ))}
      </div>
    </section>
  );
}

export function SeriesRow({
  id,
  eyebrow,
  title,
  series,
  viewAllHref,
  viewAllLabel = "See all",
  priorityCount = 0,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  series: PublishedSeries[];
  viewAllHref?: string;
  viewAllLabel?: string;
  priorityCount?: number;
}) {
  if (series.length === 0) return null;
  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h2 id={`${id}-heading`} className="cinema-row-heading mt-0.5 font-display text-xl text-foreground sm:text-2xl">
            {title}
          </h2>
        </div>
        {viewAllHref ? (
          <Link href={viewAllHref} className="shrink-0 text-xs text-secondary transition-colors hover:text-foreground">
            {viewAllLabel}
          </Link>
        ) : null}
      </div>
      <div className="cinema-stagger grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
        {series.map((item, index) => (
          <SeriesCard key={item.id} series={item} priority={index < priorityCount} />
        ))}
      </div>
    </section>
  );
}

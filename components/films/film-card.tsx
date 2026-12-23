import Link from "next/link";
import { FilmPoster } from "./film-poster";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatRuntime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import type { PublishedFilm } from "@/types/domain";

export function FilmCard({
  film,
  priority = false,
  className,
}: {
  film: PublishedFilm;
  priority?: boolean;
  className?: string;
}) {
  const poster = publicStorageUrl("film-posters", film.poster_public_path);

  return (
    <article className={cn("group min-w-0", className)}>
      <Link href={`/films/${film.slug}`} className="block rounded-sm focus-visible:outline-offset-4">
        <div className="relative">
          <FilmPoster
            src={poster}
            alt={poster ? `${film.title} poster` : ""}
            title={film.title}
            priority={priority}
          />
          {film.is_featured ? (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1.5 rounded-xs border border-white/10 bg-background/85 px-2 py-1 text-[10px] font-medium uppercase tracking-[0.16em] text-foreground backdrop-blur-sm">
              <span className="red-dot" aria-hidden="true" />
              Featured
            </span>
          ) : null}
        </div>
        <div className="mt-3 space-y-1">
          <h3 className="line-clamp-2 break-words font-display text-[19px] leading-[1.15] text-foreground transition-colors group-hover:text-accent-hover">
            {film.title}
          </h3>
          <p className="truncate text-xs text-secondary">
            {film.release_year ?? "Year TBA"}
            {film.primary_genre_name ? ` · ${film.primary_genre_name}` : ""} · {formatRuntime(film.runtime_minutes)}
          </p>
          <p className="truncate pt-0.5 text-xs text-muted">
            by <span className="text-secondary">{film.filmmaker_name}</span>
          </p>
        </div>
      </Link>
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
    <div className={cn("grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4", className)}>
      {films.map((film, index) => (
        <FilmCard key={film.id} film={film} priority={index < priorityCount} />
      ))}
    </div>
  );
}

import Link from "next/link";
import { Star } from "lucide-react";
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
        <div className="relative rounded-xs transition-shadow duration-200 group-hover:shadow-[0_0_0_1px_rgba(212,175,55,0.32)] group-focus-within:shadow-[0_0_0_1px_rgba(212,175,55,0.5)]">
          <FilmPoster
            src={poster}
            alt={poster ? `${film.title} poster` : ""}
            title={film.title}
            priority={priority}
          />
          {film.is_featured ? (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-xs border border-accent/40 bg-background/90 px-1.5 py-1 text-[9px] font-medium uppercase leading-3 tracking-[0.12em] text-accent-hover backdrop-blur-sm">
              <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              Official Selection
            </span>
          ) : null}
        </div>
        <div className="mt-2.5 space-y-0.5">
          <h3 className="line-clamp-2 break-words font-display text-[16px] leading-[1.18] text-foreground transition-colors group-hover:text-accent-hover">
            {film.title}
          </h3>
          <p className="truncate text-[11px] text-secondary">
            {film.release_year ?? "Year TBA"}
            {film.primary_genre_name ? ` · ${film.primary_genre_name}` : ""} ·{" "}
            {formatRuntime(film.runtime_minutes)}
          </p>
          <p className="truncate pt-0.5 text-[11px] text-muted">
            by <span className="text-secondary">{film.filmmaker_name}</span>
          </p>
          {film.source_type === "curated_open_license" ? (
            <p className="truncate pt-0.5 text-[9px] font-medium uppercase tracking-[0.1em] text-accent-hover">
              Curated Open-Licensed Film
            </p>
          ) : null}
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

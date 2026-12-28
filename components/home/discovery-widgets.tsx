import { ResponsiveImage } from "@/components/ui/responsive-image";
import { toOptimizedImageSrc } from "@/lib/utils/images";
import Link from "next/link";
import { ChevronRight, Star, Users } from "lucide-react";
import { publicStorageUrl } from "@/lib/utils/storage";
import { getInitials } from "@/lib/utils/format";
import { RatingDisplay } from "@/components/ratings/rating-display";
import type { FilmmakerListItem } from "@/lib/queries/filmmakers";
import type { PublishedFilm } from "@/types/domain";

function FilmThumb({ film }: { film: PublishedFilm }) {
  const poster = publicStorageUrl("film-posters", film.poster_public_path);
  return poster ? (
    <ResponsiveImage
      src={toOptimizedImageSrc(poster) ?? poster}
      alt=""
      width={40}
      height={60}
      className="h-[54px] w-9 shrink-0 rounded-xs border border-border-subtle object-cover"
    />
  ) : (
    <span className="flex h-[54px] w-9 shrink-0 items-center justify-center rounded-xs border border-border-subtle bg-elevated font-display text-sm text-secondary">
      {getInitials(film.title)}
    </span>
  );
}

export function StaffPicksWidget({
  films,
  title = "Staff Picks",
}: {
  films: PublishedFilm[];
  title?: string;
}) {
  if (films.length === 0) return null;
  return (
    <section
      aria-labelledby="staff-picks-widget-heading"
      className="rounded-md border border-border-subtle bg-card/70 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="staff-picks-widget-heading"
          className="flex min-w-0 items-center gap-1.5 font-display text-[16px] leading-tight text-foreground"
        >
          <Star className="h-3.5 w-3.5 shrink-0 fill-accent text-accent" aria-hidden="true" />
          {title}
        </h2>
        <Link
          href="/films"
          className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-sm text-[11px] font-medium text-secondary transition-colors hover:text-accent-hover"
        >
          See all <ChevronRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>

      <ul className="mt-2.5 space-y-2">
        {films.slice(0, 4).map((film) => (
          <li key={film.id}>
            <Link
              href={`/films/${film.slug}`}
              className="-m-1 flex items-center gap-2.5 rounded-sm p-1 transition-colors hover:bg-elevated/70 focus-visible:outline-offset-2"
            >
              <FilmThumb film={film} />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-1 block font-display text-[14px] leading-snug text-foreground transition-colors group-hover:text-accent-hover">
                  {film.title}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-muted">
                  {film.release_year ?? "Year TBA"}
                  {film.primary_genre_name ? ` · ${film.primary_genre_name}` : ""}
                  {film.runtime_minutes ? ` · ${film.runtime_minutes}m` : ""}
                </span>
                <RatingDisplay
                  average={film.rating_average}
                  count={film.rating_count}
                  variant="compact"
                  className="mt-0.5"
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FeaturedFilmmakersWidget({ filmmakers }: { filmmakers: FilmmakerListItem[] }) {
  if (filmmakers.length === 0) return null;
  return (
    <section
      aria-labelledby="featured-filmmakers-widget-heading"
      className="rounded-md border border-border-subtle bg-card/70 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="featured-filmmakers-widget-heading"
          className="flex min-w-0 items-center gap-1.5 font-display text-[16px] leading-tight text-foreground"
        >
          <Users className="h-3.5 w-3.5 shrink-0 text-accent-hover" aria-hidden="true" />
          Featured Filmmakers
        </h2>
        <Link
          href="/filmmakers"
          className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-sm text-[11px] font-medium text-secondary transition-colors hover:text-accent-hover"
        >
          See all <ChevronRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>

      <ul className="mt-2.5 space-y-2.5">
        {filmmakers.slice(0, 4).map((filmmaker) => {
          const avatar = publicStorageUrl("avatars", filmmaker.avatar_path);
          return (
            <li key={filmmaker.user_id}>
              <Link
                href={`/filmmakers/${filmmaker.username}`}
                className="-m-1 flex items-center gap-2.5 rounded-sm p-1 transition-colors hover:bg-elevated/70 focus-visible:outline-offset-2"
              >
                {avatar ? (
                  <ResponsiveImage
                    src={toOptimizedImageSrc(avatar) ?? avatar}
                    alt=""
                    width={36}
                    height={36}
                    className="h-8 w-8 shrink-0 rounded-full border border-border object-cover"
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-elevated font-display text-xs text-secondary">
                    {getInitials(filmmaker.professional_name)}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-foreground">
                    {filmmaker.professional_name}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-muted">
                    @{filmmaker.username} ·{" "}
                    {filmmaker.publishedCount > 0 ? `${filmmaker.publishedCount} ${filmmaker.publishedCount === 1 ? "film" : "films"}` : null}
                    {filmmaker.publishedCount > 0 && filmmaker.publishedSeriesCount > 0 ? " · " : null}
                    {filmmaker.publishedSeriesCount > 0 ? `${filmmaker.publishedSeriesCount} series` : null}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

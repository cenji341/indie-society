import type { Metadata } from "next";
import Link from "next/link";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { FilmPoster } from "@/components/films/film-poster";
import { FavoriteButton } from "@/components/films/favorite-button";
import { requireUser } from "@/lib/auth/session";
import { listWatchlist, listWatchlistSeries } from "@/lib/queries/dashboard";
import { SeriesFavoriteButton } from "@/components/series/series-favorite-button";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatRuntime, pluralize } from "@/lib/utils/format";
import { RatingDisplay } from "@/components/ratings/rating-display";

export const metadata: Metadata = { title: "Watchlist" };

export default async function WatchlistPage() {
  await requireUser("/dashboard/watchlist");
  const [films, series] = await Promise.all([listWatchlist(), listWatchlistSeries()]);

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <span className="accent-dot" aria-hidden="true" /> Saved films
          </p>
          <h1 className="mt-3 font-display text-3xl leading-tight text-foreground sm:text-4xl">Watchlist</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-secondary">
            {films.length + series.length > 0
              ? `${pluralize(films.length + series.length, "title")} saved across films and series. Titles stay here unless they are unpublished or you remove them.`
              : "Save films and series while you browse and they will wait for you here."}
          </p>
        </div>
        <Button asChild variant="secondary">
          <Link href="/films">Discover films</Link>
        </Button>
      </header>

      {series.length > 0 ? (
        <section aria-labelledby="watchlist-series-heading" className="space-y-4">
          <h2 id="watchlist-series-heading" className="font-display text-2xl text-foreground">Saved series</h2>
          <ul className="space-y-4">
            {series.map((item) => {
              const poster = publicStorageUrl("series-media", item.poster_public_path);
              return (
                <li key={item.id} className="flex gap-4 rounded-md border border-border-subtle bg-card p-4 sm:gap-5 sm:p-5">
                  <Link href={`/series/${item.slug}`} className="block w-[76px] shrink-0 sm:w-[96px]" aria-label={`Open ${item.title}`}>
                    <FilmPoster src={poster} alt={poster ? `${item.title} poster` : ""} title={item.title} sizes="96px" />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-xl leading-tight text-foreground">
                        <Link href={`/series/${item.slug}`} className="underline-offset-4 hover:text-accent-hover hover:underline">{item.title}</Link>
                      </h3>
                      <p className="mt-1 text-xs text-secondary">
                        Series · {item.release_year ?? "Year TBA"} · {item.season_count} season{item.season_count === 1 ? "" : "s"} · {item.episode_count} episode{item.episode_count === 1 ? "" : "s"} · {item.filmmaker_name}
                      </p>
                      <RatingDisplay
                        average={item.rating_average}
                        count={item.rating_count}
                        variant="compact"
                        className="mt-1.5"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button asChild size="sm" variant="secondary">
                        <Link href={`/series/${item.slug}`}><Star className="h-3.5 w-3.5" aria-hidden="true" /> Open series page</Link>
                      </Button>
                      <SeriesFavoriteButton seriesId={item.id} slug={item.slug} initialSaved isAuthenticated loginHref={`/login?next=${encodeURIComponent(`/series/${item.slug}`)}`} compact />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {films.length === 0 && series.length === 0 ? (
        <EmptyState
          title="Your watchlist is empty"
          description="When you find a film you want to come back to, press “Save to watchlist” on its page. Only you can see your watchlist."
          action={
            <Button asChild>
              <Link href="/films">Browse the catalogue</Link>
            </Button>
          }
        />
      ) : films.length > 0 ? (
        <ul className="space-y-4">
          {films.map((film) => {
            const poster = publicStorageUrl("film-posters", film.poster_public_path);
            return (
              <li
                key={film.id}
                className="flex gap-4 rounded-md border border-border-subtle bg-card p-4 transition-colors hover:border-border sm:gap-5 sm:p-5"
              >
                <Link
                  href={`/films/${film.slug}`}
                  className="block w-[76px] shrink-0 sm:w-[96px]"
                  aria-label={`Open ${film.title}`}
                >
                  <FilmPoster src={poster} alt={poster ? `${film.title} poster` : ""} title={film.title} sizes="96px" />
                </Link>
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-xl leading-tight text-foreground">
                      <Link href={`/films/${film.slug}`} className="underline-offset-4 hover:text-accent-hover hover:underline">
                        {film.title}
                      </Link>
                    </h2>
                    <p className="mt-1 text-xs text-secondary">
                      {film.release_year ?? "Year TBA"}
                      {film.primary_genre_name ? ` · ${film.primary_genre_name}` : ""} · {formatRuntime(film.runtime_minutes)} · {film.filmmaker_name}
                    </p>
                    <RatingDisplay
                      average={film.rating_average}
                      count={film.rating_count}
                      variant="compact"
                      className="mt-1.5"
                    />
                    {film.tagline ? (
                      <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-secondary">{film.tagline}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild size="sm" variant="secondary">
                      <Link href={`/films/${film.slug}`}>
                        <Star className="h-3.5 w-3.5" aria-hidden="true" /> Open film page
                      </Link>
                    </Button>
                    <FavoriteButton
                      filmId={film.id}
                      slug={film.slug}
                      initialSaved
                      isAuthenticated
                      loginHref={`/login?next=${encodeURIComponent(`/films/${film.slug}`)}`}
                      compact
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

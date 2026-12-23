import type { Metadata } from "next";
import Link from "next/link";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { FilmPoster } from "@/components/films/film-poster";
import { FavoriteButton } from "@/components/films/favorite-button";
import { requireUser } from "@/lib/auth/session";
import { listWatchlist } from "@/lib/queries/dashboard";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatRuntime, pluralize } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Watchlist" };

export default async function WatchlistPage() {
  await requireUser("/dashboard/watchlist");
  const films = await listWatchlist();

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <span className="accent-dot" aria-hidden="true" /> Saved films
          </p>
          <h1 className="mt-3 font-display text-3xl leading-tight text-foreground sm:text-4xl">Watchlist</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-secondary">
            {films.length > 0
              ? `${pluralize(films.length, "film")} saved. Films stay here unless they are unpublished or you remove them.`
              : "Save films while you browse the catalogue and they will wait for you here."}
          </p>
        </div>
        <Button asChild variant="secondary">
          <Link href="/films">Discover films</Link>
        </Button>
      </header>

      {films.length === 0 ? (
        <EmptyState
          title="Your watchlist is empty"
          description="When you find a film you want to come back to, press “Save to watchlist” on its page. Only you can see your watchlist."
          action={
            <Button asChild>
              <Link href="/films">Browse the catalogue</Link>
            </Button>
          }
        />
      ) : (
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
      )}
    </div>
  );
}

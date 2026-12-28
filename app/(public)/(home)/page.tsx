import type { Metadata } from "next";
import Link from "next/link";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { toOptimizedImageSrc } from "@/lib/utils/images";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CinematicHero, type HeroSlide } from "@/components/home/cinematic-hero";
import { EmptyCatalogueHero } from "@/components/home/empty-catalogue-hero";
import {
  FeaturedFilmmakersWidget,
  StaffPicksWidget,
} from "@/components/home/discovery-widgets";
import { FilmRow } from "@/components/films/film-row";
import { FilmPoster } from "@/components/films/film-poster";
import { EpisodeRow, SeriesRow } from "@/components/series/series-card";
import { getHomeData } from "@/lib/queries/home";
import { getAuthContext } from "@/lib/auth/session";
import { getFavoriteFilmIds } from "@/lib/queries/dashboard";
import { listContinueWatching } from "@/lib/queries/engagement";
import { listContinueWatchingEpisodes } from "@/lib/queries/series";
import { publicStorageUrl } from "@/lib/utils/storage";
import { getInitials } from "@/lib/utils/format";
import { RatingDisplay } from "@/components/ratings/rating-display";
import { parseViewingVideo } from "@/lib/validation/urls";
import { getSiteUrl } from "@/lib/supabase/env";
import type { PublishedFilm } from "@/types/domain";

export const metadata: Metadata = {
  title: "Indie Society — Watch independent films",
  description:
    "Watch and discover independent films on Indie Society: curated open-licensed cinema, filmmaker portfolios and human-reviewed submissions. Public beta.",
  alternates: { canonical: "/" },
};

function toHeroSlides(films: PublishedFilm[], backdrops: Record<string, string>): HeroSlide[] {
  return films.map((film) => {
    const viewingEmbed = film.viewing_url ? parseViewingVideo(film.viewing_url) : null;
    const watchHref = viewingEmbed
      ? `/films/${film.slug}#watch-film`
      : film.viewing_url ?? null;
    const watchKind: HeroSlide["watchKind"] = viewingEmbed
      ? "internal"
      : film.viewing_url
        ? "external"
        : null;
    const backdropPath = backdrops[film.id] ?? null;
    return {
      id: film.id,
      slug: film.slug,
      title: film.title,
      synopsis: film.tagline?.trim() || film.synopsis,
      releaseYear: film.release_year,
      runtimeMinutes: film.runtime_minutes,
      genreName: film.primary_genre_name,
      filmmakerName: film.filmmaker_name,
      filmmakerUsername: film.filmmaker_username,
      studioName: film.source_type === "curated_open_license" ? film.production_company : null,
      isFeatured: film.is_featured,
      isCurated: film.source_type === "curated_open_license",
      posterUrl: publicStorageUrl("film-posters", film.poster_public_path),
      backdropUrl: backdropPath ? publicStorageUrl("film-stills", backdropPath) : null,
      hasStillBackdrop: Boolean(backdropPath),
      watchHref,
      watchKind,
    };
  });
}

export default async function HomePage() {
  const [
    { featured, recent, shortFilms, quickFilms, featuredSeries, recentSeries, newEpisodes, genres, genreRows, featuredFilmmakers, backdrops, spotlight },
    ctx,
  ] = await Promise.all([getHomeData(), getAuthContext()]);
  const [favoriteIds, continueWatching, continueEpisodes] = await Promise.all([
    ctx ? getFavoriteFilmIds(ctx.user.id) : Promise.resolve(new Set<string>()),
    ctx ? listContinueWatching(ctx.user.id, 8) : Promise.resolve([]),
    ctx ? listContinueWatchingEpisodes(ctx.user.id, 8) : Promise.resolve([]),
  ]);
  const continueEpisodeItems = continueEpisodes.map((item) => item.episode);
  const continueEpisodeProgress = Object.fromEntries(
    continueEpisodes.map((item) => [item.episode.id, item.percent]),
  ) as Record<string, number>;
  const continueFilms = continueWatching.map((item) => item.film);
  const continueProgress = Object.fromEntries(
    continueWatching.map((item) => [item.film.id, item.percent]),
  ) as Record<string, number>;

  // Real published films drive the hero: admin-featured films first, otherwise
  // the newest published films (up to four selectable previews).
  const heroFilms = featured.length > 0 ? featured.slice(0, 4) : recent.slice(0, 4);
  const heroSlides = toHeroSlides(heroFilms, backdrops);
  const hasFilms = featured.length > 0 || recent.length > 0 || featuredSeries.length > 0 || recentSeries.length > 0 || newEpisodes.length > 0;

  // Staff Picks are admin-featured films only — never relabel the newest
  // arrivals. New films already appear in the "Recently Added" row and /films.
  const staffPicks = featured.slice(0, 4);
  const hasSidebar = staffPicks.length > 0 || featuredFilmmakers.length > 0;
  const spotlightAvatar = spotlight ? publicStorageUrl("avatars", spotlight.filmmaker.avatar_path) : null;
  const siteUrl = getSiteUrl();
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Indie Society",
    url: siteUrl,
    description:
      "A streaming and discovery home for independent cinema, filmmaker portfolios and human-reviewed submissions.",
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteUrl}/films?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd).replace(/</g, "\\u003c") }}
      />
      {heroSlides.length > 0 ? (
        <CinematicHero
          slides={heroSlides}
          favoriteIds={[...favoriteIds]}
          isAuthenticated={Boolean(ctx)}
        />
      ) : (
        <EmptyCatalogueHero />
      )}

      <div className="mx-auto w-full max-w-[1800px] px-4 pb-12 pt-5 sm:px-6 sm:pb-14 sm:pt-6 lg:px-8">
        {hasFilms ? (
          <div
            className={
              hasSidebar
                ? "grid gap-7 xl:grid-cols-[minmax(0,1fr)_296px]"
                : "grid grid-cols-1"
            }
          >
            <div className="min-w-0 space-y-6 sm:space-y-7">
              {continueFilms.length > 0 ? (
                <FilmRow
                  id="continue-watching"
                  eyebrow="Pick up where you left off"
                  title="Continue Watching"
                  films={continueFilms}
                  progressByFilmId={continueProgress}
                  viewAllHref="/dashboard"
                  viewAllLabel="Your dashboard"
                  priorityCount={2}
                />
              ) : null}

              {continueEpisodeItems.length > 0 ? (
                <EpisodeRow
                  id="continue-watching-episodes"
                  eyebrow="Pick up where you left off"
                  title="Continue Watching Series"
                  episodes={continueEpisodeItems}
                  progressByEpisodeId={continueEpisodeProgress}
                  viewAllHref="/dashboard/watchlist"
                  viewAllLabel="Your watchlist"
                  priorityCount={2}
                />
              ) : null}

              {featuredSeries.length > 0 ? (
                <SeriesRow
                  id="featured-series"
                  title="Featured Series"
                  series={featuredSeries}
                  viewAllHref="/series"
                  viewAllLabel="See all"
                  priorityCount={2}
                />
              ) : null}

              {newEpisodes.length > 0 ? (
                <EpisodeRow
                  id="new-episodes"
                  title="New Episodes"
                  episodes={newEpisodes}
                  viewAllHref="/series"
                  viewAllLabel="See all"
                  priorityCount={2}
                />
              ) : null}

              {recentSeries.length > 0 ? (
                <SeriesRow
                  id="recent-series"
                  title="Recently Added Series"
                  series={recentSeries}
                  viewAllHref="/series"
                  viewAllLabel="See all"
                />
              ) : null}

              {featured.length > 0 ? (
                <FilmRow
                  id="featured-films"
                  title="Featured Films"
                  films={featured}
                  viewAllHref="/films"
                  viewAllLabel="See all"
                  priorityCount={2}
                />
              ) : null}

              {recent.length > 0 ? (
                <FilmRow
                  id="recent-films"
                  title="Recently Added"
                  films={recent}
                  viewAllHref="/films?sort=recent"
                  viewAllLabel="See all"
                />
              ) : null}

              {quickFilms.length > 0 ? (
                <FilmRow
                  id="quick-films"
                  eyebrow="Short on time?"
                  title="Under 10 Minutes"
                  films={quickFilms}
                  viewAllHref="/films?runtime=under10"
                  viewAllLabel="See all"
                />
              ) : null}

              {shortFilms.length > 0 ? (
                <FilmRow
                  id="short-films"
                  title="Short Films"
                  films={shortFilms}
                  viewAllHref="/films?runtime=short"
                  viewAllLabel="See all"
                />
              ) : null}

              {genreRows.map(({ genre, films }) => (
                <FilmRow
                  key={genre.id}
                  id={`genre-${genre.slug}`}
                  title={genre.slug === "documentary" ? "Documentaries" : `${genre.name} films`}
                  films={films}
                  viewAllHref={`/films?genre=${encodeURIComponent(genre.slug)}`}
                  viewAllLabel="See all"
                />
              ))}
            </div>

            {hasSidebar ? (
              <aside aria-label="Discovery highlights" className="hidden min-w-0 space-y-4 xl:block">
                {staffPicks.length > 0 ? <StaffPicksWidget films={staffPicks} /> : null}
                <FeaturedFilmmakersWidget filmmakers={featuredFilmmakers} />
              </aside>
            ) : null}
          </div>
        ) : (
          <section aria-labelledby="genre-heading">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="genre-heading" className="font-display text-xl text-foreground sm:text-2xl">
                  Browse by genre
                </h2>
                <p className="mt-1 text-[13px] text-secondary">
                  The programme is taking shape. Films appear here after human review — never
                  placeholder listings.
                </p>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/films">
                  Open the catalogue <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
            <ul className="flex flex-wrap gap-2">
              {genres.map((genre) => (
                <li key={genre.id}>
                  <Link
                    href={`/films?genre=${encodeURIComponent(genre.slug)}`}
                    className="group inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-card px-3.5 py-1.5 text-[13px] text-foreground transition-colors hover:border-accent/50 focus-visible:outline-offset-2"
                  >
                    {genre.name}
                    <ArrowUpRight
                      className="h-3 w-3 text-muted transition-colors group-hover:text-accent-hover"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Optional editorial filmmaker spotlight when an administrator has selected one */}
        {spotlight ? (
          <section className="mt-10" aria-labelledby="spotlight-heading">
            <div className="mb-3 flex items-end justify-between gap-4">
              <div>
                <p className="eyebrow">The people behind the frames</p>
                <h2 id="spotlight-heading" className="mt-1 font-display text-xl text-foreground sm:text-2xl">
                  Filmmaker spotlight
                </h2>
              </div>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/filmmakers">
                  Browse filmmakers <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            <div className="grid min-w-0 gap-6 rounded-md border border-border-subtle bg-card p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center">
              <div className="min-w-0">
                <div className="flex items-center gap-3.5">
                  {spotlightAvatar ? (
                    <ResponsiveImage
                      src={toOptimizedImageSrc(spotlightAvatar) ?? spotlightAvatar}
                      alt=""
                      width={48}
                      height={48}
                      className="h-12 w-12 rounded-full border border-accent/40 object-cover"
                    />
                  ) : (
                    <span className="flex h-12 w-12 items-center justify-center rounded-full border border-accent/40 bg-elevated font-display text-lg text-secondary">
                      {getInitials(spotlight.filmmaker.professional_name)}
                    </span>
                  )}
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-xl text-foreground">
                      {spotlight.filmmaker.professional_name}
                    </h3>
                    <p className="truncate text-sm text-secondary">
                      @{spotlight.filmmaker.username}
                      {spotlight.filmmaker.public_location ? ` · ${spotlight.filmmaker.public_location}` : ""}
                    </p>
                  </div>
                </div>
                <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-secondary">
                  {spotlight.filmmaker.biography}
                </p>
                <Button asChild variant="secondary" size="sm" className="mt-4">
                  <Link href={`/filmmakers/${spotlight.filmmaker.username}`}>
                    View filmmaker profile <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
              {spotlight.films.length > 0 ? (
                <div className="grid min-w-0 grid-cols-3 gap-3">
                  {spotlight.films.map((film) => (
                    <Link
                      key={film.id}
                      href={`/films/${film.slug}`}
                      className="group block min-w-0 rounded-sm focus-visible:outline-offset-4"
                    >
                      <FilmPoster
                        src={publicStorageUrl("film-posters", film.poster_public_path)}
                        alt=""
                        title={film.title}
                      />
                      <p className="mt-1.5 line-clamp-2 font-display text-sm leading-tight text-foreground transition-colors group-hover:text-accent-hover">
                        {film.title}
                      </p>
                      <RatingDisplay
                        average={film.rating_average}
                        count={film.rating_count}
                        variant="compact"
                        className="mt-0.5"
                      />
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="rounded-sm border border-dashed border-border p-5 text-sm leading-relaxed text-muted">
                  This filmmaker&apos;s first film is making its way through review.
                </p>
              )}
            </div>
          </section>
        ) : null}
      </div>
    </>
  );
}

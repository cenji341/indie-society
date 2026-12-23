import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CinematicHero, type HeroSlide } from "@/components/home/cinematic-hero";
import { EmptyCatalogueHero } from "@/components/home/empty-catalogue-hero";
import {
  FeaturedFilmmakersWidget,
  StaffPicksWidget,
} from "@/components/home/discovery-widgets";
import { CommunityCard } from "@/components/home/community-card";
import { getVerifiedDiscordInviteUrl } from "@/lib/config/community";
import { FilmRow } from "@/components/films/film-row";
import { FilmPoster } from "@/components/films/film-poster";
import { getHomeData } from "@/lib/queries/home";
import { getAuthContext } from "@/lib/auth/session";
import { getFavoriteFilmIds } from "@/lib/queries/dashboard";
import { publicStorageUrl } from "@/lib/utils/storage";
import { getInitials } from "@/lib/utils/format";
import { parseViewingVideo } from "@/lib/validation/urls";
import type { PublishedFilm } from "@/types/domain";

export const metadata: Metadata = {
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
  const [{ featured, recent, shortFilms, genres, genreRows, featuredFilmmakers, backdrops, spotlight }, ctx] =
    await Promise.all([getHomeData(), getAuthContext()]);
  const favoriteIds = ctx ? await getFavoriteFilmIds(ctx.user.id) : new Set<string>();

  // Only real featured films form the selectable hero slides; with none, the
  // newest real published film is the hero. Enough featured films -> thumbnail stack.
  const heroFilms = featured.length > 0 ? featured.slice(0, 4) : recent.slice(0, 1);
  const heroSlides = toHeroSlides(heroFilms, backdrops);
  const hasFilms = featured.length > 0 || recent.length > 0;
  const communityUrl = getVerifiedDiscordInviteUrl();
  const spotlightAvatar = spotlight ? publicStorageUrl("avatars", spotlight.filmmaker.avatar_path) : null;

  return (
    <>
      {heroSlides.length > 0 ? (
        <div className="mx-auto w-full max-w-[1600px] px-4 pt-4 sm:px-6 sm:pt-5 lg:px-8">
          <CinematicHero
            slides={heroSlides}
            favoriteIds={[...favoriteIds]}
            isAuthenticated={Boolean(ctx)}
          />
        </div>
      ) : (
        <EmptyCatalogueHero />
      )}

      <div className="mx-auto w-full max-w-[1600px] px-4 pb-16 pt-7 sm:px-6 sm:pb-20 sm:pt-9 lg:px-8">
        {hasFilms ? (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_252px] xl:grid-cols-[minmax(0,1fr)_292px]">
            <div className="min-w-0 space-y-9">
              {featured.length > 0 ? (
                <FilmRow
                  id="featured-films"
                  eyebrow="Staff picks"
                  title="Featured Films"
                  description="Chosen and placed by the Indie Society team from approved, published films."
                  films={featured}
                  viewAllHref="/films"
                  viewAllLabel="See all"
                  priorityCount={2}
                />
              ) : null}

              {recent.length > 0 ? (
                <FilmRow
                  id="recent-films"
                  eyebrow="New to the catalogue"
                  title="Recently Added"
                  description="The latest approved films published on Indie Society."
                  films={recent}
                  viewAllHref="/films?sort=recent"
                  viewAllLabel="See all"
                />
              ) : null}

              {shortFilms.length > 0 ? (
                <FilmRow
                  id="short-films"
                  eyebrow="Under 20 minutes"
                  title="Short Films"
                  description="Bite-sized independent work under twenty minutes."
                  films={shortFilms}
                  viewAllHref="/films?runtime=short"
                  viewAllLabel="See all"
                />
              ) : null}

              {genreRows.map(({ genre, films }) => (
                <FilmRow
                  key={genre.id}
                  id={`genre-${genre.slug}`}
                  eyebrow={genre.slug === "documentary" ? "Non-fiction" : "Genre collection"}
                  title={genre.slug === "documentary" ? "Documentaries" : `${genre.name} films`}
                  films={films}
                  viewAllHref={`/films?genre=${encodeURIComponent(genre.slug)}`}
                  viewAllLabel="See all"
                />
              ))}
            </div>

            <aside aria-label="Discovery highlights" className="min-w-0 space-y-4">
              <StaffPicksWidget
                films={featured.length > 0 ? featured.slice(0, 4) : recent.slice(0, 4)}
                title={featured.length > 0 ? "Staff Picks" : "New on Indie Society"}
              />
              <FeaturedFilmmakersWidget filmmakers={featuredFilmmakers} />
              <CommunityCard inviteUrl={communityUrl} />
            </aside>
          </div>
        ) : (
          <div className="space-y-10">
            <section aria-labelledby="programme-heading">
              <div className="relative overflow-hidden rounded-md border border-border-subtle bg-card p-6 sm:p-8">
                <div className="darkroom-grid pointer-events-none absolute inset-0 opacity-20" aria-hidden="true" />
                <div className="relative grid gap-8 lg:grid-cols-[1.08fr_0.92fr] lg:items-center">
                  <div>
                    <p className="eyebrow flex items-center gap-2">
                      <span className="accent-dot" aria-hidden="true" /> The programme is taking shape
                    </p>
                    <h2
                      id="programme-heading"
                      className="mt-3 font-display text-3xl leading-[1.08] text-foreground sm:text-[34px]"
                    >
                      The first selections arrive after review, never before.
                    </h2>
                    <p className="mt-4 max-w-xl text-sm leading-relaxed text-secondary">
                      There are no published films yet — no placeholder listings, invented reviews, ratings or
                      sample rankings. The first rows will appear here as soon as a filmmaker&apos;s work
                      passes human review and is published.
                    </p>
                    <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                      <Button asChild>
                        <Link href="/films">
                          Explore the catalogue <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </Button>
                      <Button asChild variant="outline">
                        <Link href="/filmmakers">Meet the filmmakers</Link>
                      </Button>
                    </div>
                  </div>
                  <ul className="space-y-5 border-l border-accent/30 pl-6">
                    {[
                      [
                        "Curated collections",
                        "Staff picks, genre collections and short-film rows appear once real films are published and selected.",
                      ],
                      [
                        "Human-reviewed, never auto-published",
                        "Every film in the catalogue is watched and approved by a moderator before it appears.",
                      ],
                      [
                        "A watchlist for what moves you",
                        "Sign in to save films and return when you are ready to watch.",
                      ],
                    ].map(([title, body]) => (
                      <li key={title}>
                        <h3 className="text-sm font-medium text-foreground">{title}</h3>
                        <p className="mt-1 text-[13px] leading-relaxed text-secondary">{body}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            {/* Real genre reference links (no fake films) */}
            <section aria-labelledby="genre-heading">
              <div className="mb-4 flex items-end justify-between gap-4">
                <div>
                  <p className="eyebrow flex items-center gap-2">
                    <span className="accent-dot" aria-hidden="true" /> Explore the catalogue
                  </p>
                  <h2 id="genre-heading" className="mt-2 font-display text-2xl text-foreground">
                    Follow your curiosity
                  </h2>
                </div>
              </div>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {genres.map((genre) => (
                  <li key={genre.id}>
                    <Link
                      href={`/films?genre=${encodeURIComponent(genre.slug)}`}
                      className="group flex items-center justify-between gap-2 rounded-sm border border-border-subtle bg-card px-3.5 py-3 text-sm text-foreground transition-colors hover:border-accent/50 focus-visible:outline-offset-2"
                    >
                      {genre.name}
                      <ArrowUpRight
                        className="h-3.5 w-3.5 text-muted transition-colors group-hover:text-accent-hover"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}

        {/* Optional editorial filmmaker spotlight when an administrator has selected one */}
        {spotlight ? (
          <section className="mt-12 sm:mt-14" aria-labelledby="spotlight-heading">
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <p className="eyebrow flex items-center gap-2">
                  <span className="accent-dot" aria-hidden="true" /> The people behind the frames
                </p>
                <h2 id="spotlight-heading" className="mt-2 font-display text-2xl text-foreground sm:text-[28px]">
                  Filmmaker spotlight
                </h2>
              </div>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/filmmakers">
                  Browse filmmakers <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            <div className="grid min-w-0 gap-7 rounded-md border border-border-subtle bg-card p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center">
              <div className="min-w-0">
                <div className="flex items-center gap-4">
                  {spotlightAvatar ? (
                    <Image
                      src={spotlightAvatar}
                      alt=""
                      width={56}
                      height={56}
                      className="h-14 w-14 rounded-full border border-accent/40 object-cover"
                    />
                  ) : (
                    <span className="flex h-14 w-14 items-center justify-center rounded-full border border-accent/40 bg-elevated font-display text-lg text-secondary">
                      {getInitials(spotlight.filmmaker.professional_name)}
                    </span>
                  )}
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-xl text-foreground sm:text-2xl">
                      {spotlight.filmmaker.professional_name}
                    </h3>
                    <p className="truncate text-sm text-secondary">
                      @{spotlight.filmmaker.username}
                      {spotlight.filmmaker.public_location ? ` · ${spotlight.filmmaker.public_location}` : ""}
                    </p>
                  </div>
                </div>
                <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-secondary">
                  {spotlight.filmmaker.biography}
                </p>
                <Button asChild variant="secondary" size="sm" className="mt-5">
                  <Link href={`/filmmakers/${spotlight.filmmaker.username}`}>
                    View filmmaker profile <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
              {spotlight.films.length > 0 ? (
                <div className="grid min-w-0 grid-cols-3 gap-3 sm:gap-4">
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
                      <p className="mt-2 line-clamp-2 font-display text-sm leading-tight text-foreground transition-colors group-hover:text-accent-hover">
                        {film.title}
                      </p>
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

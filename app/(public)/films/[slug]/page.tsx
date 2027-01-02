import type { Metadata } from "next";
import Link from "next/link";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { toOptimizedImageSrc } from "@/lib/utils/images";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, BookOpen, Calendar, Clock, ExternalLink, Globe, MapPin, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareButton } from "@/components/shared/share-button";
import { SectionHeading } from "@/components/ui/misc";
import { FilmGrid } from "@/components/films/film-card";
import { FilmPoster } from "@/components/films/film-poster";
import { ContentLabel } from "@/components/films/status-badge";
import { CuratedFilmBadge, HumanCreatedFilmBadge, OfficialSelectionBadge } from "@/components/films/trust-badges";
import { FavoriteButton } from "@/components/films/favorite-button";
import { TrailerPlayer } from "@/components/films/trailer-player";
import { FilmPlayer } from "@/components/films/film-player";
import { ReportDialog } from "@/components/films/report-dialog";
import { RatingControl } from "@/components/ratings/rating-control";
import { AnalyticsEvent } from "@/components/analytics/analytics";
import { getAuthContext } from "@/lib/auth/session";
import { getFavoriteFilmIds } from "@/lib/queries/dashboard";
import { getFilmProgress } from "@/lib/queries/engagement";
import { getLiveFilmRatingSummary, getUserFilmRating } from "@/lib/queries/ratings";
import { getMoreFromFilmmaker, getPublishedFilmBySlug, getRelatedPublishedFilms, listGenres } from "@/lib/queries/films";
import { getPublishedYoutubeVideoForFilm } from "@/lib/queries/series";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatDate, formatRuntime, getInitials, hostnameOf, toIsoDuration, truncate } from "@/lib/utils/format";
import { parseVideoEmbed, parseViewingVideo } from "@/lib/validation/urls";
import { getSiteUrl } from "@/lib/supabase/env";
import type { FilmCredit } from "@/types/domain";

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getPublishedFilmBySlug(slug);
  if (!detail) {
    return { title: "Film not found", robots: { index: false, follow: false } };
  }
  const { film, credits, curated, media } = detail;
  const directors = credits.filter((credit) => credit.credit_type === "director").map((credit) => credit.person_name.trim()).filter(Boolean);
  const creator = directors.join(", ") || curated?.creator_name?.trim() || film.filmmaker_name?.trim();
  const poster = publicStorageUrl("film-stills", media.find((item) => item.public_path)?.public_path ?? null)
    ?? publicStorageUrl("film-posters", film.poster_public_path);
  const description = truncate(film.tagline?.trim() || film.synopsis.trim(), 180);
  const title = `${film.title}${film.release_year ? ` (${film.release_year})` : ""}`;
  const url = `/films/${film.slug}`;
  const shareTitle = creator ? `${title} · ${creator}` : title;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "video.movie",
      title: shareTitle,
      description,
      url,
      images: poster ? [{ url: poster, alt: `${film.title} artwork` }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: shareTitle,
      description,
      images: poster ? [poster] : undefined,
    },
  };
}

function groupCredits(credits: FilmCredit[]) {
  const groups: Record<string, string[]> = { director: [], writer: [], producer: [], cast: [], other: [] };
  for (const credit of credits) {
    if (!groups[credit.credit_type]) groups[credit.credit_type] = [];
    groups[credit.credit_type].push(credit.person_name);
  }
  return groups;
}

export default async function FilmDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const detail = await getPublishedFilmBySlug(slug);
  if (!detail) notFound();

  const { film, credits, media, curated, creatorLinks, filmmakerNote } = detail;
  const ctx = await getAuthContext();
  const [related, moreFromFilmmaker, genres, favoriteIds, progress, officialYoutubeId, userRating, liveRating] = await Promise.all([
    getRelatedPublishedFilms(film, 8),
    getMoreFromFilmmaker(film, 4),
    listGenres(),
    ctx ? getFavoriteFilmIds(ctx.user.id) : Promise.resolve(new Set<string>()),
    ctx ? getFilmProgress(ctx.user.id, film.id) : Promise.resolve(null),
    getPublishedYoutubeVideoForFilm(film.id),
    ctx ? getUserFilmRating(ctx.user.id, film.id) : Promise.resolve(null),
    getLiveFilmRatingSummary(film.id),
  ]);

  const filmmakerFilmIds = new Set(moreFromFilmmaker.map((item) => item.id));
  const relatedFilms = related.filter((item) => !filmmakerFilmIds.has(item.id)).slice(0, 4);

  const genreNames = film.genre_slugs
    .map((genreSlug) => genres.find((genre) => genre.slug === genreSlug)?.name)
    .filter((name): name is string => Boolean(name));

  const posterUrl = publicStorageUrl("film-posters", film.poster_public_path);
  const stills = media.filter((item) => item.public_path);
  const backdropUrl = stills[0] ? publicStorageUrl("film-stills", stills[0].public_path) : null;
  const heroBackdropUrl = backdropUrl ?? posterUrl;
  const avatarUrl = publicStorageUrl("avatars", film.filmmaker_avatar_path);
  const embed = film.trailer_url ? parseVideoEmbed(film.trailer_url) : null;
  // A verified official Indie Society YouTube upload is used for playback when
  // available; the creator-provided source remains stored as the fallback.
  const viewingEmbed = officialYoutubeId
    ? {
        kind: "iframe" as const,
        provider: "youtube" as const,
        id: officialYoutubeId,
        embedUrl: `https://www.youtube-nocookie.com/embed/${officialYoutubeId}`,
        label: "YouTube",
        sourceUrl: `https://www.youtube.com/watch?v=${officialYoutubeId}`,
      }
    : film.viewing_url
      ? parseViewingVideo(film.viewing_url)
      : null;
  const isCurated = film.source_type === "curated_open_license";
  const isFilmmaker = film.filmmaker_role === "filmmaker";
  const filmmakerHref =
    !isCurated && film.filmmaker_username
      ? isFilmmaker
        ? `/filmmakers/${film.filmmaker_username}`
        : `/members/${film.filmmaker_username}`
      : null;
  const runtimeLabel =
    isCurated && curated
      ? `${Math.floor(curated.runtime_seconds / 60)}m ${String(curated.runtime_seconds % 60).padStart(2, "0")}s`
      : film.runtime_minutes
        ? formatRuntime(film.runtime_minutes)
        : "—";
  const viewingHost = hostnameOf(film.viewing_url);
  const websiteHost = hostnameOf(film.official_website_url);
  const grouped = groupCredits(credits);
  const contentLabels = [
    film.has_mature_content ? "Mature content" : null,
    film.has_graphic_violence ? "Graphic violence" : null,
    film.has_sensitive_subject ? "Sensitive subject matter" : null,
  ].filter((label): label is string => Boolean(label));

  const directors = grouped.director ?? [];

  const siteUrl = getSiteUrl();
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Movie",
    name: film.title,
    description: film.tagline?.trim() || truncate(film.synopsis.trim(), 300),
    url: `${siteUrl}/films/${film.slug}`,
    ...(posterUrl ? { image: posterUrl } : {}),
    ...(film.release_year ? { datePublished: String(film.release_year) } : {}),
    ...(film.runtime_minutes
      ? {
          duration:
            isCurated && curated ? `PT${curated.runtime_seconds}S` : toIsoDuration(film.runtime_minutes),
        }
      : {}),
    ...(genreNames.length > 0 ? { genre: genreNames } : {}),
    ...(isCurated && curated
      ? {
          creator: { "@type": "Person", name: curated.creator_name },
          productionCompany: { "@type": "Organization", name: curated.production_studio },
          license: curated.license_url,
          creditText: curated.required_attribution,
        }
      : {}),
    ...(directors.length > 0
      ? { director: directors.map((name) => ({ "@type": "Person", name })) }
      : { director: { "@type": "Person", name: film.filmmaker_name } }),
    ...(film.country ? { countryOfOrigin: { "@type": "Country", name: film.country } } : {}),
    ...(viewingEmbed
      ? {
          video:
            viewingEmbed.kind === "iframe"
              ? {
                  "@type": "VideoObject",
                  name: film.title,
                  embedUrl: viewingEmbed.embedUrl,
                  ...(backdropUrl ? { thumbnailUrl: backdropUrl } : {}),
                }
              : {
                  "@type": "VideoObject",
                  name: film.title,
                  contentUrl: viewingEmbed.url,
                  ...(backdropUrl ? { thumbnailUrl: backdropUrl } : {}),
                },
        }
      : {}),
  };

  const creditSections: Array<{ label: string; names: string[] }> = [
    { label: "Director", names: grouped.director ?? [] },
    { label: "Writer", names: grouped.writer ?? [] },
    { label: "Producer", names: grouped.producer ?? [] },
    { label: "Cast", names: grouped.cast ?? [] },
    { label: "Additional credits", names: grouped.other ?? [] },
  ].filter((section) => section.names.length > 0);

  return (
    <article>
      <AnalyticsEvent
        event={{ type: "film_view", filmId: film.id, path: `/films/${film.slug}` }}
        onceKey={`film_view:${film.id}`}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      {/* Cinematic header — real backdrop, title and film metadata ------------- */}
      <header className="relative overflow-hidden border-b border-border-subtle">
        {heroBackdropUrl ? (
          <div className="absolute inset-0" aria-hidden="true">
            <ResponsiveImage
              src={toOptimizedImageSrc(heroBackdropUrl) ?? heroBackdropUrl}
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover object-center opacity-80"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-background via-background/80 to-background/20" />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/35 to-background/20" />
          </div>
        ) : (
          <div className="absolute inset-0" aria-hidden="true">
            <div className="absolute inset-0 bg-gradient-to-br from-elevated via-background to-background" />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent" />
          </div>
        )}

        <div className="relative mx-auto w-full max-w-[1800px] px-4 pb-7 pt-4 sm:px-6 sm:pb-9 lg:px-8 lg:pb-11">
          <Link
            href="/films"
            className="inline-flex items-center gap-2 rounded-sm text-xs text-secondary transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to the catalogue
          </Link>

          <div className="cinema-enter mt-7 grid grid-cols-1 items-end gap-7 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_190px]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {isCurated ? <CuratedFilmBadge /> : null}
                {film.is_featured ? <OfficialSelectionBadge /> : null}
                <HumanCreatedFilmBadge />
              </div>
              <p className="mt-4 flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-secondary">
                <span className="accent-dot" aria-hidden="true" />
                {directors.length > 0 ? `A film by ${directors.join(", ")}` : `A film by ${film.filmmaker_name}`}
              </p>
              <h1 className="display-title mt-2 max-w-4xl text-[clamp(2.4rem,5vw,4.6rem)] leading-[0.98] text-foreground text-shadow-cinema">
                {film.title}
              </h1>
              {film.tagline ? (
                <p className="mt-2 max-w-2xl text-base italic leading-snug text-secondary sm:text-lg">
                  {film.tagline}
                </p>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-secondary">
                {film.release_year ? <span>{film.release_year}</span> : null}
                {film.runtime_minutes ? (
                  <>
                    <span className="text-muted" aria-hidden="true">·</span>
                    <span>{runtimeLabel}</span>
                  </>
                ) : null}
                {film.country ? (
                  <>
                    <span className="text-muted" aria-hidden="true">·</span>
                    <span>{film.country}</span>
                  </>
                ) : null}
                {film.language ? (
                  <>
                    <span className="text-muted" aria-hidden="true">·</span>
                    <span>{film.language}</span>
                  </>
                ) : null}
              </div>

              {genreNames.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {genreNames.map((name) => (
                    <Link
                      key={name}
                      href={`/films?genre=${encodeURIComponent(genres.find((g) => g.name === name)?.slug ?? "")}`}
                      className="rounded-full border border-border-subtle bg-background/50 px-2.5 py-0.5 text-[11px] text-secondary backdrop-blur-sm transition-colors hover:border-accent/50 hover:text-foreground"
                    >
                      {name}
                    </Link>
                  ))}
                </div>
              ) : null}

              {contentLabels.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-[10px] uppercase tracking-[0.16em] text-muted">Content notes:</span>
                  {contentLabels.map((label) => (
                    <ContentLabel key={label}>{label}</ContentLabel>
                  ))}
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                {viewingEmbed ? (
                  <Button asChild size="md" className="h-10">
                    <a href="#watch-film" aria-label={`Watch ${film.title} on this page`}>
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      Watch film <span className="font-normal opacity-85">· on this page</span>
                    </a>
                  </Button>
                ) : film.viewing_url ? (
                  <Button asChild size="md" className="h-10">
                    <a
                      href={film.viewing_url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      aria-label={`Watch film${viewingHost ? ` on ${viewingHost}` : ""} (opens in a new tab)`}
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      Watch film{viewingHost ? <span className="font-normal opacity-85">· {viewingHost}</span> : null}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </Button>
                ) : null}
                <FavoriteButton
                  filmId={film.id}
                  slug={film.slug}
                  initialSaved={favoriteIds.has(film.id)}
                  isAuthenticated={Boolean(ctx)}
                  loginHref={`/login?next=${encodeURIComponent(`/films/${film.slug}`)}`}
                  className="[&>a]:h-10 [&>a]:border-foreground/20 [&>a]:bg-background/45 [&>a]:backdrop-blur-sm [&>button]:h-10 [&>button]:border-foreground/20 [&>button]:bg-background/45 [&>button]:backdrop-blur-sm"
                />
                <ShareButton title={film.title} path={`/films/${film.slug}`} />
                {embed ? (
                  <TrailerPlayer embedUrl={embed.embedUrl} title={film.title} providerLabel={embed.label} />
                ) : film.trailer_url ? (
                  <Button asChild variant="secondary" size="md" className="h-10">
                    <a href={film.trailer_url} target="_blank" rel="noopener noreferrer nofollow">
                      <Play className="h-4 w-4" aria-hidden="true" /> Watch trailer
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </Button>
                ) : null}
                {film.official_website_url ? (
                  <Button asChild variant="outline" size="md" className="h-10 border-foreground/20 bg-background/40 backdrop-blur-sm">
                    <a href={film.official_website_url} target="_blank" rel="noopener noreferrer nofollow">
                      <Globe className="h-4 w-4" aria-hidden="true" />
                      Official website{websiteHost ? <span className="font-normal text-muted">· {websiteHost}</span> : null}
                    </a>
                  </Button>
                ) : null}
              </div>
              {!film.viewing_url && !viewingEmbed ? (
                <p className="mt-3 text-xs text-muted">No viewing link has been provided for this film.</p>
              ) : null}
              {film.viewing_url && !viewingEmbed ? (
                <p className="mt-3 text-xs text-muted">
                  This film streams on the filmmaker&apos;s chosen platform — the Watch film button opens it there.
                </p>
              ) : null}
            </div>

            <div className="relative hidden w-[132px] justify-self-end sm:block lg:w-[176px]">
              <div className="relative rounded-xs shadow-2xl">
                <FilmPoster
                  src={posterUrl}
                  alt={posterUrl ? `${film.title} poster` : ""}
                  title={film.title}
                  priority
                  sizes="(min-width: 1024px) 176px, 132px"
                />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* In-page film player --------------------------------------------------- */}
      {viewingEmbed ? (
        <section
          id="watch-film"
          aria-labelledby="watch-film-heading"
          className="scroll-mt-16 border-b border-border-subtle bg-background py-6 sm:py-8"
        >
          <div className="mx-auto w-full max-w-[1500px] px-4 sm:px-6 lg:px-8">
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="eyebrow flex items-center gap-2">
                  <span className="accent-dot" aria-hidden="true" /> Watch the film
                </p>
                <h2 id="watch-film-heading" className="mt-1 font-display text-2xl leading-tight text-foreground sm:text-3xl">
                  Watch {film.title}
                </h2>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-muted sm:text-right">
                {viewingEmbed.kind === "iframe"
                  ? `Plays right here on Indie Society through ${viewingEmbed.label}'s privacy-enhanced embedded player — nothing loads until you press play.`
                  : `Plays right here on Indie Society — streamed directly from the filmmaker's ${viewingEmbed.label}.`}
              </p>
            </div>
            <FilmPlayer
              video={viewingEmbed}
              title={film.title}
              posterUrl={backdropUrl ?? posterUrl}
              filmId={film.id}
              isAuthenticated={Boolean(ctx)}
              initialPositionSeconds={progress?.position_seconds ?? 0}
              initialCompleted={progress?.completed ?? false}
            />
          </div>
        </section>
      ) : null}

      {/* Body ----------------------------------------------------------------- */}
      <div className="mx-auto grid w-full max-w-[1800px] grid-cols-1 gap-8 px-4 py-8 sm:px-6 sm:py-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10 lg:px-8">
        <div className="min-w-0 space-y-8">
          <section
            aria-labelledby="film-rating-heading"
            className="rounded-md border border-border-subtle bg-card p-5 sm:p-6"
          >
            <div className="mb-4 flex items-center gap-3">
              <span className="accent-dot" aria-hidden="true" />
              <h2 id="film-rating-heading" className="eyebrow text-secondary">
                Member rating
              </h2>
            </div>
            <RatingControl
              key={film.id}
              targetType="film"
              targetId={film.id}
              slug={film.slug}
              initialAverage={liveRating?.average ?? film.rating_average}
              initialCount={liveRating?.count ?? film.rating_count}
              initialUserRating={userRating}
              isAuthenticated={Boolean(ctx)}
              loginHref={`/login?next=${encodeURIComponent(`/films/${film.slug}`)}`}
            />
          </section>

          <section aria-labelledby="synopsis-heading">
            <div className="mb-4 flex items-center gap-3">
              <span className="accent-dot" aria-hidden="true" />
              <h2 id="synopsis-heading" className="eyebrow text-secondary">
                Synopsis
              </h2>
            </div>
            <p className="max-w-3xl whitespace-pre-line text-[17px] leading-[1.8] text-foreground/90">
              {film.synopsis}
            </p>
          </section>

          {filmmakerNote ? (
            <section aria-labelledby="filmmaker-note-heading" className="border-t border-border-subtle pt-8">
              <h2 id="filmmaker-note-heading" className="eyebrow text-secondary">A note from the filmmaker</h2>
              <p className="mt-4 max-w-3xl whitespace-pre-line text-[16px] leading-relaxed text-foreground/90">{filmmakerNote}</p>
            </section>
          ) : null}

          {creditSections.length > 0 || film.production_company || film.release_info ? (
            <section aria-labelledby="credits-heading" className="border-t border-border-subtle pt-8">
              <div className="mb-5 flex items-center gap-3">
                <span className="accent-dot" aria-hidden="true" />
                <h2 id="credits-heading" className="eyebrow text-secondary">
                  Credits &amp; release
                </h2>
              </div>
              <dl className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
                {creditSections.map((section) => (
                  <div key={section.label} className={section.label === "Cast" ? "sm:col-span-2" : undefined}>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">{section.label}</dt>
                    <dd className="mt-1.5 text-[15px] leading-relaxed text-foreground">
                      {section.names.join(", ")}
                    </dd>
                  </div>
                ))}
                {film.production_company ? (
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Production company</dt>
                    <dd className="mt-1.5 text-[15px] leading-relaxed text-foreground">{film.production_company}</dd>
                  </div>
                ) : null}
                {film.release_info ? (
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Release information</dt>
                    <dd className="mt-1.5 text-[15px] leading-relaxed text-foreground">{film.release_info}</dd>
                  </div>
                ) : null}
              </dl>
            </section>
          ) : null}

          {stills.length > 0 ? (
            <section aria-labelledby="stills-heading" className="border-t border-border-subtle pt-8">
              <div className="mb-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="accent-dot" aria-hidden="true" />
                  <h2 id="stills-heading" className="eyebrow text-secondary">
                    Film stills
                  </h2>
                </div>
                <span className="text-xs text-muted">{stills.length} {stills.length === 1 ? "image" : "images"}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {stills.map((still, index) => {
                  const url = publicStorageUrl("film-stills", still.public_path);
                  if (!url) return null;
                  return (
                    <figure
                      key={still.id}
                      className={cnFigure(index === 0 && stills.length > 2)}
                    >
                      <div className="relative aspect-video overflow-hidden rounded-xs border border-border-subtle bg-elevated">
                        <ResponsiveImage
                          src={toOptimizedImageSrc(url) ?? url}
                          alt={still.alt_text || `${film.title} still ${index + 1}`}
                          fill
                          sizes="(min-width: 1024px) 720px, 100vw"
                          className="object-cover"
                          loading="lazy"
                        />
                      </div>
                    </figure>
                  );
                })}
              </div>
            </section>
          ) : null}

          {isCurated && curated ? (
            <section aria-labelledby="licensing-heading" className="border-t border-border-subtle pt-8">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="accent-dot" aria-hidden="true" />
                  <h2 id="licensing-heading" className="eyebrow text-secondary">
                    Film credits &amp; licensing
                  </h2>
                </div>
                <CuratedFilmBadge />
              </div>
              <div className="min-w-0 break-words rounded-md border border-border-subtle bg-card p-5 sm:p-6">
                <div className="flex items-start gap-3">
                  <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-accent-hover" aria-hidden="true" />
                  <div>
                    <h3 className="font-display text-xl text-foreground">Curated Open-Licensed Film</h3>
                    <p className="mt-1.5 break-words text-sm leading-relaxed text-secondary">
                      {film.title} is presented by Indie Society under its {curated.license_name} license. It
                      was not submitted by a filmmaker account, and Indie Society does not claim ownership.
                      The complete film, including its original end credits, is embedded from the verified
                      official source below.
                    </p>
                  </div>
                </div>

                <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 border-t border-border-subtle pt-5 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Original creator</dt>
                    <dd className="mt-1 text-foreground">{curated.creator_name}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Production studio</dt>
                    <dd className="mt-1 text-foreground">{curated.production_studio}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">License</dt>
                    <dd className="mt-1">
                      <a
                        href={curated.license_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-foreground underline underline-offset-4 hover:text-accent-hover"
                      >
                        {curated.license_name}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Original source</dt>
                    <dd className="mt-1">
                      <a
                        href={curated.original_source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-foreground underline underline-offset-4 hover:text-accent-hover"
                      >
                        {hostnameOf(curated.original_source_url)}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Required attribution</dt>
                    <dd className="mt-1 text-foreground">{curated.required_attribution}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Copyright notice</dt>
                    <dd className="mt-1 text-foreground">{curated.copyright_notice}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Verified video source</dt>
                    <dd className="mt-1 text-secondary">
                      <a
                        href={curated.video_source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-4 hover:text-foreground"
                      >
                        {curated.video_source_label}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">License evidence</dt>
                    <dd className="mt-1 text-secondary">
                      <a
                        href={curated.evidence_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-4 hover:text-foreground"
                      >
                        Official licensing record
                      </a>{" "}
                      · Verified {formatDate(curated.verified_on)}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">
                      License exceptions &amp; exclusions
                    </dt>
                    <dd className="mt-1 leading-relaxed text-secondary">
                      {curated.license_exceptions ||
                        "None recorded beyond the license's standard attribution terms; third-party logos and trademarks remain excluded."}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">
                      Modifications &amp; artwork notes
                    </dt>
                    <dd className="mt-1 leading-relaxed text-secondary">
                      {curated.modifications || "The film is embedded unmodified from the official source."}{" "}
                      {curated.poster_usage_notes}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">
                      Visual authorship &amp; AI disclosure notes
                    </dt>
                    <dd className="mt-1 leading-relaxed text-secondary">{curated.visual_authorship_notes || curated.no_ai_evidence}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">
                      End credits &amp; playback verification
                    </dt>
                    <dd className="mt-1 leading-relaxed text-secondary">
                      {curated.end_credits_notes || "Original end credits retained in the embedded film."}{" "}
                      {curated.playback_notes}
                    </dd>
                  </div>
                  <div className="sm:col-span-2 border-t border-border-subtle pt-4">
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Review evidence notes</dt>
                    <dd className="mt-1 leading-relaxed text-secondary">{curated.evidence_notes}</dd>
                  </div>
                </dl>
              </div>
            </section>
          ) : null}
        </div>

        {/* Sidebar ------------------------------------------------------------ */}
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          {isCurated && curated ? (
            <div className="min-w-0 break-words rounded-md border border-border-subtle bg-card p-5">
              <p className="eyebrow">Curated Open Film</p>
              <div className="mt-4 flex items-center gap-3.5">
                <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border border-accent/40 bg-elevated text-accent-hover">
                  <BookOpen className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{curated.creator_name}</p>
                  <p className="truncate text-xs text-muted">{curated.production_studio}</p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-secondary">
                Not a filmmaker submission. Curated by Indie Society under {curated.license_name}; the
                original creators have not created an Indie Society profile for this work.
              </p>
              <div className="mt-4 flex flex-col gap-2">
                <Button asChild variant="secondary" size="sm" className="w-full">
                  <a href={curated.original_source_url} target="_blank" rel="noopener noreferrer">
                    Original source <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </Button>
                <Button asChild variant="outline" size="sm" className="w-full">
                  <a href={curated.license_url} target="_blank" rel="noopener noreferrer">
                    License details <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-border-subtle bg-card p-5">
              <p className="eyebrow">Filmmaker</p>
              <div className="mt-4 flex items-center gap-3.5">
                {avatarUrl ? (
                  <ResponsiveImage
                    src={toOptimizedImageSrc(avatarUrl) ?? avatarUrl}
                    alt=""
                    width={52}
                    height={52}
                    className="h-[52px] w-[52px] rounded-full border border-border object-cover"
                  />
                ) : (
                  <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full border border-border bg-elevated font-display text-lg text-secondary">
                    {getInitials(film.filmmaker_name)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{film.filmmaker_name}</p>
                  <p className="truncate text-xs text-muted">@{film.filmmaker_username}</p>
                </div>
              </div>
              {filmmakerHref ? (
                <Button asChild variant="secondary" size="sm" className="mt-4 w-full">
                  <Link href={filmmakerHref}>
                    {isFilmmaker ? "View filmmaker profile" : "View member profile"}
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              ) : null}
              {(() => {
                const links: Array<[string, string | null | undefined]> = [
                  ["Official website", creatorLinks.websiteUrl],
                  ["YouTube", creatorLinks.socialLinks?.youtube],
                  ["Instagram", creatorLinks.socialLinks?.instagram],
                  ["TikTok", creatorLinks.socialLinks?.tiktok],
                  ["Vimeo", creatorLinks.socialLinks?.vimeo],
                  ["X", creatorLinks.socialLinks?.x],
                  ["Letterboxd", creatorLinks.socialLinks?.letterboxd],
                ];
                const valid = links.filter((entry): entry is [string, string] => Boolean(entry[1] && /^https:\/\//.test(entry[1] as string)));
                if (valid.length === 0) return null;
                return (
                  <ul className="mt-4 space-y-2 border-t border-border-subtle pt-4 text-xs">
                    {valid.map(([label, url]) => (
                      <li key={label}>
                        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="text-secondary underline-offset-4 hover:text-foreground hover:underline">
                          {label}
                        </a>
                      </li>
                    ))}
                  </ul>
                );
              })()}
            </div>
          )}

          <div className="rounded-md border border-border-subtle bg-card p-5">
            <p className="eyebrow">Film details</p>
            <dl className="mt-4 space-y-3.5 text-sm">
              <div className="flex items-start justify-between gap-4">
                <dt className="flex items-center gap-2 text-muted"><Calendar className="h-3.5 w-3.5" aria-hidden="true" /> Release year</dt>
                <dd className="text-right text-foreground">{film.release_year ?? "—"}</dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="flex items-center gap-2 text-muted"><Clock className="h-3.5 w-3.5" aria-hidden="true" /> Runtime</dt>
                <dd className="text-right text-foreground">{runtimeLabel}</dd>
              </div>
              {film.country ? (
                <div className="flex items-start justify-between gap-4">
                  <dt className="flex items-center gap-2 text-muted"><MapPin className="h-3.5 w-3.5" aria-hidden="true" /> Country</dt>
                  <dd className="text-right text-foreground">{film.country}</dd>
                </div>
              ) : null}
              {film.language ? (
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted">Language</dt>
                  <dd className="text-right text-foreground">{film.language}</dd>
                </div>
              ) : null}
              {genreNames.length > 0 ? (
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted">Genres</dt>
                  <dd className="text-right text-foreground">{genreNames.join(", ")}</dd>
                </div>
              ) : null}
              {film.published_at ? (
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted">Added to catalogue</dt>
                  <dd className="text-right text-foreground">
                    {new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(new Date(film.published_at))}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          {film.viewing_url || embed || film.official_website_url ? (
            <div className="rounded-md border border-border-subtle bg-card p-5">
              <p className="eyebrow">Where to watch</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {film.viewing_url ? (
                  <li>
                    {viewingEmbed ? (
                      <a
                        href="#watch-film"
                        className="flex items-center justify-between gap-2 rounded-sm px-2 py-2 text-foreground transition-colors hover:bg-elevated"
                      >
                        <span className="flex items-center gap-2">
                          <Play className="h-3.5 w-3.5 text-accent-hover" aria-hidden="true" /> Watch film
                        </span>
                        <span className="flex items-center gap-1.5 text-xs text-muted">On this page</span>
                      </a>
                    ) : (
                      <a
                        href={film.viewing_url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="flex items-center justify-between gap-2 rounded-sm px-2 py-2 text-foreground transition-colors hover:bg-elevated"
                      >
                        <span className="flex items-center gap-2">
                          <Play className="h-3.5 w-3.5 text-accent-hover" aria-hidden="true" /> Watch film
                        </span>
                        <span className="flex items-center gap-1.5 text-xs text-muted">
                          {viewingHost || "External"} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </span>
                      </a>
                    )}
                  </li>
                ) : null}
                {film.trailer_url ? (
                  <li>
                    <a href={film.trailer_url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center justify-between gap-2 rounded-sm px-2 py-2 text-foreground transition-colors hover:bg-elevated">
                      <span className="flex items-center gap-2"><Play className="h-3.5 w-3.5 text-muted" aria-hidden="true" /> Watch trailer</span>
                      <span className="flex items-center gap-1.5 text-xs text-muted">{embed?.label ?? hostnameOf(film.trailer_url)} <ExternalLink className="h-3 w-3" aria-hidden="true" /></span>
                    </a>
                  </li>
                ) : null}
                {film.official_website_url ? (
                  <li>
                    <a href={film.official_website_url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center justify-between gap-2 rounded-sm px-2 py-2 text-foreground transition-colors hover:bg-elevated">
                      <span className="flex items-center gap-2"><Globe className="h-3.5 w-3.5 text-muted" aria-hidden="true" /> Official website</span>
                      <span className="flex items-center gap-1.5 text-xs text-muted">{websiteHost || "External"} <ExternalLink className="h-3 w-3" aria-hidden="true" /></span>
                    </a>
                  </li>
                ) : null}
              </ul>
              <p className="mt-3 border-t border-border-subtle pt-3 text-xs leading-relaxed text-muted">
                Films play in-page through embedded YouTube/Vimeo players or directly from an approved
                MP4/WebM/OGV URL. Other links open on the original platform. Indie Society does not upload,
                host or transcode film files or alter embedded playlists.
              </p>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3 px-1">
            <span className="text-xs text-muted">Something wrong with this page?</span>
            <ReportDialog
              targetType="film"
              targetId={film.id}
              targetLabel={film.title}
              isAuthenticated={Boolean(ctx)}
              loginHref={`/login?next=${encodeURIComponent(`/films/${film.slug}`)}`}
            />
          </div>
          <p className="px-1 text-center text-xs leading-relaxed text-muted">
            <Link
              href={`/feedback?category=${isCurated ? "copyright" : "metadata"}&film=${film.slug}`}
              className="underline decoration-border underline-offset-4 hover:text-foreground"
            >
              Report a copyright, attribution or metadata concern
            </Link>
          </p>
        </aside>
      </div>

      {moreFromFilmmaker.length > 0 ? (
        <section className="border-t border-border-subtle py-8 sm:py-10">
          <div className="mx-auto w-full max-w-[1800px] px-4 sm:px-6 lg:px-8">
            <SectionHeading
              index="Discover their work"
              title={`More from ${film.filmmaker_name}`}
              action={
                <Button asChild variant="ghost" size="sm">
                  <Link href={filmmakerHref ?? "/filmmakers"}>
                    View filmmaker <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              }
            />
            <div className="mt-5">
              <FilmGrid films={moreFromFilmmaker} />
            </div>
          </div>
        </section>
      ) : null}

      {relatedFilms.length > 0 ? (
        <section className="border-t border-border-subtle py-8 sm:py-10">
          <div className="mx-auto w-full max-w-[1800px] px-4 sm:px-6 lg:px-8">
            <SectionHeading
              index="Keep watching"
              title="Related films"
              description="Approved films that share a genre with this one."
              action={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/films">
                    Browse all films <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              }
            />
            <div className="mt-5">
              <FilmGrid films={relatedFilms} />
            </div>
          </div>
        </section>
      ) : null}
    </article>
  );
}

function cnFigure(span: boolean): string {
  return span ? "sm:col-span-2" : "";
}

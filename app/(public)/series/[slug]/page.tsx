import type { Metadata } from "next";
import Link from "next/link";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { toOptimizedImageSrc } from "@/lib/utils/images";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Play, Tv } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareButton } from "@/components/shared/share-button";
import { SeriesFavoriteButton } from "@/components/series/series-favorite-button";
import { EpisodeCard, seriesEpisodeHref } from "@/components/series/series-card";
import { FilmPoster } from "@/components/films/film-poster";
import { getAuthContext } from "@/lib/auth/session";
import { getSeriesFavoriteIds, getPublishedSeriesBySlug } from "@/lib/queries/series";
import { getLiveSeriesRatingSummary, getUserSeriesRating } from "@/lib/queries/ratings";
import { RatingControl } from "@/components/ratings/rating-control";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatDate, formatRuntime, getInitials, truncate } from "@/lib/utils/format";
import { parseVideoEmbed } from "@/lib/validation/urls";
import { getSiteUrl } from "@/lib/supabase/env";
import { TrailerPlayer } from "@/components/films/trailer-player";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getPublishedSeriesBySlug(slug);
  if (!detail) return { title: "Series not found", robots: { index: false, follow: false } };
  const { series } = detail;
  const poster = publicStorageUrl("series-media", series.backdrop_public_path)
    ?? publicStorageUrl("series-media", series.poster_public_path);
  const title = `${series.title}${series.release_year ? ` (${series.release_year})` : ""}`;
  const description = truncate(series.tagline?.trim() || series.synopsis.trim(), 180);
  const creator = series.filmmaker_name?.trim();
  const shareTitle = creator ? `${title} · ${creator}` : title;
  return {
    title,
    description,
    alternates: { canonical: `/series/${series.slug}` },
    openGraph: { type: "video.tv_show", title: shareTitle, description, url: `/series/${series.slug}`, images: poster ? [{ url: poster, alt: `${series.title} artwork` }] : undefined },
    twitter: { card: "summary_large_image", title: shareTitle, description, images: poster ? [poster] : undefined },
  };
}

export default async function SeriesDetailPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const detail = await getPublishedSeriesBySlug(slug);
  if (!detail) notFound();
  const { series, seasons, credits } = detail;
  const sp = await searchParams;
  const requestedSeason = Number(typeof sp.season === "string" ? sp.season : "0");
  const season = seasons.find((item) => item.season_number === requestedSeason) ?? seasons[0];
  const ctx = await getAuthContext();
  const [favoriteIds, userRating, liveRating] = await Promise.all([
    ctx ? getSeriesFavoriteIds(ctx.user.id) : Promise.resolve(new Set<string>()),
    ctx ? getUserSeriesRating(ctx.user.id, series.id) : Promise.resolve(null),
    getLiveSeriesRatingSummary(series.id),
  ]);

  let resumeEpisodeId: string | null = null;
  if (ctx) {
    const supabase = await createClient();
    const episodeIds = seasons.flatMap((item) => item.episodes.map((episode) => episode.id));
    if (episodeIds.length > 0) {
      const { data } = await supabase
        .from("user_episode_progress")
        .select("episode_id, updated_at")
        .eq("user_id", ctx.user.id)
        .eq("completed", false)
        .in("episode_id", episodeIds)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      resumeEpisodeId = (data as { episode_id?: string } | null)?.episode_id ?? null;
    }
  }
  const allEpisodes = seasons.flatMap((item) => item.episodes);
  const firstEpisode = allEpisodes[0];
  const resumeEpisode = resumeEpisodeId ? allEpisodes.find((episode) => episode.id === resumeEpisodeId) ?? null : null;
  const watchEpisode = resumeEpisode ?? firstEpisode;

  const posterUrl = publicStorageUrl("series-media", series.poster_public_path);
  const backdropUrl = publicStorageUrl("series-media", series.backdrop_public_path);
  const avatarUrl = publicStorageUrl("avatars", series.filmmaker_avatar_path);
  const creatorHref =
    series.filmmaker_role === "filmmaker"
      ? `/filmmakers/${series.filmmaker_username}`
      : `/members/${series.filmmaker_username}`;
  const trailerEmbed = series.trailer_url ? parseVideoEmbed(series.trailer_url) : null;
  const socials = series.filmmaker_social_links ?? {};
  const socialEntries = [
    ["official", "Official website", series.official_website_url],
    ["youtube", "YouTube", socials.youtube],
    ["instagram", "Instagram", socials.instagram],
    ["tiktok", "TikTok", socials.tiktok],
    ["vimeo", "Vimeo", socials.vimeo],
    ["x", "X", socials.x],
  ].filter((entry): entry is [string, string, string] => Boolean(entry[2] && /^https:\/\//.test(entry[2] as string)));
  const siteUrl = getSiteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TVSeries",
    name: series.title,
    description: series.tagline?.trim() || truncate(series.synopsis.trim(), 300),
    url: `${siteUrl}/series/${series.slug}`,
    ...(posterUrl ? { image: posterUrl } : {}),
    ...(series.release_year ? { datePublished: String(series.release_year) } : {}),
    ...(series.primary_genre_name ? { genre: series.primary_genre_name } : {}),
    creator: { "@type": "Person", name: series.filmmaker_name },
    numberOfSeasons: seasons.length,
    numberOfEpisodes: allEpisodes.length,
  };
  const creditSections = [
    { label: "Creator / Director", names: credits.filter((c) => c.credit_type === "director").map((c) => c.person_name) },
    { label: "Writer", names: credits.filter((c) => c.credit_type === "writer").map((c) => c.person_name) },
    { label: "Producer", names: credits.filter((c) => c.credit_type === "producer").map((c) => c.person_name) },
    { label: "Cast", names: credits.filter((c) => c.credit_type === "cast").map((c) => c.person_name) },
  ].filter((section) => section.names.length > 0);

  return (
    <article>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <header className="relative overflow-hidden border-b border-border-subtle">
        {backdropUrl ? (
          <div className="absolute inset-0" aria-hidden="true">
            <ResponsiveImage
              src={toOptimizedImageSrc(backdropUrl) ?? backdropUrl}
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover opacity-65"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-background via-background/80 to-background/25" />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-background/20" />
          </div>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-elevated via-background to-background" aria-hidden="true" />
        )}
        <div className="relative mx-auto w-full max-w-[1800px] px-4 pb-8 pt-4 sm:px-6 lg:px-8 lg:pb-10">
          <Link href="/series" className="inline-flex items-center gap-2 text-xs text-secondary hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to series
          </Link>
          <div className="cinema-enter mt-7 grid gap-7 lg:grid-cols-[minmax(0,1fr)_190px] lg:items-end">
            <div className="min-w-0">
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-accent-hover">
                  <Tv className="h-3 w-3" aria-hidden="true" /> Series
                </span>
                {series.is_featured ? <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-accent-hover">Official Selection</span> : null}
              </div>
              <p className="mt-4 text-[11px] uppercase tracking-[0.2em] text-secondary">An independent series by {series.filmmaker_name}</p>
              <h1 className="display-title mt-2 max-w-4xl text-[clamp(2.3rem,5vw,4.3rem)] leading-[1] text-foreground text-shadow-cinema">{series.title}</h1>
              {series.tagline ? <p className="mt-2 max-w-2xl text-base italic leading-snug text-secondary">{series.tagline}</p> : null}
              <p className="mt-3 flex flex-wrap gap-x-2.5 gap-y-1 text-sm text-secondary">
                {series.release_year ? <span>{series.release_year}</span> : null}
                <span>{seasons.length} season{seasons.length === 1 ? "" : "s"}</span>
                <span>{allEpisodes.length} published episode{allEpisodes.length === 1 ? "" : "s"}</span>
                {series.primary_genre_name ? <span>{series.primary_genre_name}</span> : null}
                {series.country ? <span>{series.country}</span> : null}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                {watchEpisode ? (
                  <Button asChild size="md">
                    <Link href={seriesEpisodeHref(watchEpisode)}>
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      {resumeEpisode ? "Continue watching" : "Watch first episode"}
                    </Link>
                  </Button>
                ) : null}
                <SeriesFavoriteButton
                  seriesId={series.id}
                  slug={series.slug}
                  initialSaved={favoriteIds.has(series.id)}
                  isAuthenticated={Boolean(ctx)}
                  loginHref={`/login?next=${encodeURIComponent(`/series/${series.slug}`)}`}
                />
                <ShareButton title={series.title} path={`/series/${series.slug}`} />
                {trailerEmbed ? <TrailerPlayer embedUrl={trailerEmbed.embedUrl} title={series.title} providerLabel={trailerEmbed.label} /> : null}
              </div>
            </div>
            <div className="relative hidden w-[132px] justify-self-end sm:block lg:w-[176px]">
              <FilmPoster src={posterUrl} alt={posterUrl ? `${series.title} poster` : ""} title={series.title} priority sizes="(min-width: 1024px) 176px, 132px" />
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-[1800px] gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:px-8">
        <div className="min-w-0 space-y-8">
          <section
            aria-labelledby="series-rating-heading"
            className="rounded-md border border-border-subtle bg-card p-5 sm:p-6"
          >
            <div className="mb-4 flex items-center gap-3">
              <span className="accent-dot" aria-hidden="true" />
              <h2 id="series-rating-heading" className="eyebrow text-secondary">
                Series rating
              </h2>
            </div>
            <RatingControl
              key={series.id}
              targetType="series"
              targetId={series.id}
              slug={series.slug}
              initialAverage={liveRating?.average ?? series.rating_average}
              initialCount={liveRating?.count ?? series.rating_count}
              initialUserRating={userRating}
              isAuthenticated={Boolean(ctx)}
              loginHref={`/login?next=${encodeURIComponent(`/series/${series.slug}`)}`}
            />
          </section>

          <section aria-labelledby="series-synopsis-heading">
            <h2 id="series-synopsis-heading" className="eyebrow text-secondary">Synopsis</h2>
            <p className="mt-3 max-w-3xl whitespace-pre-line text-[17px] leading-[1.8] text-foreground/90">{series.synopsis}</p>
            {series.description ? <p className="mt-4 max-w-3xl whitespace-pre-line text-sm leading-relaxed text-secondary">{series.description}</p> : null}
          </section>

          <section aria-labelledby="episodes-heading" className="border-t border-border-subtle pt-8">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Episodes</p>
                <h2 id="episodes-heading" className="mt-1 font-display text-2xl text-foreground">Seasons &amp; episodes</h2>
              </div>
              {seasons.length > 1 ? (
                <div className="flex flex-wrap gap-2" role="navigation" aria-label="Select season">
                  {seasons.map((item) => (
                    <Link
                      key={item.id}
                      href={`/series/${series.slug}?season=${item.season_number}`}
                      aria-current={item.id === season.id ? "page" : undefined}
                      className={`rounded-full border px-3 py-1 text-xs ${item.id === season.id ? "border-accent/60 bg-accent/10 text-foreground" : "border-border text-secondary hover:text-foreground"}`}
                    >
                      Season {item.season_number}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
            {season.title || season.description ? (
              <div className="mb-4 rounded-md border border-border-subtle bg-card p-4">
                <h3 className="font-display text-lg text-foreground">Season {season.season_number}{season.title ? `: ${season.title}` : ""}</h3>
                {season.description ? <p className="mt-1 text-sm leading-relaxed text-secondary">{season.description}</p> : null}
              </div>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {season.episodes.map((episode) => (
                <div key={episode.id} className="rounded-md border border-border-subtle bg-card p-3">
                  <EpisodeCard episode={episode} priority />
                  <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-secondary">{episode.synopsis}</p>
                  <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
                    <span>{formatRuntime(episode.runtime_minutes)}</span>
                    <Link href={seriesEpisodeHref(episode)} className="inline-flex items-center gap-1 text-foreground hover:text-accent-hover">
                      Watch <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
            {seasons.length > 1 ? (
              <div className="mt-6 flex flex-wrap gap-2">
                {seasons.map((item) => (
                  <Link key={item.id} href={`/series/${series.slug}?season=${item.season_number}`} className="text-xs text-secondary underline-offset-4 hover:text-foreground hover:underline">
                    Season {item.season_number} ({item.episodes.length} episode{item.episodes.length === 1 ? "" : "s"})
                  </Link>
                ))}
              </div>
            ) : null}
          </section>

          {creditSections.length > 0 || series.production_company ? (
            <section aria-labelledby="series-credits-heading" className="border-t border-border-subtle pt-8">
              <h2 id="series-credits-heading" className="eyebrow text-secondary">Creator credits</h2>
              <dl className="mt-4 grid gap-x-10 gap-y-4 sm:grid-cols-2">
                {creditSections.map((section) => (
                  <div key={section.label}>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">{section.label}</dt>
                    <dd className="mt-1 text-sm text-foreground">{section.names.join(", ")}</dd>
                  </div>
                ))}
                {series.production_company ? (
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Production company</dt>
                    <dd className="mt-1 text-sm text-foreground">{series.production_company}</dd>
                  </div>
                ) : null}
              </dl>
            </section>
          ) : null}

          <section aria-labelledby="series-rights-heading" className="border-t border-border-subtle pt-8">
            <h2 id="series-rights-heading" className="eyebrow text-secondary">Rights &amp; licensing</h2>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-secondary">
              This series is presented by Indie Society with the creator&apos;s authorization. Copyright and ownership remain with{" "}
              {series.filmmaker_name}. The creator has confirmed they own or control the necessary rights for the work and its artwork;
              YouTube distribution, where applicable, is governed by the accepted Indie Society YouTube Distribution Agreement recorded for each episode.
            </p>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-md border border-border-subtle bg-card p-5">
            <p className="eyebrow">Creator</p>
            <div className="mt-4 flex items-center gap-3.5">
              {avatarUrl ? (
                <ResponsiveImage src={toOptimizedImageSrc(avatarUrl) ?? avatarUrl} alt="" width={52} height={52} className="h-[52px] w-[52px] rounded-full border border-border object-cover" />
              ) : (
                <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full border border-border bg-elevated font-display text-lg text-secondary">{getInitials(series.filmmaker_name)}</span>
              )}
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{series.filmmaker_name}</p>
                <p className="truncate text-xs text-muted">@{series.filmmaker_username}</p>
              </div>
            </div>
            <Button asChild variant="secondary" size="sm" className="mt-4 w-full">
              <Link href={creatorHref}>View creator profile <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
            </Button>
            {socialEntries.length > 0 ? (
              <ul className="mt-4 space-y-2 border-t border-border-subtle pt-4 text-xs">
                {socialEntries.map(([key, label, url]) => (
                  <li key={key}>
                    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="text-secondary underline-offset-4 hover:text-foreground hover:underline">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <p className="text-xs text-muted">Published {series.published_at ? formatDate(series.published_at) : "—"}</p>
        </aside>
      </div>
    </article>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ExternalLink, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareButton } from "@/components/shared/share-button";
import { FilmPlayer } from "@/components/films/film-player";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { seriesEpisodeHref } from "@/components/series/series-card";
import { SeriesFavoriteButton } from "@/components/series/series-favorite-button";
import { getAuthContext } from "@/lib/auth/session";
import { getPublishedEpisode, getEpisodeProgress, getSeriesFavoriteIds } from "@/lib/queries/series";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatRuntime, truncate } from "@/lib/utils/format";
import { parseViewingVideo, type ViewingVideoEmbed } from "@/lib/validation/urls";
import { getSiteUrl } from "@/lib/supabase/env";

type PageProps = {
  params: Promise<{ slug: string; seasonNumber: string; episodeNumber: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug, seasonNumber: rawSeason, episodeNumber: rawEpisode } = await params;
  const seasonNumber = Number(rawSeason);
  const episodeNumber = Number(rawEpisode);
  const data = await getPublishedEpisode(slug, seasonNumber, episodeNumber);
  if (!data) return { title: "Episode not found", robots: { index: false, follow: false } };
  const title = `${data.series.title} — S${seasonNumber}E${episodeNumber}: ${data.episode.title}`;
  const description = truncate(data.episode.synopsis, 180);
  const path = seriesEpisodeHref(data.episode);
  const image = publicStorageUrl("series-media", data.episode.thumbnail_public_path) ?? publicStorageUrl("series-media", data.series.poster_public_path);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "video.episode", title, description, url: path, images: image ? [{ url: image, alt: `${data.series.title} — ${data.episode.title}` }] : undefined },
    twitter: { card: "summary_large_image", title, description, images: image ? [image] : undefined },
  };
}

export default async function EpisodePage({ params }: PageProps) {
  const raw = await params;
  const seasonNumber = Number(raw.seasonNumber);
  const episodeNumber = Number(raw.episodeNumber);
  if (!Number.isInteger(seasonNumber) || !Number.isInteger(episodeNumber)) notFound();
  const data = await getPublishedEpisode(raw.slug, seasonNumber, episodeNumber);
  if (!data) notFound();
  const { series, episode, credits, seasons, prev, next } = data;
  const ctx = await getAuthContext();
  const [progress, favoriteIds] = await Promise.all([
    ctx ? getEpisodeProgress(ctx.user.id, episode.id) : Promise.resolve(null),
    ctx ? getSeriesFavoriteIds(ctx.user.id) : Promise.resolve(new Set<string>()),
  ]);

  const thumbnailUrl = publicStorageUrl("series-media", episode.thumbnail_public_path) ?? publicStorageUrl("series-media", series.poster_public_path);
  const sourceUrl = episode.viewing_url ?? "";
  const officialYoutube = data.youtubeVideoId
    ? `https://www.youtube-nocookie.com/embed/${data.youtubeVideoId}`
    : null;
  const video: ViewingVideoEmbed | null = officialYoutube
    ? {
        kind: "iframe",
        provider: "youtube",
        id: data.youtubeVideoId as string,
        embedUrl: officialYoutube,
        label: "YouTube",
        sourceUrl: `https://www.youtube.com/watch?v=${data.youtubeVideoId}`,
      }
    : sourceUrl
      ? parseViewingVideo(sourceUrl)
      : null;
  const nextHref = next ? seriesEpisodeHref(next) : undefined;
  const nextLabel = next ? `S${next.season_number}E${next.episode_number} · ${next.title}` : undefined;
  const creatorHref = series.filmmaker_role === "filmmaker" ? `/filmmakers/${series.filmmaker_username}` : `/members/${series.filmmaker_username}`;
  const siteUrl = getSiteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TVEpisode",
    name: episode.title,
    description: truncate(episode.synopsis, 300),
    url: `${siteUrl}${seriesEpisodeHref(episode)}`,
    episodeNumber,
    partOfSeason: { "@type": "TVSeason", seasonNumber },
    partOfSeries: { "@type": "TVSeries", name: series.title, url: `${siteUrl}/series/${series.slug}` },
    ...(thumbnailUrl ? { image: thumbnailUrl } : {}),
  };

  return (
    <article className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={`/series/${series.slug}?season=${episode.season_number}`} className="inline-flex items-center gap-2 text-xs text-secondary hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {series.title}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <SeriesFavoriteButton seriesId={series.id} slug={series.slug} initialSaved={favoriteIds.has(series.id)} isAuthenticated={Boolean(ctx)} loginHref={`/login?next=${encodeURIComponent(`/series/${series.slug}`)}`} compact />
          <ShareButton title={`${series.title} · S${episode.season_number}E${episode.episode_number}: ${episode.title}`} path={seriesEpisodeHref(episode)} size="sm" />
        </div>
      </div>

      <header className="mt-4">
        <p className="eyebrow">Season {episode.season_number} · Episode {episode.episode_number}</p>
        <h1 className="mt-1 font-display text-3xl leading-tight text-foreground sm:text-4xl">{episode.title}</h1>
        <p className="mt-1 text-sm text-secondary">{series.title} · {formatRuntime(episode.runtime_minutes)} · {series.filmmaker_name}</p>
      </header>

      <div className="mt-5">
        {video ? (
          <FilmPlayer
            video={video}
            title={`${series.title} S${episode.season_number}E${episode.episode_number} ${episode.title}`}
            posterUrl={thumbnailUrl}
            episodeId={episode.id}
            isAuthenticated={Boolean(ctx)}
            initialPositionSeconds={progress?.position_seconds ?? 0}
            initialCompleted={progress?.completed ?? false}
            nextHref={nextHref}
            nextLabel={nextLabel}
          />
        ) : (
          <div className="rounded-md border border-border-subtle bg-card p-8 text-center">
            <Play className="mx-auto h-8 w-8 text-muted" aria-hidden="true" />
            <p className="mt-3 text-sm text-secondary">This episode is not currently available to play on this page.</p>
            {sourceUrl ? (
              <Button asChild variant="secondary" size="sm" className="mt-4">
                <a href={sourceUrl} target="_blank" rel="noopener noreferrer nofollow">Open viewing source <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
              </Button>
            ) : null}
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {prev ? (
          <Button asChild variant="secondary" size="sm">
            <Link href={seriesEpisodeHref(prev)}><ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Previous episode</Link>
          </Button>
        ) : <span />}
        {next ? (
          <Button asChild size="sm">
            <Link href={seriesEpisodeHref(next)}>Next episode: {next.title} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
          </Button>
        ) : null}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <section>
            <h2 className="eyebrow text-secondary">Synopsis</h2>
            <p className="mt-3 whitespace-pre-line text-[16px] leading-relaxed text-foreground/90">{episode.synopsis}</p>
          </section>
          <section className="border-t border-border-subtle pt-6">
            <h2 className="eyebrow text-secondary">Episode credits</h2>
            <dl className="mt-3 grid gap-4 sm:grid-cols-2">
              {["director", "writer", "producer", "cast"].map((type) => {
                const names = credits.filter((credit) => credit.credit_type === type).map((credit) => credit.person_name);
                if (names.length === 0) return null;
                return (
                  <div key={type}>
                    <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">{type === "director" ? "Director" : type === "writer" ? "Writer" : type === "producer" ? "Producer" : "Cast"}</dt>
                    <dd className="mt-1 text-sm text-foreground">{names.join(", ")}</dd>
                  </div>
                );
              })}
              {series.production_company ? (
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.16em] text-muted">Production</dt>
                  <dd className="mt-1 text-sm text-foreground">{series.production_company}</dd>
                </div>
              ) : null}
            </dl>
            <p className="mt-4 text-xs leading-relaxed text-muted">
              Presented with the creator&apos;s authorization. Copyright remains with {series.filmmaker_name}.{" "}
              <Link href={creatorHref} className="text-foreground underline underline-offset-2">View creator profile</Link>.
            </p>
          </section>
        </div>
        <aside className="space-y-4">
          <section aria-labelledby="episode-list-heading">
            <h2 id="episode-list-heading" className="eyebrow text-secondary">Episodes</h2>
            <div className="mt-3 space-y-4">
              {seasons.map((season) => (
                <div key={season.id}>
                  <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">Season {season.season_number}</p>
                  <div className="space-y-2">
                    {season.episodes.map((item) => (
                      <Link
                        key={item.id}
                        href={seriesEpisodeHref(item)}
                        aria-current={item.id === episode.id ? "page" : undefined}
                        className={`flex items-center gap-3 rounded-sm border p-2 text-sm ${item.id === episode.id ? "border-accent/60 bg-accent/10 text-foreground" : "border-border-subtle bg-card text-secondary hover:text-foreground"}`}
                      >
                        <span className="flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xs bg-elevated text-xs text-muted">
                          {publicStorageUrl("series-media", item.thumbnail_public_path) ? (
                            <ResponsiveImage
                              src={publicStorageUrl("series-media", item.thumbnail_public_path) ?? ""}
                              alt=""
                              width={64}
                              height={40}
                              sizes="64px"
                              className="h-full w-full object-cover"
                            />
                          ) : `E${item.episode_number}`}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[10px] uppercase tracking-[0.1em] text-muted">S{season.season_number} E{item.episode_number}</span>
                          <span className="block truncate">{item.title}</span>
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </article>
  );
}

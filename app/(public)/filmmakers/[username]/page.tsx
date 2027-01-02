import { Follow } from "@/components/shared/follow";
import { followStates } from "@/lib/queries/follows";
import type { Metadata } from "next";
import Link from "next/link";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { toOptimizedImageSrc } from "@/lib/utils/images";
import { notFound } from "next/navigation";
import { ArrowLeft, Calendar, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareButton } from "@/components/shared/share-button";
import { EmptyState } from "@/components/ui/misc";
import { FilmGrid } from "@/components/films/film-card";
import { SeriesCard } from "@/components/series/series-card";
import { ReportDialog } from "@/components/films/report-dialog";
import { SocialLinks } from "@/components/shared/social-links";
import { getAuthContext } from "@/lib/auth/session";
import { getFilmmakerByUsername } from "@/lib/queries/filmmakers";
import { getSiteUrl } from "@/lib/supabase/env";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatDate, getInitials, truncate } from "@/lib/utils/format";
import { CREDIT_TYPE_LABELS, type CreditType } from "@/lib/validation/film";

type PageProps = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username } = await params;
  const data = await getFilmmakerByUsername(username);
  if (!data) return { title: "Filmmaker not found", robots: { index: false, follow: false } };

  const { filmmaker, films, series } = data;
  const avatar = publicStorageUrl("avatars", filmmaker.avatar_path);
  const description = truncate(filmmaker.biography || `Films and series by ${filmmaker.professional_name} on Indie Society.`, 180);
  const url = `/filmmakers/${filmmaker.username}`;
  return {
    title: filmmaker.professional_name,
    description,
    alternates: { canonical: url },
    // Index filmmaker pages once they have published work; otherwise keep them out of search.
    robots: films.length > 0 || series.length > 0 ? undefined : { index: false, follow: true },
    openGraph: {
      type: "profile",
      title: `${filmmaker.professional_name} — Filmmaker`,
      description,
      url,
      images: avatar ? [{ url: avatar, alt: filmmaker.professional_name }] : undefined,
    },
    twitter: { card: "summary", title: filmmaker.professional_name, description, images: avatar ? [avatar] : undefined },
  };
}

export default async function FilmmakerProfilePage({ params }: PageProps) {
  const { username } = await params;
  const data = await getFilmmakerByUsername(username);
  if (!data) notFound();

  const { filmmaker, films, series, otherCredits, profile } = data;
  const ctx = await getAuthContext();
  const { viewerId, states } = await followStates([profile.id]);
  const avatar = publicStorageUrl("avatars", filmmaker.avatar_path);
  const siteUrl = getSiteUrl();
  const sameAs = [
    filmmaker.website_url,
    filmmaker.imdb_url,
    ...Object.values(profile.social_links ?? {}),
  ].filter((value): value is string => Boolean(value && value.startsWith("https://")));
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: filmmaker.professional_name,
    alternateName: filmmaker.display_name,
    description: filmmaker.biography,
    url: `${siteUrl}/filmmakers/${filmmaker.username}`,
    ...(avatar ? { image: avatar } : {}),
    ...(filmmaker.public_location ? { homeLocation: { "@type": "Place", name: filmmaker.public_location } } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  const displayNameDiffers =
    filmmaker.display_name.trim().toLowerCase() !== filmmaker.professional_name.trim().toLowerCase();

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <section className="relative overflow-hidden border-b border-border-subtle bg-surface/40">
        <div className="darkroom-grid pointer-events-none absolute inset-0 opacity-20" aria-hidden="true" />
        <div className="container-page relative py-8 sm:py-12">
          <Link
            href="/filmmakers"
            className="inline-flex items-center gap-2 rounded-sm text-sm text-secondary transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All filmmakers
          </Link>

          <div className="cinema-enter mt-8 grid gap-8 sm:grid-cols-[140px_minmax(0,1fr)] lg:grid-cols-[180px_minmax(0,1fr)] lg:gap-12">
            <div>
              {avatar ? (
                <ResponsiveImage
                  src={toOptimizedImageSrc(avatar) ?? avatar}
                  alt={`${filmmaker.professional_name} profile photo`}
                  width={180}
                  height={180}
                  priority
                  className="h-32 w-32 rounded-full border border-border object-cover sm:h-[180px] sm:w-[180px]"
                />
              ) : (
                <span className="flex h-32 w-32 items-center justify-center rounded-full border border-border bg-elevated font-display text-4xl text-secondary sm:h-[180px] sm:w-[180px]">
                  {getInitials(filmmaker.professional_name)}
                </span>
              )}
            </div>

            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-secondary">
                <span className="accent-dot" aria-hidden="true" /> Filmmaker
              </p>
              <h1 className="display-title break-words mt-3 text-[clamp(2.3rem,5.5vw,4.2rem)] text-foreground">
                {filmmaker.professional_name}
              </h1>
              <p className="mt-2 text-sm text-secondary">
                {displayNameDiffers ? `${filmmaker.display_name} · ` : ""}
                <Link href={`/members/${filmmaker.username}`} className="underline-offset-4 hover:text-foreground hover:underline">
                  @{filmmaker.username}
                </Link>
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-secondary">
                {filmmaker.public_location ? (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-muted" aria-hidden="true" /> {filmmaker.public_location}
                  </span>
                ) : null}
                <span className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-muted" aria-hidden="true" /> Joined {formatDate(filmmaker.created_at)}
                </span>
              </div>

              <p className="mt-5 max-w-3xl whitespace-pre-line text-[15px] leading-relaxed text-foreground/90">
                {filmmaker.biography}
              </p>

              <div className="mt-5">
                <SocialLinks
                  links={{
                    ...(profile.social_links ?? {}),
                    ...(filmmaker.imdb_url ? { imdb: filmmaker.imdb_url } : {}),
                  }}
                  websiteUrl={filmmaker.website_url || profile.website_url}
                />
              </div>

              <div className="mt-4">
                <Follow counts username={profile.username} viewerId={viewerId} state={states.get(profile.id)} />
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-2">
                {ctx?.user.id === profile.id ? (
                  <Button asChild variant="secondary" size="sm">
                    <Link href="/dashboard/filmmaker">Edit your profile</Link>
                  </Button>
                ) : (
                  <Button asChild variant="secondary" size="sm">
                    <Link href="/films">Browse films</Link>
                  </Button>
                )}
                <ShareButton title={filmmaker.professional_name} path={`/filmmakers/${filmmaker.username}`} size="sm" />
                <ReportDialog
                  targetType="filmmaker"
                  targetId={profile.id}
                  targetLabel={filmmaker.professional_name}
                  isAuthenticated={Boolean(ctx)}
                  loginHref={`/login?next=${encodeURIComponent(`/filmmakers/${filmmaker.username}`)}`}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container-page space-y-14 py-12 sm:py-16">
        {films.length > 0 || series.length === 0 ? <section aria-labelledby="published-films-heading">
          <div className="mb-6 flex items-center gap-3">
            <span className="accent-dot" aria-hidden="true" />
            <h2 id="published-films-heading" className="eyebrow text-secondary">
              Published films ({films.length})
            </h2>
          </div>
          {films.length > 0 ? (
            <FilmGrid films={films} priorityCount={4} />
          ) : (
            <EmptyState
              title="No published films yet"
              description={`${filmmaker.professional_name} hasn't had a film published on Indie Society yet. Approved films appear here once the moderation team publishes them.`}
              action={
                <Button asChild variant="secondary">
                  <Link href="/films">Explore the catalogue</Link>
                </Button>
              }
            />
          )}
        </section> : null}

        {series.length > 0 ? (
          <section aria-labelledby="published-series-heading">
            <div className="mb-6 flex items-center gap-3">
              <span className="accent-dot" aria-hidden="true" />
              <h2 id="published-series-heading" className="eyebrow text-secondary">
                Published series ({series.length})
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
              {series.map((item, index) => (
                <SeriesCard key={item.id} series={item} priority={index < 4} />
              ))}
            </div>
          </section>
        ) : null}

        {otherCredits.length > 0 ? (
          <section aria-labelledby="other-credits-heading" className="border-t border-border-subtle pt-10">
            <div className="mb-5 flex items-center gap-3">
              <span className="accent-dot" aria-hidden="true" />
              <h2 id="other-credits-heading" className="eyebrow text-secondary">
                Additional film credits
              </h2>
            </div>
            <ul className="divide-y divide-border-subtle rounded-md border border-border-subtle bg-card">
              {otherCredits.map((credit) => (
                <li key={credit.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                  <div className="min-w-0">
                    <Link
                      href={`/films/${credit.slug}`}
                      className="font-display text-lg text-foreground underline-offset-4 hover:text-accent-hover hover:underline"
                    >
                      {credit.title}
                    </Link>
                    <p className="text-xs text-muted">
                      {credit.release_year ?? "Year TBA"} · credited as {CREDIT_TYPE_LABELS[credit.credit_type as CreditType] ?? credit.credit_type}
                    </p>
                  </div>
                  <span className="text-sm italic text-secondary">{credit.person_name}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, Clapperboard, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/misc";
import { FilmCard, FilmGrid } from "@/components/films/film-card";
import { FilmPoster } from "@/components/films/film-poster";
import { getHomeData } from "@/lib/queries/home";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatRuntime, getInitials } from "@/lib/utils/format";
import { GENRE_ICON_INDEX } from "@/lib/validation/queries";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const { featured, recent, genres, spotlight } = await getHomeData();
  const heroFilm = featured[0] ?? null;
  const heroPoster = heroFilm ? publicStorageUrl("film-posters", heroFilm.poster_public_path) : null;
  const spotlightAvatar = spotlight
    ? publicStorageUrl("avatars", spotlight.filmmaker.avatar_path)
    : null;

  return (
    <>
      {/* Hero ------------------------------------------------------------------ */}
      <section className="relative overflow-hidden border-b border-border-subtle">
        <div className="darkroom-grid pointer-events-none absolute inset-0 opacity-[0.22]" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -left-40 top-[-180px] h-[560px] w-[560px] rounded-full bg-accent/[0.07] blur-3xl"
          aria-hidden="true"
        />
        <div className="container-page relative grid gap-14 py-16 sm:py-20 lg:grid-cols-[1.12fr_0.88fr] lg:items-center lg:gap-16 lg:py-28">
          <div className="animate-fade-up">
            <div className="mb-7 flex items-center gap-3">
              <span className="red-dot" aria-hidden="true" />
              <span className="eyebrow">Independent film, considered</span>
            </div>
            <h1 className="display-title text-[clamp(2.65rem,7.2vw,5.4rem)] text-foreground">
              Independent cinema
              <br />
              deserves to be <span className="italic text-accent-hover">seen.</span>
            </h1>
            <p className="mt-7 max-w-xl text-[17px] leading-relaxed text-secondary sm:text-lg">
              Discover original films, meet independent filmmakers, and find stories worth sharing.
              Indie Society is a screening room and a community for work made outside the mainstream.
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link href="/films">
                  Discover films <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/submit">Submit your film</Link>
              </Button>
            </div>

            <dl className="mt-12 grid max-w-lg grid-cols-3 gap-6 border-t border-border-subtle pt-6">
              {[
                { k: "For filmmakers", v: "A professional home for your work" },
                { k: "For audiences", v: "Films chosen by people, not feeds" },
                { k: "For the work", v: "Creators keep full ownership" },
              ].map((item) => (
                <div key={item.k}>
                  <dt className="text-[10px] uppercase tracking-[0.18em] text-muted">{item.k}</dt>
                  <dd className="mt-2 text-[13px] leading-snug text-secondary">{item.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Hero visual: a real featured film if one exists, otherwise a branded editorial composition */}
          <div className="animate-fade-up [animation-delay:120ms]">
            {heroFilm ? (
              <div className="relative mx-auto max-w-[420px]">
                <div className="absolute -inset-3 rounded-md border border-border-subtle" aria-hidden="true" />
                <div className="relative rounded-md border border-border bg-card p-4 shadow-2xl sm:p-5">
                  <Link href={`/films/${heroFilm.slug}`} className="group block">
                    <div className="relative flex items-center justify-between pb-3">
                      <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-muted">
                        <Star className="h-3 w-3 text-accent-hover" aria-hidden="true" /> Featured selection
                      </span>
                      <span className="text-[10px] uppercase tracking-[0.2em] text-muted">
                        {heroFilm.release_year ?? "—"}
                      </span>
                    </div>
                    <FilmPoster
                      src={heroPoster}
                      alt={heroPoster ? `${heroFilm.title} poster` : ""}
                      title={heroFilm.title}
                      priority
                      sizes="(min-width: 1024px) 380px, 90vw"
                    />
                    <div className="mt-4 flex items-end justify-between gap-4">
                      <div className="min-w-0">
                        <h2 className="font-display text-2xl leading-tight text-foreground transition-colors group-hover:text-accent-hover">
                          {heroFilm.title}
                        </h2>
                        <p className="mt-1 truncate text-xs text-secondary">
                          {heroFilm.primary_genre_name ? `${heroFilm.primary_genre_name} · ` : ""}
                          {formatRuntime(heroFilm.runtime_minutes)} · {heroFilm.filmmaker_name}
                        </p>
                      </div>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border text-secondary transition-colors group-hover:border-accent group-hover:text-foreground">
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="relative mx-auto max-w-[440px]">
                <div className="absolute -inset-3 rounded-md border border-border-subtle" aria-hidden="true" />
                <div className="relative overflow-hidden rounded-md border border-border bg-card shadow-2xl">
                  <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
                    <span className="eyebrow">The Digital Darkroom</span>
                    <span className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-muted">
                      <span className="red-dot" aria-hidden="true" /> Now open
                    </span>
                  </div>
                  <div className="relative flex gap-5 px-5 py-8 sm:px-7 sm:py-10">
                    <div className="film-perforation shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-[30px] leading-[1.08] text-foreground sm:text-[34px]">
                        A room for stories told <span className="italic text-accent-hover">outside</span> the
                        system.
                      </p>
                      <p className="mt-5 text-sm leading-relaxed text-secondary">
                        Short films, documentaries, animation and experiments — reviewed with care, presented
                        with intent, and easy to find.
                      </p>
                      <div className="mt-8 grid grid-cols-3 gap-3 border-t border-border-subtle pt-5">
                        {[
                          ["01", "Submit", "Share your film"],
                          ["02", "Review", "Moderators watch"],
                          ["03", "Screen", "Published publicly"],
                        ].map(([num, title, sub]) => (
                          <div key={num}>
                            <span className="text-[10px] tracking-[0.2em] text-accent-hover">{num}</span>
                            <p className="mt-1 text-[13px] font-medium text-foreground">{title}</p>
                            <p className="mt-0.5 text-[11px] leading-snug text-muted">{sub}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-border-subtle bg-surface/60 px-5 py-3 text-[10px] uppercase tracking-[0.2em] text-muted">
                    <span>Independent cinema archive</span>
                    <span>Est. for filmmakers</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 01 Featured selections ------------------------------------------------ */}
      <section className="container-page py-16 sm:py-20">
        <SectionHeading
          index="01 — Featured selections"
          title="Selected by the Society"
          description="Films chosen by our moderators for their craft, voice and point of view."
          action={
            <Button asChild variant="ghost" size="sm">
              <Link href="/films">
                View all films <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          }
        />
        <div className="mt-10">
          {featured.length > 0 ? (
            <FilmGrid films={featured} priorityCount={0} />
          ) : (
            <div className="grid items-center gap-8 rounded-md border border-border-subtle bg-surface/60 p-7 sm:p-10 lg:grid-cols-[1.2fr_0.8fr]">
              <div>
                <span className="eyebrow flex items-center gap-2">
                  <span className="red-dot" aria-hidden="true" /> The first selections
                </span>
                <h3 className="mt-4 font-display text-2xl leading-tight text-foreground sm:text-[28px]">
                  Featured films are chosen after review, never before.
                </h3>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-secondary">
                  When filmmakers submit work and our moderators approve and publish it, standout films are
                  featured here. No invented listings, no placeholder catalogue — only real work from the
                  community.
                </p>
                <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                  <Button asChild variant="secondary">
                    <Link href="/films">Browse the catalogue</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/submit">Submit your film</Link>
                  </Button>
                </div>
              </div>
              <div className="hidden justify-self-end lg:block" aria-hidden="true">
                <div className="relative h-48 w-48">
                  <div className="absolute inset-0 rounded-full border border-border" />
                  <div className="absolute inset-5 rounded-full border border-border" />
                  <div className="absolute inset-10 rounded-full border border-dashed border-border" />
                  <div className="absolute inset-[76px] rounded-full border border-accent/60 bg-accent/10" />
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 02 Recently added ----------------------------------------------------- */}
      <section className="border-y border-border-subtle bg-surface/40 py-16 sm:py-20">
        <div className="container-page">
          <SectionHeading
            index="02 — Recently added"
            title="New to the catalogue"
            description="The latest approved films to be published on Indie Society."
            action={
              <Button asChild variant="ghost" size="sm">
                <Link href="/films?sort=recent">
                  Explore the catalogue <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            }
          />
          <div className="mt-10">
            {recent.length > 0 ? (
              <FilmGrid films={recent.slice(0, 8)} />
            ) : (
              <div className="flex flex-col items-start gap-4 rounded-md border border-dashed border-border bg-background/50 px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-display text-xl text-foreground">The screening room is warming up.</h3>
                  <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-secondary">
                    Published films will appear here as soon as they pass review. Filmmakers can be the first
                    to take the stage.
                  </p>
                </div>
                <Button asChild variant="secondary" className="shrink-0">
                  <Link href="/submit">
                    <Clapperboard className="h-4 w-4" aria-hidden="true" /> Submit a film
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 03 Browse by genre ---------------------------------------------------- */}
      <section className="container-page py-16 sm:py-20">
        <SectionHeading
          index="03 — Browse by genre"
          title="Follow your curiosity"
          description="Every film in the catalogue is tagged by genre, from intimate drama to formal experiment."
        />
        <ul className="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border-subtle bg-border-subtle sm:grid-cols-2 lg:grid-cols-5">
          {genres.map((genre, index) => (
            <li key={genre.id} className="bg-background">
              <Link
                href={`/films?genre=${encodeURIComponent(genre.slug)}`}
                className="group flex h-full items-center justify-between gap-4 px-5 py-5 transition-colors hover:bg-card"
              >
                <span className="flex items-baseline gap-3">
                  <span className="font-mono text-[11px] tracking-wider text-accent-hover">
                    {GENRE_ICON_INDEX[genre.slug] ?? String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="font-display text-lg text-foreground transition-colors group-hover:text-accent-hover">
                    {genre.name}
                  </span>
                </span>
                <ArrowUpRight
                  className="h-4 w-4 shrink-0 text-muted transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* 04 Filmmaker spotlight ------------------------------------------------ */}
      <section className="border-t border-border-subtle py-16 sm:py-20">
        <div className="container-page">
          <SectionHeading
            index="04 — Filmmaker spotlight"
            title="The people behind the frames"
          />
          <div className="mt-10">
            {spotlight ? (
              <div className="grid min-w-0 gap-8 rounded-md border border-border-subtle bg-card p-6 sm:p-8 lg:grid-cols-[1fr_1.1fr] lg:items-center">
                <div className="min-w-0">
                  <div className="flex items-center gap-4">
                    {spotlightAvatar ? (
                      <Image
                        src={spotlightAvatar}
                        alt=""
                        width={64}
                        height={64}
                        className="h-16 w-16 rounded-full border border-border object-cover"
                      />
                    ) : (
                      <span className="flex h-16 w-16 items-center justify-center rounded-full border border-border bg-elevated font-display text-xl text-secondary">
                        {getInitials(spotlight.filmmaker.professional_name)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="eyebrow">Spotlight filmmaker</p>
                      <h3 className="mt-1 truncate font-display text-2xl text-foreground">
                        {spotlight.filmmaker.professional_name}
                      </h3>
                      <p className="truncate text-sm text-secondary">
                        @{spotlight.filmmaker.username}
                        {spotlight.filmmaker.public_location ? ` · ${spotlight.filmmaker.public_location}` : ""}
                      </p>
                    </div>
                  </div>
                  <p className="mt-5 line-clamp-4 text-sm leading-relaxed text-secondary">
                    {spotlight.filmmaker.biography}
                  </p>
                  <Button asChild variant="secondary" className="mt-6">
                    <Link href={`/filmmakers/${spotlight.filmmaker.username}`}>
                      View filmmaker profile <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
                {spotlight.films.length > 0 ? (
                  <div className="grid min-w-0 grid-cols-3 gap-3 sm:gap-4">
                    {spotlight.films.map((film) => (
                      <FilmCard key={film.id} film={film} />
                    ))}
                  </div>
                ) : (
                  <p className="rounded-sm border border-dashed border-border p-6 text-sm leading-relaxed text-muted lg:justify-self-end">
                    This filmmaker&apos;s first film is making its way through review.
                  </p>
                )}
              </div>
            ) : (
              <div className="grid gap-6 rounded-md border border-border-subtle bg-surface/60 p-7 sm:p-10 lg:grid-cols-[1.4fr_1fr] lg:items-center">
                <div>
                  <p className="eyebrow flex items-center gap-2">
                    <span className="red-dot" aria-hidden="true" /> For filmmakers
                  </p>
                  <h3 className="mt-4 font-display text-3xl leading-tight text-foreground">
                    Filmmakers, this is your room.
                  </h3>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-secondary">
                    Activate a filmmaker profile to present your work with a proper biography, links and film
                    credits. No approval is needed to join as a filmmaker — every film you submit is reviewed
                    before it appears publicly.
                  </p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row lg:flex-col lg:items-stretch">
                  <Button asChild>
                    <Link href="/dashboard/filmmaker">
                      Activate a filmmaker profile <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/filmmakers">Browse filmmakers</Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 05 Submission CTA ----------------------------------------------------- */}
      <section className="container-page pb-20">
        <div className="relative overflow-hidden rounded-md border border-border-subtle bg-card px-6 py-10 sm:px-10 sm:py-14">
          <div className="darkroom-grid pointer-events-none absolute inset-0 opacity-20" aria-hidden="true" />
          <div className="relative grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
            <div>
              <p className="eyebrow flex items-center gap-2">
                <span className="red-dot" aria-hidden="true" /> 05 — Submit your work
              </p>
              <h2 className="mt-4 font-display text-4xl leading-[1.05] text-foreground sm:text-5xl">
                Your film deserves a proper <span className="italic">screening room.</span>
              </h2>
              <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-secondary">
                Share your poster, stills, synopsis, credits and a link to where audiences can watch. Every
                submission is reviewed by a moderator before it appears publicly. You keep full ownership of
                your film; you grant Indie Society only the permission needed to present it.
              </p>
              <p className="mt-3 max-w-xl border-l-2 border-accent/60 pl-3 text-sm leading-relaxed text-secondary">
                Indie Society is dedicated to human creativity. We do not accept films or artwork containing
                AI-generated visuals.{" "}
                <Link href="/submission-guidelines#no-ai-visuals" className="text-foreground underline underline-offset-2">
                  Read the policy
                </Link>
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg">
                  <Link href="/submit">
                    Submit your film <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/submission-guidelines">Read the guidelines</Link>
                </Button>
              </div>
            </div>
            <ol className="space-y-4 border-l border-border-subtle pl-6">
              {[
                ["Build your submission", "Film details, credits, poster, stills and viewing links — save a draft whenever you need."],
                ["Moderator review", "A person reviews every submission for accuracy, rights and presentation before anything is public."],
                ["Published to the catalogue", "Approved films are published by the moderation team and appear in discovery, search and genre browsing."],
              ].map(([title, body], index) => (
                <li key={title} className="relative">
                  <span className="absolute -left-[31px] flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card font-mono text-[10px] text-accent-hover">
                    {index + 1}
                  </span>
                  <h3 className="text-sm font-medium text-foreground">{title}</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-secondary">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </>
  );
}

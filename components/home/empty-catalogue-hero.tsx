import Link from "next/link";
import { ArrowRight, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HumanCreatedFilmBadge } from "@/components/films/trust-badges";

/**
 * Compact cinematic fallback for an empty catalogue. Original CSS typography
 * only — no fake films, posters, ratings or nonfunctional Watch buttons.
 */
export function EmptyCatalogueHero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden border-b border-border-subtle">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_80%_10%,rgba(212,175,55,0.12),transparent_55%)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-elevated via-background to-background"
        aria-hidden="true"
      />
      <div className="relative mx-auto w-full max-w-[1800px] px-4 py-14 sm:px-6 sm:py-20 lg:px-10 lg:py-24">
        <div className="max-w-2xl animate-fade-up">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-xs border border-accent/45 bg-background/70 px-2.5 py-1 text-[10px] font-medium uppercase leading-4 tracking-[0.18em] text-accent-hover">
              <span className="accent-dot" aria-hidden="true" />
              Independent film, considered
            </span>
            <HumanCreatedFilmBadge />
          </div>

          <h1
            id="hero-title"
            className="display-title mt-5 text-[clamp(2.2rem,5vw,4rem)] text-foreground"
          >
            A screening room for stories{" "}
            <span className="italic text-accent-hover">outside</span> the mainstream.
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-secondary sm:text-base">
            Independent films, chosen by people, not feeds. Every published film is reviewed by hand
            and presented with real artwork — never invented ratings or placeholder listings.
          </p>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            <Button asChild size="md" className="h-11 px-5">
              <Link href="/films">
                Explore the catalogue <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="md" variant="outline" className="h-11 px-5">
              <Link href="/filmmakers">
                <Users className="h-4 w-4" aria-hidden="true" />
                Meet the filmmakers
              </Link>
            </Button>
          </div>

          <p className="mt-4 text-xs text-muted">
            <Link
              href="/submission-guidelines"
              className="inline-flex items-center gap-1.5 rounded-sm text-secondary underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-offset-4"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Filmmaker? See how human review and submissions work
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

import Link from "next/link";
import { ArrowRight, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NoAiVisualsBadge } from "@/components/films/trust-badges";

/**
 * Audience-first empty-catalogue hero. Uses original typography, CSS and SVG
 * only — no fake films, posters, ratings or nonfunctional Watch buttons.
 */
export function EmptyCatalogueHero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden border-b border-border-subtle">
      <div className="darkroom-grid pointer-events-none absolute inset-0 opacity-25" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -right-40 top-[-180px] h-[560px] w-[560px] rounded-full bg-accent/[0.07] blur-3xl"
        aria-hidden="true"
      />
      <div className="relative mx-auto grid w-full max-w-[1600px] items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.06fr_0.94fr] lg:gap-16 lg:px-8 lg:py-20">
        <div className="min-w-0 animate-fade-up">
          <div className="mb-6 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-xs border border-accent/45 bg-background/70 px-2.5 py-1 text-[10px] font-medium uppercase leading-4 tracking-[0.18em] text-accent-hover">
              <span className="accent-dot" aria-hidden="true" />
              Independent film, considered
            </span>
            <NoAiVisualsBadge />
          </div>

          <h1
            id="hero-title"
            className="display-title text-[clamp(2.45rem,6.2vw,4.8rem)] text-foreground"
          >
            A screening room for stories{" "}
            <span className="italic text-accent-hover">outside</span> the mainstream.
          </h1>
          <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-secondary sm:text-lg">
            Discover independent films chosen by people, not feeds — and meet the filmmakers behind them.
            Every published film is reviewed by hand and presented with real artwork, never invented
            ratings or placeholder listings.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link href="/films">
                Explore the catalogue <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/filmmakers">
                <Users className="h-4 w-4" aria-hidden="true" />
                Meet the filmmakers
              </Link>
            </Button>
          </div>

          <p className="mt-5 text-xs text-muted">
            <Link
              href="/submission-guidelines"
              className="inline-flex items-center gap-1.5 rounded-sm text-secondary underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-offset-4"
            >
              Filmmaker? See how submissions and review work
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </p>

          <dl className="mt-9 grid max-w-xl grid-cols-1 gap-5 border-t border-border-subtle pt-6 sm:grid-cols-3">
            {[
              { k: "Human-reviewed", v: "Every published film is watched and approved by a person." },
              { k: "Real artwork only", v: "No AI-generated visuals or synthetic film assets." },
              { k: "Audience-first", v: "Built for discovering and watching independent work." },
            ].map((item) => (
              <div key={item.k}>
                <dt className="text-[10px] uppercase tracking-[0.18em] text-accent-hover">{item.k}</dt>
                <dd className="mt-2 text-[13px] leading-snug text-secondary">{item.v}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Original branded film-frame composition (CSS/SVG, no fake film art) */}
        <div className="relative mx-auto w-full max-w-[360px] animate-fade-up [animation-delay:120ms]">
          <div className="absolute -inset-3 rounded-md border border-accent/20" aria-hidden="true" />
          <div className="absolute -left-5 -top-5 h-16 w-16 border-l border-t border-accent/50" aria-hidden="true" />
          <div className="absolute -bottom-5 -right-5 h-16 w-16 border-b border-r border-accent/35" aria-hidden="true" />
          <div className="relative aspect-[4/5] overflow-hidden rounded-md border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
              <span className="text-[9px] font-medium uppercase tracking-[0.2em] text-secondary">
                The Digital Darkroom
              </span>
              <span className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.18em] text-muted">
                <span className="accent-dot" aria-hidden="true" /> Screening room
              </span>
            </div>
            <div className="relative flex h-[calc(100%-45px)]">
              <div className="film-perforation my-5 ml-4 shrink-0" aria-hidden="true" />
              <div className="relative flex flex-1 items-center justify-center overflow-hidden px-4">
                <div className="darkroom-grid absolute inset-0 opacity-60" aria-hidden="true" />
                <svg
                  viewBox="0 0 240 260"
                  className="relative h-auto w-[88%] max-w-[250px] text-accent"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle cx="120" cy="110" r="76" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1" />
                  <circle
                    cx="120"
                    cy="110"
                    r="56"
                    stroke="currentColor"
                    strokeOpacity="0.45"
                    strokeWidth="1"
                    strokeDasharray="2 7"
                  />
                  <circle cx="120" cy="110" r="34" stroke="currentColor" strokeOpacity="0.9" strokeWidth="1.5" />
                  <circle cx="120" cy="110" r="7" fill="currentColor" />
                  <path
                    d="M120 24v32M120 164v26M34 110h30M176 110h30"
                    stroke="currentColor"
                    strokeOpacity="0.55"
                    strokeWidth="1"
                  />
                  <rect x="34" y="204" width="172" height="1" fill="currentColor" fillOpacity="0.3" />
                  <rect x="34" y="218" width="112" height="5" rx="1" fill="currentColor" fillOpacity="0.4" />
                  <rect x="34" y="230" width="74" height="4" rx="1" fill="currentColor" fillOpacity="0.22" />
                </svg>
              </div>
            </div>
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-border-subtle bg-surface/80 px-4 py-3 text-[9px] uppercase tracking-[0.18em] text-muted backdrop-blur-sm">
              <span>Independent cinema archive</span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3 w-3 text-accent-hover" aria-hidden="true" />
                Human-selected
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

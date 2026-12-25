import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, HeartHandshake } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Verified existing Indie Society Ko-fi page. Never replace with a new account. */
export const KOFI_SUPPORT_URL = "https://ko-fi.com/cenji";

export const metadata: Metadata = {
  title: "Support",
  description:
    "Optional support for Indie Society through the existing Ko-fi page. Films, filmmaker profiles and submissions stay free for everyone.",
  alternates: { canonical: "/support" },
};

export default function SupportPage() {
  return (
    <div className="container-page max-w-3xl py-12 sm:py-16">
      <header>
        <div className="mb-4 flex items-center gap-3">
          <span className="accent-dot" aria-hidden="true" />
          <span className="eyebrow">Support Indie Society</span>
        </div>
        <h1 className="display-title text-[clamp(2.2rem,5vw,3.6rem)] text-foreground">
          Support Independent Film
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-secondary sm:text-base">
          Indie Society is a free platform for independent filmmakers to share their work and for audiences
          to discover new films. Your support helps cover hosting costs, maintain the website, and keep the
          platform free for everyone.
        </p>
      </header>

      <section
        aria-labelledby="support-card-heading"
        className="mt-8 rounded-lg border border-accent/35 bg-card p-6 shadow-2xl sm:p-8"
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-accent/35 bg-accent/10 text-accent-hover">
            <HeartHandshake className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="support-card-heading" className="font-display text-2xl leading-tight text-foreground">
              Keep the screening room open
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-secondary">
              Supporting Indie Society is completely optional. All films, filmmaker profiles, and submissions
              remain free.
            </p>
          </div>
        </div>

        <div className="mt-6">
          <Button asChild size="lg" className="w-full sm:w-auto">
            <a href={KOFI_SUPPORT_URL} target="_blank" rel="noopener noreferrer">
              Support Indie Society
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">(opens Ko-fi in a new tab)</span>
            </a>
          </Button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          Opens the existing Ko-fi page at{" "}
          <span className="break-all text-secondary">ko-fi.com/cenji</span> in a new tab. Contributions are
          handled entirely by Ko-fi; Indie Society never sees or stores your payment details.
        </p>
      </section>

      <div className="prose-editorial mt-9">
        <h2>What support covers</h2>
        <p>
          Indie Society is a small, independent project. Hosting, storage, email delivery and routine
          maintenance are paid for by the operator. Optional contributions through Ko-fi help offset those
          running costs so the catalogue can keep growing without paywalls, advertising or paid tiers.
        </p>

        <h2>What stays free</h2>
        <ul>
          <li>Browsing and watching published films and series.</li>
          <li>Filmmaker profiles and the filmmaker directory.</li>
          <li>Creating an account, saving a watchlist and rating films.</li>
          <li>Submitting a film or series for human review.</li>
        </ul>

        <h2>No account, no obligation</h2>
        <p>
          You do not need an Indie Society account to support the platform, and supporting never unlocks
          extra films or features. If you would rather not contribute, that is completely fine — watching,
          sharing and telling filmmakers what you thought of their work helps just as much. Questions about
          support can be sent through the <Link href="/contact">contact page</Link> or the{" "}
          <Link href="/feedback">feedback page</Link>.
        </p>
      </div>
    </div>
  );
}

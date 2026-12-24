import type { Metadata } from "next";
import { LegalPage } from "@/components/shared/legal-page";
import {
  YOUTUBE_AGREEMENT_SHA256,
  YOUTUBE_AGREEMENT_TEXT,
  YOUTUBE_AGREEMENT_TITLE,
  YOUTUBE_AGREEMENT_VERSION,
} from "@/lib/policy/youtube-distribution";

export const metadata: Metadata = {
  title: YOUTUBE_AGREEMENT_TITLE,
  description: "The mandatory Indie Society YouTube Distribution Agreement for creator-submitted films and episodes.",
  alternates: { canonical: "/youtube-distribution-agreement" },
};

export default function YoutubeDistributionAgreementPage() {
  return (
    <LegalPage
      eyebrow="Distribution agreement"
      title={YOUTUBE_AGREEMENT_TITLE}
      description={`Version ${YOUTUBE_AGREEMENT_VERSION}. Required for new creator film and episode submissions.`}
      updated="24 December 2026"
      draftNotice={false}
    >
      <div className="rounded-md border border-accent/30 bg-card p-5 text-sm leading-relaxed text-secondary">
        <strong className="font-medium text-foreground">Legal review required.</strong> This agreement is an
        operational authorization record. It is flagged for review by a qualified attorney before Indie Society
        distributes third-party works on YouTube. It records the creator&apos;s consent and declarations; it is
        not independent verification of every third-party right and is not legal advice.
      </div>
      <p className="mt-6 text-xs text-muted">
        Version: <span className="font-mono text-foreground">{YOUTUBE_AGREEMENT_VERSION}</span> · SHA-256:{" "}
        <span className="break-all font-mono text-foreground">{YOUTUBE_AGREEMENT_SHA256}</span>
      </p>
      <div className="mt-6 whitespace-pre-line break-words text-[15px] leading-relaxed text-foreground/90">
        {YOUTUBE_AGREEMENT_TEXT}
      </div>
    </LegalPage>
  );
}

import { Alert } from "@/components/ui/misc";

export function LegalPage({
  eyebrow,
  title,
  description,
  updated = "23 December 2026",
  draftNotice = true,
  children,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  updated?: string;
  draftNotice?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="container-page max-w-3xl py-12 sm:py-16">
      <header>
        <div className="mb-4 flex items-center gap-3">
          <span className="accent-dot" aria-hidden="true" />
          <span className="eyebrow">{eyebrow}</span>
        </div>
        <h1 className="display-title text-[clamp(2.2rem,5vw,3.6rem)] text-foreground">{title}</h1>
        {description ? (
          <p className="mt-4 text-[15px] leading-relaxed text-secondary sm:text-base">{description}</p>
        ) : null}
        <p className="mt-3 text-xs text-muted">Last updated: {updated}</p>
        {draftNotice ? (
          <Alert tone="warning" className="mt-6">
            <strong className="font-medium">Draft for launch.</strong> This page describes how Phase 1 of Indie
            Society actually operates today. It is not legal advice and requires review by a qualified legal
            professional before public launch. Operator-specific details (legal entity, address and formal
            notices) still need to be completed by the site owner.
          </Alert>
        ) : null}
      </header>
      <div className="prose-editorial mt-9">{children}</div>
    </div>
  );
}

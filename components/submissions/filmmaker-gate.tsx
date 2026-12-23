import Link from "next/link";
import { Clapperboard } from "lucide-react";
import { Button } from "@/components/ui/button";

export function FilmmakerGate() {
  return (
    <div className="rounded-md border border-border-subtle bg-card p-6 sm:p-10">
      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-elevated">
        <Clapperboard className="h-5 w-5 text-accent-hover" aria-hidden="true" />
      </span>
      <p className="eyebrow mt-5">Filmmakers only</p>
      <h1 className="mt-2 max-w-xl font-display text-3xl leading-tight text-foreground">
        Activate your filmmaker profile to submit a film.
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-secondary">
        Submissions are open to filmmaker accounts. It takes about a minute to set up your filmmaker profile —
        no administrator approval is needed. Once activated, you can build a submission, upload artwork and
        save drafts. Every film is still reviewed by a moderator before it appears publicly.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Button asChild size="lg">
          <Link href="/dashboard/filmmaker">Set up filmmaker profile</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/submission-guidelines">Read submission guidelines</Link>
        </Button>
      </div>
    </div>
  );
}

"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function FilmsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Film catalogue error:", error);
  }, [error]);

  return (
    <div className="container-page flex flex-col items-center justify-center py-24 text-center">
      <span className="eyebrow flex items-center gap-2">
        <span className="accent-dot" aria-hidden="true" /> Projection interrupted
      </span>
      <h1 className="mt-4 max-w-xl font-display text-3xl leading-tight text-foreground sm:text-4xl">
        We couldn&apos;t load the catalogue right now.
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-secondary">
        Something went wrong while talking to the archive. Try again in a moment — your search filters are
        safe in the address bar.
      </p>
      <div className="mt-7 flex flex-col gap-3 sm:flex-row">
        <Button onClick={reset}>Try again</Button>
        <Button asChild variant="outline">
          <Link href="/">Return home</Link>
        </Button>
      </div>
    </div>
  );
}

"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    try {
      void fetch("/api/client-errors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: error.message || "Application error",
          digest: error.digest,
          path: window.location.pathname,
        }),
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      // Error reporting is best-effort only.
    }
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 text-center">
      <p className="eyebrow flex items-center gap-2">
        <span className="accent-dot" aria-hidden="true" /> Unexpected interruption
      </p>
      <h1 className="display-title mt-4 max-w-2xl text-[clamp(2.2rem,5vw,3.6rem)] text-foreground">
        Something went wrong on our side.
      </h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-secondary">
        The page could not be completed. Nothing you saved has been lost — try again, or head back to the
        catalogue.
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

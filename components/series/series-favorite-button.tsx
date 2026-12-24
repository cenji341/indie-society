"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toggleSeriesFavoriteAction } from "@/lib/actions/community";
import { cn } from "@/lib/utils/cn";

export function SeriesFavoriteButton({
  seriesId,
  slug,
  initialSaved,
  isAuthenticated,
  loginHref,
  compact = false,
  className,
}: {
  seriesId: string;
  slug: string;
  initialSaved: boolean;
  isAuthenticated: boolean;
  loginHref: string;
  compact?: boolean;
  className?: string;
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  if (!isAuthenticated) {
    return (
      <Button asChild variant="outline" size={compact ? "sm" : "md"} className={className}>
        <Link href={loginHref} aria-label="Sign in to save this series to your watchlist">
          <Star className="h-4 w-4" aria-hidden="true" />
          {compact ? "Save" : "Save series to watchlist"}
        </Link>
      </Button>
    );
  }

  const toggle = () => {
    setError(null);
    startTransition(async () => {
      const result = await toggleSeriesFavoriteAction(seriesId, slug, !saved);
      if (result.requiresAuth) {
        router.push(loginHref);
        return;
      }
      if (!result.ok) {
        setError(result.error ?? "Something went wrong. Please try again.");
        return;
      }
      setSaved(Boolean(result.saved));
      router.refresh();
    });
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Button type="button" variant={saved ? "secondary" : "outline"} size={compact ? "sm" : "md"} onClick={toggle} disabled={pending} aria-pressed={saved} aria-label={saved ? "Remove series from watchlist" : "Save series to watchlist"}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Star className={cn("h-4 w-4", saved && "fill-accent text-accent")} aria-hidden="true" />}
        {compact ? (saved ? "Saved" : "Save") : saved ? "Series in your watchlist" : "Save series to watchlist"}
      </Button>
      {error ? <p role="alert" className="text-xs text-accent-hover">{error}</p> : null}
    </div>
  );
}

"use client";

import {
  useRef,
  useState,
  useTransition,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RatingDisplay } from "@/components/ratings/rating-display";
import { removeRatingAction, setRatingAction } from "@/lib/actions/ratings";
import {
  RATING_VALUES,
  formatRatingAverage,
  normalizeRatingScore,
  normalizeRatingSummary,
  type RatingTargetType,
} from "@/lib/validation/ratings";
import { cn } from "@/lib/utils/cn";

export interface RatingControlProps {
  targetType: RatingTargetType;
  targetId: string;
  slug: string;
  initialAverage: number | null;
  initialCount: number;
  initialUserRating: number | null;
  isAuthenticated: boolean;
  loginHref: string;
  className?: string;
}

/**
 * Large interactive detail-page rating control.
 * - Selection in 0.5 increments from 0 to 5, including an explicit zero option.
 * - Hover and focus preview the star fill; arrow keys move between radio values.
 * - Signed-out visitors see the aggregate and a sign-in prompt that returns to
 *   this exact film or series page.
 */
export function RatingControl({
  targetType,
  targetId,
  slug,
  initialAverage,
  initialCount,
  initialUserRating,
  isAuthenticated,
  loginHref,
  className,
}: RatingControlProps) {
  const router = useRouter();
  const initialSummary = normalizeRatingSummary(initialAverage, initialCount);
  const [average, setAverage] = useState<number | null>(initialSummary.average);
  const [count, setCount] = useState(initialSummary.count);
  const [saved, setSaved] = useState<number | null>(normalizeRatingScore(initialUserRating));
  const [selected, setSelected] = useState<number | null>(normalizeRatingScore(initialUserRating));
  const [hover, setHover] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [pending, startTransition] = useTransition();
  const buttonRefs = useRef(new Map<number, HTMLButtonElement>());

  if (!isAuthenticated) {
    return (
      <div className={cn("space-y-3", className)}>
        <RatingDisplay average={average} count={count} variant="detail" />
        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline" size="sm">
            <Link href={loginHref}>Sign in to rate</Link>
          </Button>
          <span className="text-xs text-muted">
            Ratings are open to signed-in members. Averages and counts are public.
          </span>
        </div>
      </div>
    );
  }

  const displayValue = hover ?? selected ?? 0;
  const tabbableValue = selected ?? 0;
  const dirty = selected !== null && selected !== saved;
  const disabled = pending || busy !== null;
  const noun = targetType === "film" ? "film" : "series";

  let selectionText: string;
  if (hover !== null && hover !== selected) {
    selectionText = `Preview ${formatRatingAverage(hover)} / 5`;
  } else if (selected !== null && saved !== null && selected !== saved) {
    selectionText = `New rating ${formatRatingAverage(selected)} / 5 (currently ${formatRatingAverage(saved)} / 5)`;
  } else if (selected !== null) {
    selectionText = `Your rating ${formatRatingAverage(selected)} / 5`;
  } else {
    selectionText = "No rating selected yet";
  }

  const registerButton = (value: number, element: HTMLButtonElement | null) => {
    if (element) buttonRefs.current.set(value, element);
    else buttonRefs.current.delete(value);
  };

  const choose = (value: number) => {
    if (disabled) return;
    setSelected(value);
    setHover(value);
    setError(null);
    setStatus(null);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: number) => {
    const currentIndex = RATING_VALUES.indexOf(current);
    if (currentIndex < 0) return;
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      nextIndex = Math.min(RATING_VALUES.length - 1, currentIndex + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      nextIndex = Math.max(0, currentIndex - 1);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = RATING_VALUES.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const nextValue = RATING_VALUES[nextIndex];
    if (nextValue === current) return;
    if (disabled) return;
    setSelected(nextValue);
    setHover(nextValue);
    setError(null);
    setStatus(null);
    buttonRefs.current.get(nextValue)?.focus();
  };

  const handleGroupBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setHover(null);
    }
  };

  const submit = () => {
    if (selected === null || disabled) return;
    const score = selected;
    setError(null);
    setStatus(null);
    startTransition(async () => {
      setBusy("save");
      try {
        const result = await setRatingAction({ targetType, targetId, slug, score });
        if (result.requiresAuth) {
          router.push(loginHref);
          return;
        }
        if (!result.ok) {
          setError(result.error ?? "We couldn't save your rating right now. Please try again.");
          return;
        }
        const nextSaved = typeof result.score === "number" ? result.score : score;
        setSaved(nextSaved);
        setSelected(nextSaved);
        setHover(null);
        setAverage(result.average ?? null);
        setCount(result.count ?? 0);
        setStatus(saved === null ? "Rating submitted." : "Rating updated.");
        router.refresh();
      } catch {
        setError("We couldn't save your rating right now. Please try again.");
      } finally {
        setBusy(null);
      }
    });
  };

  const remove = () => {
    if (disabled) return;
    setError(null);
    setStatus(null);
    startTransition(async () => {
      setBusy("remove");
      try {
        const result = await removeRatingAction({ targetType, targetId, slug });
        if (result.requiresAuth) {
          router.push(loginHref);
          return;
        }
        if (!result.ok) {
          setError(result.error ?? "We couldn't remove your rating right now. Please try again.");
          return;
        }
        setSaved(null);
        setSelected(null);
        setHover(null);
        setAverage(result.average ?? null);
        setCount(result.count ?? 0);
        setStatus("Rating removed.");
        router.refresh();
      } catch {
        setError("We couldn't remove your rating right now. Please try again.");
      } finally {
        setBusy(null);
      }
    });
  };

  return (
    <div className={cn("space-y-4", className)}>
      <RatingDisplay average={average} count={count} variant="detail" />

      <div className="rounded-md border border-border-subtle bg-surface/60 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div
            role="radiogroup"
            aria-label={`Rate this ${noun}`}
            className="inline-flex items-center gap-2"
            onMouseLeave={() => setHover(null)}
            onBlur={handleGroupBlur}
          >
            <button
              ref={(element) => registerButton(0, element)}
              type="button"
              role="radio"
              aria-checked={selected === 0}
              aria-label="Rate 0 out of 5 (zero stars)"
              title="Rate 0 stars"
              tabIndex={tabbableValue === 0 ? 0 : -1}
              disabled={disabled}
              onClick={() => choose(0)}
              onMouseEnter={() => setHover(0)}
              onFocus={() => setHover(0)}
              onKeyDown={(event) => handleKeyDown(event, 0)}
              className={cn(
                "inline-flex h-10 min-w-10 shrink-0 items-center justify-center rounded-sm border px-2 text-xs font-medium tabular-nums transition-colors focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
                selected === 0
                  ? "border-accent bg-accent/15 text-accent-hover"
                  : "border-border bg-card text-secondary hover:border-accent/50 hover:text-foreground",
              )}
            >
              0
            </button>

            <div className="inline-flex items-center gap-0.5">
              {Array.from({ length: 5 }).map((_, starIndex) => {
                const fill = Math.min(1, Math.max(0, displayValue - starIndex));
                const leftValue = starIndex + 0.5;
                const rightValue = starIndex + 1;
                return (
                  <span
                    key={starIndex}
                    className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center"
                  >
                    <Star
                      className="h-10 w-10 text-muted/55"
                      strokeWidth={1.25}
                      fill="none"
                      aria-hidden="true"
                    />
                    {fill > 0 ? (
                      <span
                        className="pointer-events-none absolute inset-y-0 left-0 flex items-center overflow-hidden"
                        style={{ width: `${fill * 100}%` }}
                        aria-hidden="true"
                      >
                        <Star
                          className="h-10 w-10 shrink-0 text-accent"
                          strokeWidth={1.25}
                          fill="currentColor"
                        />
                      </span>
                    ) : null}
                    <button
                      ref={(element) => registerButton(leftValue, element)}
                      type="button"
                      role="radio"
                      aria-checked={selected === leftValue}
                      aria-label={`Rate ${formatRatingAverage(leftValue)} out of 5`}
                      tabIndex={tabbableValue === leftValue ? 0 : -1}
                      disabled={disabled}
                      onClick={() => choose(leftValue)}
                      onMouseEnter={() => setHover(leftValue)}
                      onFocus={() => setHover(leftValue)}
                      onKeyDown={(event) => handleKeyDown(event, leftValue)}
                      className="absolute inset-y-0 left-0 z-10 w-1/2 cursor-pointer rounded-xs focus-visible:outline-offset-[-4px] disabled:cursor-not-allowed"
                    />
                    <button
                      ref={(element) => registerButton(rightValue, element)}
                      type="button"
                      role="radio"
                      aria-checked={selected === rightValue}
                      aria-label={`Rate ${formatRatingAverage(rightValue)} out of 5`}
                      tabIndex={tabbableValue === rightValue ? 0 : -1}
                      disabled={disabled}
                      onClick={() => choose(rightValue)}
                      onMouseEnter={() => setHover(rightValue)}
                      onFocus={() => setHover(rightValue)}
                      onKeyDown={(event) => handleKeyDown(event, rightValue)}
                      className="absolute inset-y-0 left-1/2 z-10 w-1/2 cursor-pointer rounded-xs focus-visible:outline-offset-[-4px] disabled:cursor-not-allowed"
                    />
                  </span>
                );
              })}
            </div>
          </div>

          <p className="text-xs text-muted" data-rating-selection>
            {selectionText}
          </p>
        </div>

        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          Half-star steps from 0.5 to 5, or choose 0 for zero stars.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {dirty ? (
            <Button type="button" size="sm" onClick={submit} disabled={disabled}>
              {busy === "save" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              )}
              {saved === null ? "Submit rating" : "Update rating"}
            </Button>
          ) : null}
          {saved !== null ? (
            <Button type="button" variant="outline" size="sm" onClick={remove} disabled={disabled}>
              {busy === "remove" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Remove rating
            </Button>
          ) : null}
          {!dirty && saved === null ? (
            <span className="text-xs text-muted">Select a rating to submit.</span>
          ) : null}
        </div>

        {status ? (
          <p role="status" className="mt-2 text-xs text-accent-hover">
            {status}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-2 text-xs text-accent-hover">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

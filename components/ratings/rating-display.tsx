import type { CSSProperties } from "react";
import { cn } from "@/lib/utils/cn";
import {
  formatRatingAverage,
  formatRatingCount,
  normalizeRatingSummary,
} from "@/lib/validation/ratings";

const STAR_PIXELS = {
  xs: 10,
  sm: 14,
  md: 16,
  lg: 20,
} as const;

export type StarRatingSize = keyof typeof STAR_PIXELS;

const STAR_MASK_IMAGE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23000' d='M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3 6.2 20.4l1.1-6.5L2.6 9.3l6.5-.9L12 2.5z'/%3E%3C/svg%3E\")";

/**
 * Read-only five-star display with fractional fill (for example 4.7 fills the
 * fifth star to 70%). Implemented as a single CSS-masked gradient element so
 * catalogue pages stay lightweight. Purely decorative; callers provide the
 * accessible label.
 */
export function StarRating({
  value,
  size = "sm",
  className,
}: {
  value: number;
  size?: StarRatingSize;
  className?: string;
}) {
  const numeric = Number(value);
  const clamped = Number.isFinite(numeric) ? Math.min(5, Math.max(0, numeric)) : 0;
  const pixels = STAR_PIXELS[size];
  const fillPercent = (clamped / 5) * 100;
  const fillPercentText = `${fillPercent.toFixed(2)}%`;
  const mutedStar = "rgba(143, 140, 132, 0.38)";
  const style: CSSProperties = {
    width: `${pixels * 5}px`,
    height: `${pixels}px`,
    WebkitMaskImage: STAR_MASK_IMAGE,
    maskImage: STAR_MASK_IMAGE,
    WebkitMaskRepeat: "repeat-x",
    maskRepeat: "repeat-x",
    WebkitMaskSize: "20% 100%",
    maskSize: "20% 100%",
    WebkitMaskPosition: "left center",
    maskPosition: "left center",
    backgroundImage: `linear-gradient(to right, var(--gold, #D4AF37) 0%, var(--gold, #D4AF37) ${fillPercentText}, ${mutedStar} ${fillPercentText}, ${mutedStar} 100%)`,
  };

  return (
    <span
      aria-hidden="true"
      className={cn("inline-block shrink-0", className)}
      style={style}
      data-rating-star
      data-rating-fill={clamped.toFixed(2)}
      data-rating-fill-percent={fillPercent.toFixed(2)}
    />
  );
}

/**
 * Public aggregate rating. Shows "Not yet rated" when no ratings exist, and
 * "0.0 / 5" when members have explicitly submitted zero ratings.
 */
export function RatingDisplay({
  average,
  count,
  variant = "compact",
  className,
}: {
  average: number | null | undefined;
  count: number | null | undefined;
  variant?: "compact" | "detail";
  className?: string;
}) {
  const summary = normalizeRatingSummary(average, count);
  const rated = summary.count > 0;
  const averageText = formatRatingAverage(summary.average);
  const label = rated
    ? `Rated ${averageText} out of 5 from ${formatRatingCount(summary.count)}`
    : "Not yet rated";

  if (variant === "compact") {
    return (
      <span
        className={cn("inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle", className)}
        role="img"
        aria-label={label}
        data-rating-state={rated ? "rated" : "empty"}
      >
        <StarRating value={summary.average ?? 0} size="xs" />
        {rated ? (
          <span
            className="inline-flex items-baseline gap-1 whitespace-nowrap text-[10.5px] leading-4"
            aria-hidden="true"
          >
            <span className="font-medium tabular-nums text-foreground/90">{averageText}</span>
            <span className="text-muted">({summary.count})</span>
          </span>
        ) : (
          <span className="truncate text-[10px] leading-4 text-muted" aria-hidden="true">
            Not yet rated
          </span>
        )}
      </span>
    );
  }

  return (
    <div
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}
      role="img"
      aria-label={label}
      data-rating-state={rated ? "rated" : "empty"}
    >
      <StarRating value={summary.average ?? 0} size="lg" />
      {rated ? (
        <span
          className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
          aria-hidden="true"
        >
          <span className="font-display text-2xl leading-none text-foreground">
            <span className="tabular-nums">{averageText}</span>{" "}
            <span className="font-sans text-sm font-normal text-secondary">/ 5</span>
          </span>
          <span className="text-xs text-muted">{formatRatingCount(summary.count)}</span>
        </span>
      ) : (
        <span
          className="font-display text-[17px] leading-tight text-secondary"
          aria-hidden="true"
        >
          Not yet rated
        </span>
      )}
    </div>
  );
}

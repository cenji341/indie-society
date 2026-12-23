import { BookOpen, ShieldCheck, Star } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/** Truthful editorial badge for films selected by the moderation team for featuring. */
export function OfficialSelectionBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xs border border-accent/45 bg-background/80 px-2.5 py-1 text-[10px] font-medium uppercase leading-4 tracking-[0.18em] text-accent-hover backdrop-blur-sm",
        className,
      )}
    >
      <Star className="h-3 w-3 fill-current" aria-hidden="true" />
      Official Selection
    </span>
  );
}

/**
 * Shown only for published films: every published film has passed human
 * review under the Human-Created Film Policy (v2026-12-23.2). AI may be used
 * as a minor supporting tool; primarily/substantially AI-generated films are
 * not accepted.
 */
export function HumanCreatedFilmBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xs border border-border bg-background/70 px-2.5 py-1 text-[10px] font-medium uppercase leading-4 tracking-[0.16em] text-foreground backdrop-blur-sm",
        className,
      )}
    >
      <ShieldCheck className="h-3 w-3 text-accent-hover" aria-hidden="true" />
      Human-Created Film
    </span>
  );
}

/** @deprecated Use HumanCreatedFilmBadge (kept for compatibility). */
export const NoAiVisualsBadge = HumanCreatedFilmBadge;

/**
 * Labels a film that Indie Society imported under an open license rather than
 * receiving it as a filmmaker submission.
 */
export function CuratedFilmBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xs border border-border bg-background/80 px-2.5 py-1 text-[10px] font-medium uppercase leading-4 tracking-[0.16em] text-foreground backdrop-blur-sm",
        className,
      )}
    >
      <BookOpen className="h-3 w-3 text-accent-hover" aria-hidden="true" />
      Curated Open-Licensed Film
    </span>
  );
}

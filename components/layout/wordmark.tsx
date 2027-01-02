import Link from "next/link";
import { cn } from "@/lib/utils/cn";

/** Original minimal Indie Society mark: a film frame with a single gold cue dot. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("h-7 w-7 shrink-0", className)}
    >
      <rect x="2.25" y="2.25" width="23.5" height="23.5" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8.25 2.5V25.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="4.2" y="6" width="1.6" height="2.6" rx="0.4" fill="currentColor" />
      <rect x="4.2" y="12.7" width="1.6" height="2.6" rx="0.4" fill="currentColor" />
      <rect x="4.2" y="19.4" width="1.6" height="2.6" rx="0.4" fill="currentColor" />
      <circle cx="17.5" cy="14" r="3.1" fill="#D4AF37" />
    </svg>
  );
}

export function Wordmark({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex shrink-0 items-center gap-2.5 rounded-sm text-foreground transition-opacity hover:opacity-90",
        className,
      )}
      aria-label="Indie Society home"
    >
      <BrandMark className="h-[26px] w-[26px] text-foreground" />
      <span className="whitespace-nowrap font-display text-[22px] leading-none tracking-[-0.02em]">
        Indie <span className="italic">Society</span>
      </span>
    </Link>
  );
}

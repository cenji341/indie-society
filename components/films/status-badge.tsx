import { cn } from "@/lib/utils/cn";
import { moderationStatusLabel, publicationStatusLabel, statusTone } from "@/lib/permissions/status";

export function ModerationBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-xs border px-2 py-0.5 text-[11px] font-medium leading-5",
        statusTone(status),
        className,
      )}
    >
      {moderationStatusLabel(status)}
    </span>
  );
}

export function PublicationBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-xs border px-2 py-0.5 text-[11px] font-medium leading-5",
        statusTone(status),
        className,
      )}
    >
      {status === "published" ? <span className="accent-dot" aria-hidden="true" /> : null}
      {publicationStatusLabel(status)}
    </span>
  );
}

export function ContentLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-foreground">
      {children}
    </span>
  );
}

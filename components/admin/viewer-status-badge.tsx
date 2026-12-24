import { cn } from "@/lib/utils/cn";
import { VIEWER_STATUS_LABELS, type ViewerAccountStatus } from "@/lib/validation/viewers";

const TONES: Record<ViewerAccountStatus, string> = {
  active: "border-success/45 bg-success/10 text-success",
  unverified: "border-info/45 bg-info/10 text-info",
  suspended: "border-warning/45 bg-warning/10 text-warning",
};

export function ViewerStatusBadge({
  status,
  className,
}: {
  status: ViewerAccountStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-xs border px-2 py-0.5 text-[11px] font-medium leading-5",
        TONES[status],
        className,
      )}
    >
      {VIEWER_STATUS_LABELS[status]}
    </span>
  );
}

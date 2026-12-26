import { Skeleton } from "@/components/ui/misc";

export default function AnalyticsLoading() {
  return <div role="status" className="space-y-6"><p className="text-sm text-secondary">Loading traffic analytics…</p><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-72" /></div>;
}

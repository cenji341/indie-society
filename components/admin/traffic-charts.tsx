"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/misc";
import type { TrafficBucket, TrafficItem } from "@/lib/analytics/traffic";

const format = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });
const count = (value: number) => value.toLocaleString("en-US");

export function RefreshTraffic() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <button type="button" disabled={pending} onClick={() => startTransition(() => router.refresh())}
    className="rounded-sm border border-border px-3 py-2 text-sm text-foreground hover:bg-elevated disabled:opacity-60">
    {pending ? "Refreshing…" : "Refresh data"}
  </button>;
}

export function TrafficChart({ buckets }: { buckets: TrafficBucket[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const active = buckets[selected ?? buckets.length - 1] ?? buckets.at(-1);
  const max = Math.max(1, ...buckets.map((bucket) => bucket.count));
  if (!active) return <Card className="min-w-0 space-y-3 p-4 sm:p-6"><h3 className="font-display text-xl text-foreground">Page views over time</h3><p className="text-sm text-muted">No recorded intervals in this period.</p></Card>;
  return <Card className="min-w-0 space-y-4 p-4 sm:p-6">
    <h3 className="font-display text-xl text-foreground">Page views over time</h3>
    <p className="text-xs text-muted">{buckets.length === 24 ? "Hourly" : "Daily"} rolling intervals · UTC · Select a bar for details.</p>
    <div className="rounded-sm bg-surface p-3 text-sm text-secondary" aria-live="polite">
      {format.format(active.start)} – {format.format(active.end)} UTC: <strong className="text-foreground">{count(active.count)} page views</strong>
    </div>
    <div className="flex h-44 items-end gap-1 border-b border-border-subtle" aria-label="Page view chart">
      {buckets.map((bucket, i) => <button key={bucket.start} type="button" aria-pressed={selected === i}
        aria-label={`${format.format(bucket.start)} UTC: ${count(bucket.count)} page views`}
        onClick={() => setSelected(i)} onFocus={() => setSelected(i)}
        className="group flex h-full min-w-0 flex-1 items-end rounded-sm focus-visible:outline-2 focus-visible:outline-accent">
        <span aria-hidden="true" className={`w-full rounded-t-sm transition-[height,background-color] duration-300 motion-reduce:transition-none ${selected === i ? "bg-foreground" : "bg-accent/75 group-hover:bg-accent"}`} style={{ height: `${Math.max(1, bucket.count / max * 100)}%` }} />
      </button>)}
    </div>
    <div className="flex flex-wrap justify-between gap-2 text-xs text-muted"><span>{format.format(buckets[0].start)}</span><span>{format.format(buckets[buckets.length - 1].end)}</span></div>
    <details className="text-sm text-secondary"><summary className="cursor-pointer">Show exact counts</summary>
      <table className="mt-3 w-full text-left text-xs"><thead><tr><th scope="col">Interval start (UTC)</th><th scope="col" className="text-right">Page views</th></tr></thead><tbody>{buckets.map((bucket) => <tr key={bucket.start} className="border-t border-border-subtle"><td className="py-1.5">{format.format(bucket.start)}</td><td className="text-right tabular-nums">{count(bucket.count)}</td></tr>)}</tbody></table>
    </details>
  </Card>;
}

export function RankedTraffic({ title, items }: { title: string; items: TrafficItem[] }) {
  const max = Math.max(1, ...items.map((item) => item.count));
  return <Card className="min-w-0 space-y-4 p-4 sm:p-6"><h3 className="font-display text-xl text-foreground">{title}</h3>
    {items.length ? <ul className="space-y-3">{items.map((item) => <li key={item.label} className="space-y-1.5">
      <div className="flex justify-between gap-3 text-sm"><span className="break-words text-secondary">{item.label}</span><span className="tabular-nums text-foreground">{count(item.count)}</span></div>
      <div aria-hidden="true" className="h-2 rounded-full bg-elevated"><div className="h-full rounded-full bg-accent transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${item.count / max * 100}%` }} /></div>
    </li>)}</ul> : <p className="text-sm text-muted">No recorded events in this period.</p>}
  </Card>;
}

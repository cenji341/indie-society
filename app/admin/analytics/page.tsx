import type { Metadata } from "next";
import Link from "next/link";
import { Card, EmptyState } from "@/components/ui/misc";
import { requireStaff } from "@/lib/auth/session";
import { parseTrafficRange, REPORT_LIMIT } from "@/lib/analytics/traffic";
import { getTrafficReport } from "@/lib/queries/traffic";
import { RankedTraffic, RefreshTraffic, TrafficChart } from "@/components/admin/traffic-charts";

export const metadata: Metadata = { title: "Traffic analytics" };
export const dynamic = "force-dynamic";
const filters = [{ key: "24h", label: "Last 24 hours" }, { key: "7d", label: "Last 7 days" }, { key: "30d", label: "Last 30 days" }];
const labels: Record<string, string> = { page_view: "Page views", film_view: "Film page views", playback_start: "Playback starts", playback_error: "Playback errors", playback_complete: "Playback completions", search: "Searches", submission_start: "Submission starts", submission_complete: "Submission completions" };
const count = (n: number) => n.toLocaleString("en-US");

export default async function AdminAnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaff();
  const range = parseTrafficRange((await searchParams).range);
  const report = await getTrafficReport(range);
  return <div className="space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><h2 className="font-display text-2xl text-foreground">Traffic analytics</h2><p className="mt-1 text-sm text-secondary">First-party browsing and product activity. No visitor tracking identifiers.</p></div>
      <RefreshTraffic />
    </header>
    <nav aria-label="Analytics date range" className="flex flex-wrap gap-2">{filters.map((filter) => <Link key={filter.key} prefetch={false} href={`/admin/analytics?range=${filter.key}`} aria-current={range === filter.key ? "page" : undefined} className={`rounded-sm border px-3 py-2 text-sm ${range === filter.key ? "border-accent bg-accent/10 text-accent-hover" : "border-border text-secondary hover:bg-elevated"}`}>{filter.label}</Link>)}</nav>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Card className="p-4"><p className="text-xs text-muted">Active visitors · last 5 minutes</p><p className="mt-2 font-medium text-foreground">Live visitor data unavailable</p><p className="mt-2 text-xs text-secondary">This source does not identify people or active sessions.</p></Card>
      <Card className="p-4"><p className="text-xs text-muted">Recent traffic · last 5 minutes</p><p className="mt-2 font-display text-3xl tabular-nums text-foreground">{report?.recentPageViews == null ? "Unavailable" : count(report.recentPageViews)}</p><p className="mt-2 text-xs text-secondary">Recorded page views, not visitors. Updated on refresh.</p></Card>
      <Card className="p-4"><p className="text-xs text-muted">Page views · selected period</p><p className="mt-2 font-display text-3xl tabular-nums text-foreground">{report ? `${report.truncated ? "≥ " : ""}${count(report.pageViews)}` : "Unavailable"}</p><p className="mt-2 text-xs text-secondary">Includes repeat views of a page.</p></Card>
      <Card className="p-4"><p className="text-xs text-muted">Product events · selected period</p><p className="mt-2 font-display text-3xl tabular-nums text-foreground">{report ? `${report.truncated ? "≥ " : ""}${count(report.events)}` : "Unavailable"}</p><p className="mt-2 text-xs text-secondary">Includes playback and submission events.</p></Card>
    </div>
    {!report ? <div role="alert" className="rounded-md border border-border bg-card p-5 text-sm text-secondary">Analytics could not be loaded. Try refreshing the page. Browsing and other staff features are unaffected.</div> : <>
      <p className="text-xs text-muted">As of {new Date(report.now).toISOString().slice(0, 16).replace("T", " ")} UTC. Unique visitors, referrers and devices are not measured.</p>
      {report.truncated && <div role="status" className="rounded-md border border-accent/40 bg-accent/10 p-4 text-sm text-foreground">Showing only the newest {count(REPORT_LIMIT)} events in this period. Totals are lower bounds and charts may omit older activity. Select a shorter range for better coverage.</div>}
      {report.events === 0 ? <EmptyState title="No analytics events in this period" description="Recorded public activity will appear here when visitors browse the deployed site." /> : <>
        <TrafficChart key={`${range}:${report.now}`} buckets={report.buckets} />
        <div className="grid gap-4 lg:grid-cols-2"><RankedTraffic title="Top public page groups" items={report.pages} /><RankedTraffic title="Product events by type" items={report.types.map((item) => ({ ...item, label: labels[item.label] ?? "Other" }))} /></div>
        <Card className="overflow-hidden"><h3 className="p-4 font-display text-xl text-foreground sm:p-6">Top published films</h3>
          {report.filmLookupFailed ? <p className="p-4 text-sm text-secondary">Film details unavailable.</p> : !report.films.length ? <p className="p-4 text-sm text-secondary">No published-film activity in this period.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-left text-sm"><thead className="border-y border-border-subtle text-muted"><tr><th scope="col" className="p-3">Film</th><th scope="col" className="p-3 text-right">Film views</th><th scope="col" className="p-3 text-right">Play starts</th><th scope="col" className="p-3 text-right">Completions</th></tr></thead><tbody>{report.films.map((film) => <tr key={film.filmId} className="border-b border-border-subtle"><td className="p-3 text-foreground">{film.title}</td><td className="p-3 text-right">{count(film.views)}</td><td className="p-3 text-right">{count(film.plays)}</td><td className="p-3 text-right">{count(film.completions)}</td></tr>)}</tbody></table></div>}
        </Card>
      </>}
    </>}
    <Card className="p-4 text-sm text-secondary"><h3 className="mb-2 font-medium text-foreground">About these numbers</h3><p>Counts reflect recorded events, not every request or person. Browser blocking, failed collection, automated requests and staff browsing can affect totals. Historical series views may include duplicate events. Public page groups hide individual paths and private URLs. No additional analytics subscriptions or cookies are required.</p></Card>
  </div>;
}

import type { Metadata } from "next";
import Link from "next/link";
import { Card, EmptyState } from "@/components/ui/misc";
import { requireAdmin } from "@/lib/auth/session";
import { getAnalyticsSummary } from "@/lib/queries/engagement";

export const metadata: Metadata = { title: "Product analytics" };

const EVENT_LABELS: Record<string, string> = {
  page_view: "Page views",
  film_view: "Film page views",
  playback_start: "Playback starts",
  playback_error: "Playback errors",
  playback_complete: "Playback completions",
  search: "Searches",
  submission_start: "Submission starts",
  submission_complete: "Submission completions",
};

export default async function AdminAnalyticsPage() {
  await requireAdmin();
  const summary = await getAnalyticsSummary();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl text-foreground">Product analytics</h2>
        <p className="mt-1 max-w-2xl text-sm text-secondary">
          First-party, cookieless aggregate events from the last 30 days. No IP addresses, account
          identifiers, raw search text or advertising cookies are stored. Private areas (admin, dashboard,
          submission wizard, auth) are not tracked. Third-party video providers only receive requests when
          you choose to play an embed.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-md border border-border-subtle bg-card p-4">
          <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Events · 7 days</dt>
          <dd className="mt-2 font-display text-3xl leading-none text-foreground">{summary.totals.last7Days}</dd>
        </div>
        <div className="rounded-md border border-border-subtle bg-card p-4">
          <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Events · 30 days</dt>
          <dd className="mt-2 font-display text-3xl leading-none text-foreground">{summary.totals.last30Days}</dd>
        </div>
        <div className="rounded-md border border-border-subtle bg-card p-4 sm:col-span-2">
          <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Retention</dt>
          <dd className="mt-2 text-sm leading-relaxed text-secondary">
            Aggregate metadata only. Clear old rows periodically in the database if a shorter retention
            period is required.
          </dd>
        </div>
      </dl>

      {summary.byType.length === 0 ? (
        <EmptyState
          title="No analytics events recorded yet"
          description="Events appear as visitors browse the deployed site. Local and private-area activity is intentionally excluded."
        />
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="border-b border-border-subtle p-5 sm:p-6">
              <h3 className="font-display text-xl text-foreground">Events by type</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="border-b border-border-subtle bg-surface/60 text-[11px] uppercase tracking-[0.14em] text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-medium">Event</th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">Last 7 days</th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">Last 30 days</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {summary.byType.map((row) => (
                    <tr key={row.type}>
                      <td className="px-5 py-3.5 text-foreground">{EVENT_LABELS[row.type] ?? row.type}</td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-secondary">{row.count7}</td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-foreground">{row.count30}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b border-border-subtle p-5 sm:p-6">
              <h3 className="font-display text-xl text-foreground">Films · last 30 days</h3>
            </div>
            {summary.topFilms.length === 0 ? (
              <p className="p-5 text-sm text-secondary">No film-level events yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead className="border-b border-border-subtle bg-surface/60 text-[11px] uppercase tracking-[0.14em] text-muted">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-medium">Film</th>
                      <th scope="col" className="px-5 py-3 text-right font-medium">Page views</th>
                      <th scope="col" className="px-5 py-3 text-right font-medium">Playback starts</th>
                      <th scope="col" className="px-5 py-3 text-right font-medium">Completions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {summary.topFilms.map((film) => (
                      <tr key={film.filmId}>
                        <td className="px-5 py-3.5">
                          {film.slug ? (
                            <Link href={`/films/${film.slug}`} target="_blank" className="text-foreground underline-offset-4 hover:text-accent-hover hover:underline">
                              {film.title}
                            </Link>
                          ) : (
                            <span className="text-foreground">{film.title}</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-secondary">{film.views30}</td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-secondary">{film.plays30}</td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-foreground">{film.completions30}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { EmptyState } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import { requireStaff } from "@/lib/auth/session";
import { listStaffPendingEpisodes, listStaffSeries } from "@/lib/queries/series";
import { formatDate, pluralize } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Series & episodes" };

export default async function AdminSeriesPage() {
  await requireStaff();
  const [series, pendingEpisodes] = await Promise.all([listStaffSeries(), listStaffPendingEpisodes()]);
  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl text-foreground">Series &amp; episodes</h2>
        <p className="mt-1 text-sm text-secondary">
          Review episodic series and individual episodes, verify rights and publication readiness, and open the series evidence controls.
        </p>
      </div>

      {pendingEpisodes.length > 0 ? (
        <section aria-labelledby="pending-episodes-heading">
          <h3 id="pending-episodes-heading" className="font-display text-xl text-foreground">Episodes waiting for review</h3>
          <ul className="mt-3 space-y-2">
            {pendingEpisodes.map((episode) => (
              <li key={episode.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border-subtle bg-card p-4">
                <div>
                  <p className="font-medium text-foreground">{episode.series_title} · S{episode.season_number}E{episode.episode_number} · {episode.title}</p>
                  <p className="text-xs text-muted">@{episode.owner_username} · Submitted {episode.submitted_at ? formatDate(episode.submitted_at) : "—"}</p>
                </div>
                <Link href={`/admin/series/${episode.series_id}`} className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border px-3 text-xs text-foreground hover:bg-elevated">
                  Review <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="all-series-heading">
        <h3 id="all-series-heading" className="font-display text-xl text-foreground">Series projects</h3>
        {series.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="No series submissions yet" description="Creator series projects will appear here after the series submission workflow is used." />
          </div>
        ) : (
          <div className="mt-3 overflow-hidden rounded-md border border-border-subtle bg-card">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-sm">
                <thead className="border-b border-border-subtle bg-surface/60 text-[11px] uppercase tracking-[0.14em] text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Series</th>
                    <th className="px-4 py-3 font-medium">Creator</th>
                    <th className="px-4 py-3 font-medium">Structure</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {series.map((item) => (
                    <tr key={item.id} className="hover:bg-surface/40">
                      <td className="px-4 py-3.5">
                        <Link href={`/admin/series/${item.id}`} className="font-medium text-foreground hover:text-accent-hover">{item.title}</Link>
                        <p className="mt-0.5 text-xs text-muted">{item.release_year ?? "Year TBA"} · Updated {formatDate(item.updated_at)}</p>
                        {item.website_only ? (
                          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">Internal note: {item.website_only_note}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 text-secondary">@{item.owner_username}</td>
                      <td className="px-4 py-3.5 text-secondary">{pluralize(item.season_count, "season")} · {pluralize(item.episode_count, "episode")}{item.pending_episode_count > 0 ? ` · ${item.pending_episode_count} pending` : ""}</td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          <ModerationBadge status={item.moderation_status} />
                          {item.moderation_status === "approved" ? <PublicationBadge status={item.publication_status} /> : null}
                          {item.website_only ? (
                            <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">
                              Website only (staff)
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Link href={`/admin/series/${item.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border px-3 text-xs text-foreground hover:bg-elevated">Open</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

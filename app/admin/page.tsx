import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock, Eye, Flag, Film, ShieldCheck, Users } from "lucide-react";
import { Alert, Card } from "@/components/ui/misc";
import { ModerationBadge } from "@/components/films/status-badge";
import { requireStaff } from "@/lib/auth/session";
import { getAdminCounts, listAdminSubmissions, listAuditLogs } from "@/lib/queries/admin";
import { getViewerStats } from "@/lib/queries/viewers";
import { canAdminister, isStaff } from "@/lib/permissions/roles";
import { formatDateTime } from "@/lib/utils/format";
import { firstParam } from "@/lib/validation/queries";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { profile } = await requireStaff();
  const params = await searchParams;
  const error = firstParam(params.error);
  const [counts, pending, logs, viewerStats] = await Promise.all([
    getAdminCounts(),
    listAdminSubmissions("pending_review", 1),
    listAuditLogs(1),
    canAdminister(profile.role) ? getViewerStats() : Promise.resolve(null),
  ]);

  const stats: Array<{ label: string; value: number; hint: string; href: string; icon: React.ComponentType<{ className?: string }> }> = [
    { label: "Pending submissions", value: counts.pending, hint: "Waiting for a decision", href: "/admin/submissions?status=pending_review", icon: Clock },
    { label: "Changes requested", value: counts.changes, hint: "With filmmakers or pending revisions", href: "/admin/submissions?status=changes_requested", icon: Film },
    { label: "Approved", value: counts.approved, hint: "Cleared, published or not", href: "/admin/submissions?status=approved", icon: ShieldCheck },
    { label: "Published films", value: counts.published, hint: "Live in the catalogue", href: "/admin/films", icon: Eye },
    { label: "Rejected", value: counts.rejected, hint: "Not accepted", href: "/admin/submissions?status=rejected", icon: Flag },
    { label: "Drafts", value: counts.drafts, hint: "Unsubmitted filmmaker drafts", href: "/admin/submissions?status=draft", icon: Film },
    { label: "Total users", value: counts.users, hint: "Registered profiles", href: isStaff(profile.role) ? "/admin/users" : "/admin", icon: Users },
    ...(viewerStats
      ? [
          { label: "Total viewers", value: viewerStats.totalViewers, hint: "No staff or filmmaker access", href: "/admin/viewers", icon: Users },
          { label: "New viewers (7 days)", value: viewerStats.newViewers7d, hint: "Viewer accounts created in 7 days", href: "/admin/viewers?sort=newest", icon: Users },
          { label: "New viewers (30 days)", value: viewerStats.newViewers30d, hint: "Viewer accounts created in 30 days", href: "/admin/viewers?sort=newest", icon: Users },
        ]
      : []),
    { label: "Filmmakers", value: counts.filmmakers, hint: "Active filmmaker accounts", href: "/filmmakers", icon: Film },
    { label: "Open reports", value: counts.openReports, hint: "Open or under review", href: "/admin/reports", icon: Flag },
  ];

  return (
    <div className="space-y-8">
      {error === "forbidden" ? (
        <Alert tone="error">Administrator access is required for that area.</Alert>
      ) : null}

      <section aria-label="Moderation statistics">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <Link
                key={stat.label}
                href={stat.href}
                className="group rounded-md border border-border-subtle bg-card p-4 transition-colors hover:border-border"
              >
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">{stat.label}</dt>
                  <Icon className="h-4 w-4 text-muted transition-colors group-hover:text-accent-hover" />
                </div>
                <dd className="mt-2 font-display text-3xl leading-none text-foreground">{stat.value}</dd>
                <dd className="mt-2 text-[11px] leading-snug text-muted">{stat.hint}</dd>
              </Link>
            );
          })}
        </dl>
        <p className="mt-3 text-xs text-muted">All figures are live counts from the database.</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl text-foreground">Pending queue</h2>
              <p className="mt-0.5 text-xs text-muted">Oldest submissions are highlighted first in the queue once opened.</p>
            </div>
            <Link href="/admin/submissions?status=pending_review" className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-foreground">
              Open queue <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {pending.items.length === 0 ? (
            <p className="mt-5 rounded-sm border border-dashed border-border p-5 text-sm text-secondary">
              Nothing is waiting for review right now. New submissions will appear here automatically.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-border-subtle">
              {pending.items.slice(0, 6).map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <Link href={`/admin/submissions/${item.id}`} className="font-medium text-foreground underline-offset-4 hover:text-accent-hover hover:underline">
                      {item.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted">
                      @{item.owner_username || "unknown"} · {item.genre_name ?? "No genre"} · Submitted {item.submitted_at ? formatDateTime(item.submitted_at) : "—"}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <ModerationBadge status={item.moderation_status} />
                      {item.pending_revision ? (
                        <span className="rounded-xs border border-info/40 bg-info/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-info">Revision pending</span>
                      ) : null}
                    </div>
                  </div>
                  <Link href={`/admin/submissions/${item.id}`} className="inline-flex h-9 items-center rounded-sm border border-border px-3.5 text-[13px] text-foreground transition-colors hover:bg-elevated">
                    Review
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl text-foreground">Recent moderation activity</h2>
            <Link href="/admin/audit" className="text-sm text-secondary hover:text-foreground">Audit log</Link>
          </div>
          {logs.items.length === 0 ? (
            <p className="mt-5 text-sm text-secondary">No moderation actions have been recorded yet.</p>
          ) : (
            <ul className="mt-4 space-y-3.5">
              {logs.items.slice(0, 6).map((log) => (
                <li key={log.id} className="text-sm">
                  <p className="text-foreground">
                    <span className="font-medium">{log.actor_name ?? "System"}</span>{" "}
                    <span className="text-secondary">{log.action.replace(/_/g, " ")}</span>
                    {log.film_title ? <> on <span className="text-foreground">{log.film_title}</span></> : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {log.previous_status || "—"} → {log.new_status || "—"} · {formatDateTime(log.created_at)}
                  </p>
                  {log.reason ? <p className="mt-1 line-clamp-2 text-xs italic text-secondary">“{log.reason}”</p> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link href="/admin/submissions?status=pending_review" className="group flex items-center justify-between rounded-md border border-border-subtle bg-card p-4 hover:border-border">
          <span className="flex items-center gap-3 text-sm text-foreground"><Clock className="h-4 w-4 text-accent-hover" /> Review pending submissions</span>
          <ArrowRight className="h-4 w-4 text-muted" />
        </Link>
        <Link href="/admin/reports" className="group flex items-center justify-between rounded-md border border-border-subtle bg-card p-4 hover:border-border">
          <span className="flex items-center gap-3 text-sm text-foreground"><Flag className="h-4 w-4 text-accent-hover" /> Triage community reports</span>
          <ArrowRight className="h-4 w-4 text-muted" />
        </Link>
        <Link href="/admin/films" className="group flex items-center justify-between rounded-md border border-border-subtle bg-card p-4 hover:border-border">
          <span className="flex items-center gap-3 text-sm text-foreground"><ShieldCheck className="h-4 w-4 text-accent-hover" /> Publish &amp; feature films</span>
          <ArrowRight className="h-4 w-4 text-muted" />
        </Link>
      </div>
    </div>
  );
}

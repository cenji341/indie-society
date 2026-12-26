import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowRight, CheckCircle2, ClipboardCheck, Film, Flag, Users } from "lucide-react";
import { Alert, Card } from "@/components/ui/misc";
import { ModerationBadge } from "@/components/films/status-badge";
import { requireStaff } from "@/lib/auth/session";
import { getAdminCounts, listAdminSubmissions, listAuditLogs } from "@/lib/queries/admin";
import { getViewerStats } from "@/lib/queries/viewers";
import { getTrafficOverview } from "@/lib/queries/traffic";
import { canAdminister } from "@/lib/permissions/roles";
import { formatDateTime } from "@/lib/utils/format";
import { firstParam } from "@/lib/validation/queries";

export const metadata: Metadata = { title: "Overview" };

const number = (value: number | null) => value === null ? "Unavailable" : value.toLocaleString("en-US");

function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} prefetch={false} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-sm text-sm font-medium text-accent hover:text-foreground">{children}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>;
}

export default async function AdminOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { profile } = await requireStaff();
  const params = await searchParams;
  const isAdmin = canAdminister(profile.role);
  const [counts, pending, logs, viewerStats, traffic] = await Promise.all([
    getAdminCounts(),
    listAdminSubmissions("pending_review", 1),
    listAuditLogs(1),
    isAdmin ? getViewerStats() : Promise.resolve(null),
    getTrafficOverview(),
  ]);
  const actions = [
    { label: "Film submissions", value: counts.pending, hint: "Awaiting review", href: "/admin/submissions?status=pending_review", icon: ClipboardCheck },
    { label: "Revisions & changes", value: counts.changes, hint: "Requested changes or pending revisions", href: "/admin/submissions?status=changes_requested", icon: Film },
    { label: "Community reports", value: counts.openReports, hint: "Open or under review", href: "/admin/reports", icon: Flag },
  ];
  const catalogue = [
    { label: "Published films", value: counts.published, href: "/admin/films" },
    { label: "Approved films", value: counts.approved, href: "/admin/submissions?status=approved" },
    { label: "Drafts", value: counts.drafts, href: "/admin/submissions?status=draft" },
    { label: "Rejected", value: counts.rejected, href: "/admin/submissions?status=rejected" },
  ];
  const audience = [
    { label: "Registered members", value: counts.users, href: isAdmin ? "/admin/users" : null },
    { label: "Filmmakers", value: counts.filmmakers, href: "/filmmakers" },
    ...(viewerStats ? [
      { label: "Viewer accounts", value: viewerStats.totalViewers, href: "/admin/viewers" },
      { label: "New viewers (7 days)", value: viewerStats.newViewers7d, href: "/admin/viewers?sort=newest" },
      { label: "New viewers (30 days)", value: viewerStats.newViewers30d, href: "/admin/viewers?sort=newest" },
    ] : []),
  ];

  return (
    <div className="space-y-6">
      {firstParam(params.error) === "forbidden" && <Alert tone="error">Administrator access is required for that area.</Alert>}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl leading-tight tracking-tight text-foreground sm:text-4xl">Overview</h2>
          <p className="mt-1.5 text-sm text-secondary">Welcome back, {profile.display_name}. Here is what’s happening at Indie Society.</p>
        </div>
        <Link href="/admin/submissions?status=pending_review" prefetch={false} className="inline-flex min-h-11 items-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink hover:bg-accent-hover">
          <ClipboardCheck className="h-4 w-4" aria-hidden="true" /> Review queue
        </Link>
      </header>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="relative overflow-hidden border-border bg-[radial-gradient(ellipse_at_top_right,rgba(212,175,55,0.08),transparent_65%)] p-5 sm:p-6">
          <h3 className="font-display text-xl text-foreground">Needs attention</h3>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {actions.map(({ label, value, hint, href, icon: Icon }) => (
              <Link key={label} href={href} prefetch={false} className="group flex min-w-0 flex-col rounded-lg border border-border-subtle bg-background/45 p-3.5 transition-colors hover:border-accent/50 sm:p-4">
                <div className="flex items-center justify-between"><Icon className="h-5 w-5 text-accent" aria-hidden="true" /><ArrowRight className="h-4 w-4 text-muted group-hover:text-accent" aria-hidden="true" /></div>
                <span className="mt-5 font-display text-4xl tabular-nums text-foreground">{number(value)}</span>
                <span className="mt-2 text-sm font-medium leading-snug text-foreground">{label}</span>
                <span className="mt-1 text-xs leading-snug text-muted">{hint}</span>
              </Link>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border-subtle pt-3">
            <TextLink href="/admin/series">Series & episodes</TextLink>
            <TextLink href="/admin/feedback">Feedback</TextLink>
          </div>
        </Card>

        <Card className="min-w-0 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 font-display text-xl text-foreground"><Activity className="h-5 w-5 text-accent" aria-hidden="true"/> Traffic snapshot</h3>
            <TextLink href="/admin/analytics">Analytics</TextLink>
          </div>
          <p className="mt-4 text-sm text-secondary">Page views · last 7 days</p>
          <p className="mt-1 font-display text-5xl tracking-tight tabular-nums text-foreground">{number(traffic.weekPageViews)}</p>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3.5">
            <div><p className="text-xs text-muted">Last 5 minutes</p><p className="mt-1 text-sm text-foreground">Recorded page views</p></div>
            <span className={traffic.recentPageViews === null ? "text-sm font-medium text-muted" : "font-display text-2xl tabular-nums text-accent"}>{number(traffic.recentPageViews)}</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-secondary">Live visitor data unavailable. Page views include repeats and update when this page loads.</p>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="min-w-0 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h3 className="font-display text-xl text-foreground">Submission queue</h3><p className="mt-1 text-xs text-muted">Films waiting for a staff decision</p></div>
            <TextLink href="/admin/submissions?status=pending_review">View all</TextLink>
          </div>
          {pending.items.length === 0 ? (
            <div className="mt-5 flex min-h-40 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/50 px-4 py-8 text-center">
              <CheckCircle2 className="mb-3 h-9 w-9 text-accent" strokeWidth={1.4} aria-hidden="true" />
              <p className="font-medium text-foreground">Film queue is clear</p>
              <p className="mt-1 text-sm text-secondary">New film submissions will appear here.</p>
            </div>
          ) : <ul className="mt-4 divide-y divide-border-subtle">
            {pending.items.slice(0, 6).map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div className="min-w-0">
                <Link href={"/admin/submissions/" + item.id} prefetch={false} className="font-medium text-foreground hover:text-accent hover:underline">{item.title}</Link>
                <p className="mt-1 break-words text-xs text-muted">@{item.owner_username || "unknown"} · {item.genre_name ?? "No genre"} · {item.submitted_at ? formatDateTime(item.submitted_at) : "Not submitted"}</p>
                <div className="mt-2 flex flex-wrap gap-1.5"><ModerationBadge status={item.moderation_status}/>{item.pending_revision && <span className="rounded-sm border border-accent/30 px-2 py-0.5 text-xs text-accent">Revision pending</span>}</div>
              </div>
              <TextLink href={"/admin/submissions/" + item.id}>Review</TextLink>
            </li>)}
          </ul>}
        </Card>

        <Card className="min-w-0 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-display text-xl text-foreground">Recent activity</h3><TextLink href="/admin/audit">Audit log</TextLink></div>
          {!logs.items.length ? <p className="mt-5 text-sm text-secondary">No moderation actions have been recorded yet.</p> : <ul className="mt-3 divide-y divide-border-subtle">
            {logs.items.slice(0, 5).map((log) => <li key={log.id} className="flex gap-3 py-3 text-sm">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent/80" aria-hidden="true" />
              <div className="min-w-0"><p className="break-words text-foreground"><span className="font-medium">{log.actor_name ?? "System"}</span>{" "}<span className="text-secondary">{log.action.replace(/_/g, " ")}</span>{log.film_title && <> on <span className="text-foreground">{log.film_title}</span></>}</p>
                <p className="mt-1 text-xs text-muted">{formatDateTime(log.created_at)}</p>
                {log.reason && <p className="mt-1 line-clamp-2 text-xs text-secondary">{log.reason}</p>}
              </div>
            </li>)}
          </ul>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3"><h3 className="flex items-center gap-2 font-display text-xl text-foreground"><Film className="h-5 w-5 text-accent" aria-hidden="true"/> Catalogue</h3><TextLink href="/admin/films">Manage</TextLink></div>
          <dl className="mt-3 divide-y divide-border-subtle">{catalogue.map(({ label, href, value }) => <div key={label} className="flex items-center justify-between gap-3 py-3"><dt><Link href={href} prefetch={false} className="text-sm text-secondary hover:text-foreground hover:underline">{label}</Link></dt><dd className="text-lg font-medium tabular-nums text-foreground">{number(value)}</dd></div>)}</dl>
          <div className="flex flex-wrap gap-x-5 border-t border-border-subtle pt-2"><TextLink href="/admin/youtube">YouTube</TextLink><TextLink href="/admin/authorizations">Rights & permissions</TextLink></div>
        </Card>
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3"><h3 className="flex items-center gap-2 font-display text-xl text-foreground"><Users className="h-5 w-5 text-accent" aria-hidden="true"/> Audience</h3>{isAdmin && <TextLink href="/admin/viewers">Manage</TextLink>}</div>
          <dl className="mt-3 divide-y divide-border-subtle">{audience.map(({ label, href, value }) => <div key={label} className="flex items-center justify-between gap-3 py-3"><dt className="text-sm text-secondary">{href ? <Link href={href} prefetch={false} className="hover:text-foreground hover:underline">{label}</Link> : label}</dt><dd className="text-lg font-medium tabular-nums text-foreground">{number(value)}</dd></div>)}</dl>
        </Card>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Bookmark, ExternalLink, Flag, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/misc";
import { CopyUsernameButton } from "@/components/admin/viewer-actions";
import { ViewerStatusBadge } from "@/components/admin/viewer-status-badge";
import { requireAdmin } from "@/lib/auth/session";
import { getViewerDetail } from "@/lib/queries/viewers";
import {
  REPORT_REASON_LABELS,
  REPORT_STATUS_LABELS,
  type ReportReason,
  type ReportStatus,
} from "@/lib/validation/community";
import {
  VIEWER_ACCOUNT_STATUS_DESCRIPTIONS,
  VIEWER_STATUS_LABELS,
  isViewerAccountStatus,
} from "@/lib/validation/viewers";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatDateTime, getInitials } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Viewer details" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function DetailItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm text-foreground">{children}</dd>
    </div>
  );
}

export default async function AdminViewerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const viewer = await getViewerDetail(id);
  if (!viewer) notFound();

  const avatar = publicStorageUrl("avatars", viewer.avatar_path);
  const status = isViewerAccountStatus(viewer.account_status) ? viewer.account_status : "active";
  const publicProfileHref = `/members/${viewer.username}`;
  const stats = [
    { label: "Films rated", value: viewer.counts.films_rated, icon: Star },
    { label: "Watchlist films", value: viewer.counts.watchlist_films, icon: Bookmark },
    { label: "Reports submitted", value: viewer.counts.reports_submitted, icon: Flag },
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/viewers"
          className="inline-flex items-center gap-1.5 text-[13px] text-secondary underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to viewers
        </Link>
      </div>

      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            {avatar ? (
              <Image
                src={avatar}
                alt=""
                width={72}
                height={72}
                sizes="72px"
                className="h-16 w-16 shrink-0 rounded-full border border-border object-cover sm:h-[72px] sm:w-[72px]"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-border bg-elevated font-display text-xl text-secondary sm:h-[72px] sm:w-[72px]"
              >
                {getInitials(viewer.display_name)}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <ViewerStatusBadge status={status} />
                <span className="text-[11px] uppercase tracking-[0.14em] text-muted">Viewer</span>
              </div>
              <h2 className="mt-2 font-display text-2xl leading-tight text-foreground sm:text-3xl">
                {viewer.display_name}
              </h2>
              <p className="mt-1 text-sm text-secondary">@{viewer.username}</p>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                {VIEWER_ACCOUNT_STATUS_DESCRIPTIONS[status]}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button asChild size="sm">
              <Link href={publicProfileHref} target="_blank" rel="noopener noreferrer">
                Public profile <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
            <CopyUsernameButton username={viewer.username} />
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/users">Users &amp; roles</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/reports">
                Reports queue <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
        <p className="mt-4 rounded-sm border border-border-subtle bg-surface/60 px-3.5 py-2.5 text-xs leading-relaxed text-secondary">
          Read-only administrator view. Role changes and filmmaker promotion stay in the audited{" "}
          <Link
            href="/admin/users"
            className="text-foreground underline underline-offset-2 hover:text-accent-hover"
          >
            Users &amp; roles
          </Link>{" "}
          workflow. The current account model does not expose a separate suspension control here, so no
          new restriction action is offered on this page.
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.08fr_0.92fr]">
        <Card className="p-5 sm:p-6">
          <h3 className="font-display text-xl text-foreground">Account details</h3>
          <p className="mt-1 text-xs text-muted">
            Sourced from the member profile and Supabase Auth. Private credentials and tokens are never
            loaded or displayed.
          </p>
          <dl className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <DetailItem label="Email address">
              <span className="break-all">{viewer.email ?? "Unavailable"}</span>
            </DetailItem>
            <DetailItem label="Username">@{viewer.username}</DetailItem>
            <DetailItem label="Display name">{viewer.display_name}</DetailItem>
            <DetailItem label="Account status">{VIEWER_STATUS_LABELS[status]}</DetailItem>
            <DetailItem label="Joined">{formatDateTime(viewer.created_at)}</DetailItem>
            <DetailItem label="Email verified">
              {viewer.email_confirmed_at ? formatDateTime(viewer.email_confirmed_at) : "Not verified"}
            </DetailItem>
            <DetailItem label="Last sign-in">
              {viewer.last_sign_in_at ? formatDateTime(viewer.last_sign_in_at) : "Never"}
            </DetailItem>
            <DetailItem label="Last active">Unavailable</DetailItem>
            {viewer.location ? <DetailItem label="Location">{viewer.location}</DetailItem> : null}
            {viewer.website_url ? (
              <DetailItem label="Website">
                <a
                  href={viewer.website_url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1 break-all text-foreground underline underline-offset-2 hover:text-accent-hover"
                >
                  {viewer.website_url} <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              </DetailItem>
            ) : null}
          </dl>
          {viewer.bio ? (
            <div className="mt-5 border-t border-border-subtle pt-4">
              <p className="text-[11px] uppercase tracking-[0.14em] text-muted">Bio</p>
              <p className="mt-1.5 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-secondary">
                {viewer.bio}
              </p>
            </div>
          ) : null}
          <p className="mt-4 border-t border-border-subtle pt-3 text-xs leading-relaxed text-muted">
            Last active tracking is not maintained by the platform. The last sign-in timestamp above comes
            from Supabase Auth; viewing history is never inferred from it.
          </p>
        </Card>

        <div className="space-y-4">
          <Card className="p-5 sm:p-6">
            <h3 className="font-display text-xl text-foreground">Activity summary</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Aggregate counts from real platform tables only. Written reviews, public lists and viewing
              history are not part of the current data model, so they are not shown.
            </p>
            <dl className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {stats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="min-w-0 rounded-sm border border-border-subtle bg-surface/60 p-3.5"
                  >
                    <dt className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-muted">
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {stat.label}
                    </dt>
                    <dd className="mt-2 font-display text-3xl leading-none text-foreground">
                      {stat.value}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-xl text-foreground">Reports submitted</h3>
              <Link
                href="/admin/reports"
                className="text-xs text-secondary underline-offset-4 hover:text-foreground hover:underline"
              >
                Open reports queue
              </Link>
            </div>
            {viewer.recent_reports.length === 0 ? (
              <p className="mt-3 text-sm text-secondary">No reports submitted by this viewer.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border-subtle">
                {viewer.recent_reports.map((report) => (
                  <li
                    key={report.id}
                    className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{report.target_label}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted">
                        {report.target_type === "film" ? "Film report" : "Filmmaker report"} ·{" "}
                        {REPORT_REASON_LABELS[report.reason as ReportReason] ?? report.reason} ·{" "}
                        {formatDateTime(report.created_at)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-xs border border-border bg-elevated px-2 py-0.5 text-[11px] font-medium leading-5 text-foreground">
                      {REPORT_STATUS_LABELS[report.status as ReportStatus] ?? report.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <h3 className="font-display text-xl text-foreground">Recent film ratings</h3>
          {viewer.recent_ratings.length === 0 ? (
            <p className="mt-3 text-sm text-secondary">No film ratings recorded.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border-subtle">
              {viewer.recent_ratings.map((rating) => (
                <li
                  key={`${rating.film_id}-${rating.rated_at}`}
                  className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    {rating.is_public && rating.slug ? (
                      <Link
                        href={`/films/${rating.slug}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:text-accent-hover hover:underline"
                      >
                        {rating.title} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    ) : (
                      <span className="font-medium text-foreground">{rating.title}</span>
                    )}
                    <p className="mt-0.5 text-xs text-muted">
                      {rating.is_public ? "Published film" : "Unpublished or removed film"} ·{" "}
                      {formatDateTime(rating.rated_at)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs font-medium leading-5 text-accent-hover">
                    {Number(rating.score).toFixed(1)} / 5
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 border-t border-border-subtle pt-3 text-xs text-muted">
            Raw ratings stay private to the rater and staff; only aggregate scores are public.
          </p>
        </Card>

        <Card className="p-5 sm:p-6">
          <h3 className="font-display text-xl text-foreground">Recent watchlist additions</h3>
          {viewer.recent_watchlist.length === 0 ? (
            <p className="mt-3 text-sm text-secondary">No films in the watchlist.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border-subtle">
              {viewer.recent_watchlist.map((item) => (
                <li key={`${item.film_id}-${item.added_at}`} className="py-2.5 text-sm">
                  {item.is_public && item.slug ? (
                    <Link
                      href={`/films/${item.slug}`}
                      target="_blank"
                      className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:text-accent-hover hover:underline"
                    >
                      {item.title} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  ) : (
                    <span className="font-medium text-foreground">{item.title}</span>
                  )}
                  <p className="mt-0.5 text-xs text-muted">
                    Added {formatDateTime(item.added_at)}
                    {item.is_public ? "" : " · unpublished or removed film"}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 border-t border-border-subtle pt-3 text-xs text-muted">
            Showing the 10 most recent watchlist entries. This is saved intent — not watch history.
          </p>
        </Card>
      </div>
    </div>
  );
}

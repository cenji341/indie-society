import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { EmptyState } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import { Pagination } from "@/components/shared/pagination";
import { requireStaff } from "@/lib/auth/session";
import { listAdminSubmissions } from "@/lib/queries/admin";
import { MODERATION_STATUSES, MODERATION_STATUS_LABELS } from "@/lib/permissions/status";
import { ADMIN_QUEUE_FILTERS, parseAdminQueueParams, type RawSearchParams } from "@/lib/validation/queries";
import { formatDate, formatRuntime, pluralize } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = { title: "Submissions" };

export default async function AdminSubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireStaff();
  const params = parseAdminQueueParams(await searchParams);
  const result = await listAdminSubmissions(params.status, params.page);

  const tabLabel = (key: string) => (key === "all" ? "All" : MODERATION_STATUS_LABELS[key as keyof typeof MODERATION_STATUS_LABELS] ?? key);
  const hrefFor = (overrides: { status?: string; page?: number }) => {
    const status = overrides.status ?? params.status;
    const page = overrides.page ?? 1;
    const sp = new URLSearchParams();
    if (status !== "pending_review") sp.set("status", status);
    if (page > 1) sp.set("page", String(page));
    const query = sp.toString();
    return query ? `/admin/submissions?${query}` : "/admin/submissions";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl text-foreground">Submission queue</h2>
          <p className="mt-1 text-sm text-secondary">
            {result.total === 0 ? "No submissions match this filter." : `${pluralize(result.total, "submission")} · page ${result.page} of ${result.pageCount}`}
          </p>
        </div>
        <p className="text-xs text-muted">Only staff can see drafts and unpublished submissions.</p>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="navigation" aria-label="Filter submissions by moderation status">
        {ADMIN_QUEUE_FILTERS.map((key) => {
          const active = params.status === key;
          return (
            <Link
              key={key}
              href={hrefFor({ status: key })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] transition-colors",
                active ? "border-accent/60 bg-accent/10 text-foreground" : "border-border text-secondary hover:border-secondary/60 hover:text-foreground",
              )}
            >
              {tabLabel(key)}
            </Link>
          );
        })}
      </div>

      {result.items.length === 0 ? (
        <EmptyState
          title={params.status === "pending_review" ? "The queue is clear" : "No submissions here"}
          description={
            params.status === "pending_review"
              ? "There are no submissions waiting for review. New submissions appear here as soon as filmmakers submit them."
              : "Try another status filter to see more submissions."
          }
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-md border border-border-subtle bg-card md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border-subtle bg-surface/60 text-[11px] uppercase tracking-[0.14em] text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Film</th>
                  <th scope="col" className="px-4 py-3 font-medium">Submitter</th>
                  <th scope="col" className="px-4 py-3 font-medium">Submitted</th>
                  <th scope="col" className="px-4 py-3 font-medium">Genre</th>
                  <th scope="col" className="px-4 py-3 font-medium">Runtime</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {result.items.map((item) => (
                  <tr key={item.id} className="align-top hover:bg-surface/40">
                    <td className="px-4 py-3.5">
                      <Link href={`/admin/submissions/${item.id}`} className="font-medium text-foreground underline-offset-4 hover:text-accent-hover hover:underline">
                        {item.title}
                      </Link>
                      {item.pending_revision ? (
                        <span className="ml-2 rounded-xs border border-info/40 bg-info/10 px-1.5 py-0.5 text-[10px] font-medium text-info">Revision pending</span>
                      ) : null}
                      {item.website_only ? (
                        <span className="ml-2 rounded-xs border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent-hover">Website only</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 text-secondary">@{item.owner_username || "unknown"}</td>
                    <td className="px-4 py-3.5 text-secondary">{item.submitted_at ? formatDate(item.submitted_at) : "Not submitted"}</td>
                    <td className="px-4 py-3.5 text-secondary">{item.genre_name ?? "—"}</td>
                    <td className="px-4 py-3.5 text-secondary">{formatRuntime(item.runtime_minutes)}</td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        <ModerationBadge status={item.moderation_status} />
                        {item.moderation_status === "approved" ? <PublicationBadge status={item.publication_status} /> : null}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link href={`/admin/submissions/${item.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border px-3 text-xs text-foreground transition-colors hover:bg-elevated">
                        Review <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="space-y-3 md:hidden">
            {result.items.map((item) => (
              <li key={item.id} className="rounded-md border border-border-subtle bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/admin/submissions/${item.id}`} className="min-w-0 font-medium text-foreground">
                    {item.title}
                  </Link>
                  <Link href={`/admin/submissions/${item.id}`} className="inline-flex h-8 shrink-0 items-center rounded-sm border border-border px-3 text-xs text-foreground">
                    Review
                  </Link>
                </div>
                <p className="mt-1 text-xs text-muted">
                  @{item.owner_username || "unknown"} · {item.genre_name ?? "No genre"} · {formatRuntime(item.runtime_minutes)}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {item.submitted_at ? `Submitted ${formatDate(item.submitted_at)}` : "Not submitted"}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <ModerationBadge status={item.moderation_status} />
                  {item.moderation_status === "approved" ? <PublicationBadge status={item.publication_status} /> : null}
                  {item.pending_revision ? (
                    <span className="rounded-xs border border-info/40 bg-info/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-info">Revision pending</span>
                  ) : null}
                  {item.website_only ? (
                    <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">Website only</span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>

          <Pagination page={result.page} pageCount={result.pageCount} hrefFor={(page) => hrefFor({ page })} className="pt-4" />
        </>
      )}
      <p className="text-xs text-muted">
        Status filters: {MODERATION_STATUSES.map((status) => MODERATION_STATUS_LABELS[status]).join(" · ")}.
        Changes requested also includes approved films with a pending revision awaiting staff review.
      </p>
    </div>
  );
}

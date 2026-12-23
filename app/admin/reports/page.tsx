import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/misc";
import { ReportUpdateForm } from "@/components/moderation/moderation-controls";
import { requireStaff } from "@/lib/auth/session";
import { listAdminReports } from "@/lib/queries/admin";
import { REPORT_REASON_LABELS, REPORT_STATUSES, REPORT_STATUS_LABELS, type ReportReason, type ReportStatus } from "@/lib/validation/community";
import { formatDateTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { firstParam, type RawSearchParams } from "@/lib/validation/queries";

export const metadata: Metadata = { title: "Reports" };

const STATUS_TONES: Record<ReportStatus, string> = {
  open: "border-warning/40 bg-warning/10 text-warning",
  under_review: "border-info/40 bg-info/10 text-info",
  resolved: "border-success/40 bg-success/10 text-success",
  dismissed: "border-border bg-elevated text-secondary",
};

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await requireStaff();
  const params = await searchParams;
  const statusFilterRaw = firstParam(params.status);
  const statusFilter = REPORT_STATUSES.includes(statusFilterRaw as ReportStatus) ? (statusFilterRaw as ReportStatus) : "all";
  const reports = await listAdminReports();
  const filtered = statusFilter === "all" ? reports : reports.filter((report) => report.status === statusFilter);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl text-foreground">Community reports</h2>
        <p className="mt-1 max-w-2xl text-sm text-secondary">
          Reports are private to the reporter and staff. Submitting one never removes content automatically —
          review the target, decide what is appropriate, and record a short note. The reporter is notified when
          you update the report.
        </p>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="navigation" aria-label="Filter reports by status">
        {(["all", ...REPORT_STATUSES] as const).map((key) => {
          const active = statusFilter === key;
          const count = key === "all" ? reports.length : reports.filter((report) => report.status === key).length;
          return (
            <Link
              key={key}
              href={key === "all" ? "/admin/reports" : `/admin/reports?status=${key}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] transition-colors",
                active ? "border-accent/60 bg-accent/10 text-foreground" : "border-border text-secondary hover:border-secondary/60 hover:text-foreground",
              )}
            >
              {key === "all" ? "All" : REPORT_STATUS_LABELS[key]}
              <span className="text-[11px] text-muted">{count}</span>
            </Link>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={reports.length === 0 ? "No reports have been submitted" : "No reports with that status"}
          description={
            reports.length === 0
              ? "When a signed-in member reports a published film or a filmmaker profile, it appears here for review."
              : "Try another status filter to see the rest of the reports."
          }
        />
      ) : (
        <ul className="space-y-4">
          {filtered.map((report) => (
            <li key={report.id}>
              <Card className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("inline-flex items-center rounded-xs border px-2 py-0.5 text-[11px] font-medium leading-5", STATUS_TONES[report.status])}>
                        {REPORT_STATUS_LABELS[report.status]}
                      </span>
                      <span className="text-[11px] uppercase tracking-[0.14em] text-muted">
                        {report.target_type === "film" ? "Film report" : "Filmmaker report"}
                      </span>
                    </div>
                    <h3 className="mt-2.5 font-display text-xl leading-tight text-foreground">
                      {report.target_href ? (
                        <Link href={report.target_href} target="_blank" className="inline-flex items-center gap-1.5 underline-offset-4 hover:text-accent-hover hover:underline">
                          {report.target_label} <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      ) : (
                        report.target_label
                      )}
                    </h3>
                    <p className="mt-1 text-xs text-muted">
                      Reported by {report.reporter_name}{report.reporter_username ? ` (@${report.reporter_username})` : ""} · {formatDateTime(report.created_at)}
                    </p>
                  </div>
                  <div className="text-right text-xs text-muted">
                    <p>Reason</p>
                    <p className="mt-0.5 text-sm text-foreground">
                      {REPORT_REASON_LABELS[report.reason as ReportReason] ?? report.reason}
                    </p>
                  </div>
                </div>

                <div className="mt-4 rounded-sm border border-border-subtle bg-surface/60 p-4">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-muted">Reporter&apos;s details</p>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-secondary">
                    {report.details || "No additional details were provided."}
                  </p>
                </div>

                {report.handled_by || report.resolution_notes ? (
                  <p className="mt-3 text-xs text-muted">
                    Last handled by {report.handler_name ?? "a moderator"} · Updated {formatDateTime(report.updated_at)}
                    {report.resolution_notes ? ` · Notes: ${report.resolution_notes}` : ""}
                  </p>
                ) : null}

                <ReportUpdateForm reportId={report.id} currentStatus={report.status} currentNotes={report.resolution_notes} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/misc";
import { FeedbackUpdateForm } from "@/components/moderation/engagement-controls";
import { requireStaff } from "@/lib/auth/session";
import { listFeedbackForStaff } from "@/lib/queries/engagement";
import {
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_LABELS,
  type FeedbackCategory,
  type FeedbackStatus,
} from "@/lib/validation/engagement";
import { formatDateTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { firstParam, type RawSearchParams } from "@/lib/validation/queries";

export const metadata: Metadata = { title: "Feedback & reports" };

const STATUS_TONES: Record<FeedbackStatus, string> = {
  open: "border-warning/40 bg-warning/10 text-warning",
  reviewing: "border-info/40 bg-info/10 text-info",
  resolved: "border-success/40 bg-success/10 text-success",
  dismissed: "border-border bg-elevated text-secondary",
};

export default async function AdminFeedbackPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await requireStaff();
  const params = await searchParams;
  const statusRaw = firstParam(params.status);
  const statusFilter = FEEDBACK_STATUSES.includes(statusRaw as FeedbackStatus) ? (statusRaw as FeedbackStatus) : "all";
  const items = await listFeedbackForStaff();
  const filtered = statusFilter === "all" ? items : items.filter((item) => item.status === statusFilter);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl text-foreground">Feedback &amp; reports</h2>
        <p className="mt-1 max-w-2xl text-sm text-secondary">
          Public bug reports, playback issues, metadata corrections, copyright/takedown concerns and feature
          suggestions submitted from the feedback form. Private to staff. Reports submitted by signed-in
          members from film/profile pages remain under <Link href="/admin/reports" className="underline underline-offset-2">Reports</Link>.
        </p>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="navigation" aria-label="Filter feedback by status">
        {(["all", ...FEEDBACK_STATUSES] as const).map((key) => {
          const active = statusFilter === key;
          const count = key === "all" ? items.length : items.filter((item) => item.status === key).length;
          return (
            <Link
              key={key}
              href={key === "all" ? "/admin/feedback" : `/admin/feedback?status=${key}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] transition-colors",
                active ? "border-accent/60 bg-accent/10 text-foreground" : "border-border text-secondary hover:border-secondary/60 hover:text-foreground",
              )}
            >
              {key === "all" ? "All" : FEEDBACK_STATUS_LABELS[key]}
              <span className="text-[11px] text-muted">{count}</span>
            </Link>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={items.length === 0 ? "No feedback or reports yet" : "No messages with that status"}
          description={
            items.length === 0
              ? "Messages submitted from the public feedback page appear here for staff review."
              : "Try another status filter to see the rest of the messages."
          }
        />
      ) : (
        <ul className="space-y-4">
          {filtered.map((item) => (
            <li key={item.id}>
              <Card className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("inline-flex items-center rounded-xs border px-2 py-0.5 text-[11px] font-medium leading-5", STATUS_TONES[item.status])}>
                        {FEEDBACK_STATUS_LABELS[item.status]}
                      </span>
                      <span className="text-[11px] uppercase tracking-[0.14em] text-muted">
                        {FEEDBACK_CATEGORY_LABELS[item.category as FeedbackCategory] ?? item.category}
                      </span>
                    </div>
                    <h3 className="mt-2.5 font-display text-xl leading-tight text-foreground">{item.subject}</h3>
                    <p className="mt-1 text-xs text-muted">
                      {item.user_id ? "Signed-in member" : "Anonymous visitor"} · {formatDateTime(item.created_at)}
                      {item.reply_email ? ` · Reply: ${item.reply_email}` : " · No reply email provided"}
                    </p>
                  </div>
                  <div className="text-right text-xs text-muted">
                    {item.film_title ? (
                      <p>
                        Film:{" "}
                        {item.film_slug ? (
                          <Link href={`/films/${item.film_slug}`} target="_blank" className="inline-flex items-center gap-1 text-foreground underline-offset-2 hover:underline">
                            {item.film_title} <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        ) : (
                          <span className="text-foreground">{item.film_title}</span>
                        )}
                      </p>
                    ) : null}
                    {item.page_path ? <p className="mt-1">Page: {item.page_path}</p> : null}
                  </div>
                </div>

                <div className="mt-4 rounded-sm border border-border-subtle bg-surface/60 p-4">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-muted">Message</p>
                  <p className="mt-1.5 whitespace-pre-line break-words text-sm leading-relaxed text-secondary">{item.message}</p>
                </div>

                {item.handler_name || item.resolution_notes ? (
                  <p className="mt-3 text-xs text-muted">
                    Last handled by {item.handler_name ?? "staff"} · Updated {formatDateTime(item.updated_at)}
                  </p>
                ) : null}

                <FeedbackUpdateForm
                  feedbackId={item.id}
                  currentStatus={item.status}
                  currentNotes={item.resolution_notes}
                />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

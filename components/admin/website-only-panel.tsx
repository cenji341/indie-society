import Link from "next/link";
import { Alert, Card } from "@/components/ui/misc";
import { formatDateTime } from "@/lib/utils/format";
import type { WebsiteOnlyExceptionWithActors } from "@/types/domain";
import {
  WebsiteOnlyExceptionForm,
  WebsiteOnlyRemoveForm,
} from "@/components/admin/website-only-forms";

export interface WebsiteOnlyExistingUpload {
  id: string;
  title: string;
  status: string;
  upload_method: string;
  video_id: string | null;
  published_at: string | null;
  episodeLabel?: string | null;
}

export interface WebsiteOnlyPanelProps {
  workType: "film" | "series";
  targetId: string;
  isAdmin: boolean;
  exception: WebsiteOnlyExceptionWithActors | null;
  existingUploads: WebsiteOnlyExistingUpload[];
  sourceIssues: string[];
  sourceSummary?: string | null;
  inheritanceNote?: string | null;
}

export function WebsiteOnlyPanel({
  workType,
  targetId,
  isAdmin,
  exception,
  existingUploads,
  sourceIssues,
  sourceSummary,
  inheritanceNote,
}: WebsiteOnlyPanelProps) {
  const active = Boolean(exception);
  return (
    <Card className={active ? "border-accent/40 p-5 sm:p-6" : "p-5 sm:p-6"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Admin-only distribution status</p>
          <h3 className="mt-1 font-display text-xl text-foreground">
            Website-only exception: {active ? "Website only" : "Standard"}
          </h3>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-secondary">
            Website-only works may be featured/published on the Indie Society website using their existing approved
            external video embed, while all YouTube channel upload, preparation, confirmation, linking, verification,
            publication and automatic upload paths are blocked server-side. Existing YouTube upload records and
            publication history are preserved and never changed automatically.
          </p>
          {inheritanceNote ? <p className="mt-2 text-xs leading-relaxed text-muted">{inheritanceNote}</p> : null}
        </div>
        <span
          className={`rounded-xs border px-2 py-0.5 text-[11px] font-medium leading-5 ${
            active
              ? "border-accent/50 bg-accent/10 text-accent-hover"
              : "border-border bg-elevated text-secondary"
          }`}
        >
          {active ? "Website only" : "Standard"}
        </span>
      </div>

      {exception ? (
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div className="sm:col-span-2">
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Internal note (staff only)</dt>
            <dd className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-foreground">
              {exception.internal_note}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Permission / conversation reference</dt>
            <dd className="mt-1 break-words text-[13px] leading-relaxed text-secondary">
              {exception.permission_reference || "Not provided"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Website permission</dt>
            <dd className="mt-1 text-[13px] leading-relaxed text-success">
              Documented and confirmed
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">
              Website-permission documentation (staff only)
            </dt>
            <dd className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-secondary">
              {exception.website_permission_details}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Created</dt>
            <dd className="mt-1 text-xs text-secondary">
              {formatDateTime(exception.created_at)}
              {exception.created_by_name ? ` · ${exception.created_by_name}` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Last updated</dt>
            <dd className="mt-1 text-xs text-secondary">
              {formatDateTime(exception.updated_at)}
              {exception.updated_by_name ? ` · ${exception.updated_by_name}` : ""}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-3 text-xs leading-relaxed text-muted">
          This work is Standard. Standard YouTube authorization, rights-review, moderation and publication rules apply
          unchanged.
        </p>
      )}

      {sourceIssues.length > 0 ? (
        <Alert tone="warning" className="mt-4">
          <strong className="font-medium">Website-only publishing is currently blocked:</strong>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">
            {sourceIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-secondary">
            Website-only publishing requires a valid https external video source accepted by the viewing-video security
            rules (YouTube, Vimeo or direct MP4/WebM/OGV) and the documented website-feature permission above.
          </p>
        </Alert>
      ) : sourceSummary ? (
        <p className="mt-4 rounded-sm border border-success/30 bg-success/10 p-3 text-xs leading-relaxed text-success">
          Viewing source check: {sourceSummary}
        </p>
      ) : null}

      {existingUploads.length > 0 ? (
        <Alert tone="warning" className="mt-4">
          <strong className="font-medium">
            Existing YouTube channel upload record{existingUploads.length === 1 ? "" : "s"} found:
          </strong>{" "}
          These records and their publication history are preserved and were not changed or unpublished automatically.
          Further upload/verify/publish actions are blocked while website-only is active. If a published official
          YouTube embed on the public page should be hidden, manually unpublish it in the YouTube distribution workflow.
          <ul className="mt-2 space-y-1 text-xs leading-relaxed">
            {existingUploads.slice(0, 20).map((upload) => (
              <li key={upload.id}>
                {upload.episodeLabel ? `${upload.episodeLabel} · ` : ""}
                {upload.title} · {upload.upload_method === "manual" ? "manual" : "automatic"} · status{" "}
                <span className="font-medium">{upload.status}</span>
                {upload.video_id ? ` · video ${upload.video_id}` : ""}
                {upload.published_at ? ` · published ${formatDateTime(upload.published_at)}` : ""}
              </li>
            ))}
          </ul>
          <p className="mt-2">
            <Link href="/admin/youtube" className="underline underline-offset-2 hover:text-foreground">
              Open YouTube distribution queue &amp; history
            </Link>
          </p>
        </Alert>
      ) : null}

      <div className="mt-5 border-t border-border-subtle pt-4">
        {isAdmin ? (
          <div className="space-y-4">
            <WebsiteOnlyExceptionForm
              workType={workType}
              targetId={targetId}
              initial={
                exception
                  ? {
                      internalNote: exception.internal_note,
                      permissionReference: exception.permission_reference,
                      websitePermissionDetails: exception.website_permission_details,
                    }
                  : null
              }
            />
            {exception ? <WebsiteOnlyRemoveForm workType={workType} targetId={targetId} /> : null}
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-muted">
            Only administrators can create, change or remove website-only exceptions. This status and note are private
            to staff and never shown publicly or to filmmakers.
          </p>
        )}
      </div>
    </Card>
  );
}

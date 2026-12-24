import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/misc";
import { requireStaff } from "@/lib/auth/session";
import { getAuthorizationEvidence } from "@/lib/queries/series";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Authorization evidence record" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AuthorizationEvidencePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  await requireStaff();
  const evidence = await getAuthorizationEvidence(id);
  if (!evidence) notFound();
  const { authorization: auth, creator, events, uploads, publicationEvents, removalRequests } = evidence;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/authorizations" className="inline-flex items-center gap-2 text-sm text-secondary hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to authorization evidence
        </Link>
        <Button asChild variant="secondary" size="sm">
          <a href={`/admin/authorizations/${auth.id}/export`} download>
            <Download className="h-4 w-4" aria-hidden="true" /> Download evidence report
          </a>
        </Button>
      </div>

      <header>
        <p className="eyebrow flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Private evidence record</p>
        <h2 className="mt-2 font-display text-3xl text-foreground">{auth.work_title}</h2>
        <p className="mt-1 text-sm text-secondary">
          {auth.work_type === "film" ? "Film" : "Episode"} · Authorization {auth.id} · Status: <strong className="text-foreground">{auth.status}</strong>
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="font-display text-xl text-foreground">Acceptance evidence</h3>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Creator account ID</dt><dd className="mt-1 break-all text-secondary">{auth.user_id}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Verified email at acceptance</dt><dd className="mt-1 break-all text-secondary">{auth.accepted_email}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Creator profile</dt><dd className="mt-1 text-secondary">{creator ? `${creator.display_name} (@${creator.username})` : "Profile removed"}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Work identity</dt><dd className="mt-1 break-all text-secondary">{auth.work_type} · film {auth.film_id ?? "—"} · episode {auth.episode_id ?? "—"} · series {auth.series_id ?? "—"}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Agreement version</dt><dd className="mt-1 text-secondary">{auth.agreement_version}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Accepted at (UTC)</dt><dd className="mt-1 text-secondary">{formatDateTime(auth.accepted_at)}</dd></div>
              <div className="sm:col-span-2"><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Agreement SHA-256</dt><dd className="mt-1 break-all font-mono text-xs text-secondary">{auth.agreement_sha256}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Checkbox 1 (agreement)</dt><dd className="mt-1 text-success">{auth.checkbox_1_accepted ? "Affirmative acceptance recorded" : "No"}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Checkbox 2 (rights)</dt><dd className="mt-1 text-success">{auth.checkbox_2_accepted ? "Affirmative confirmation recorded" : "No"}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">IP evidence</dt><dd className="mt-1 break-all font-mono text-xs text-secondary">{auth.ip_address ?? "Not collected"}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">User-agent evidence</dt><dd className="mt-1 break-all text-xs text-secondary">{auth.user_agent ?? "Not collected"}</dd></div>
            </dl>
          </Card>

          <Card className="p-5">
            <h3 className="font-display text-xl text-foreground">Rights declarations at acceptance</h3>
            <pre className="mt-3 overflow-x-auto rounded-sm border border-border-subtle bg-surface/60 p-4 text-xs text-secondary">{JSON.stringify(auth.rights_declarations, null, 2)}</pre>
            <p className="mt-2 text-xs leading-relaxed text-muted">These are the creator&apos;s recorded representations. They are evidence of what was declared, not independent verification of every third-party right.</p>
          </Card>

          <Card className="p-5">
            <h3 className="font-display text-xl text-foreground">Exact agreement text at acceptance</h3>
            <div className="mt-3 max-h-[520px] overflow-y-auto whitespace-pre-wrap rounded-sm border border-border-subtle bg-surface/60 p-4 text-xs leading-relaxed text-secondary">{auth.agreement_text}</div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="font-display text-xl text-foreground">Authorization event history</h3>
            {events.length === 0 ? <p className="mt-2 text-xs text-secondary">No events recorded.</p> : (
              <ul className="mt-3 space-y-3 text-xs">
                {events.map((event) => (
                  <li key={event.id} className="border-l border-border-subtle pl-3">
                    <p className="font-medium text-foreground">{event.event_type.replace(/_/g, " ")}</p>
                    <p className="text-muted">{formatDateTime(event.created_at)} · {event.actor_role ?? "system"}</p>
                    {event.notes ? <p className="mt-1 text-secondary">{event.notes}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <h3 className="font-display text-xl text-foreground">Upload &amp; publication history</h3>
            {uploads.length === 0 ? <p className="mt-2 text-xs text-secondary">No YouTube upload records for this work.</p> : (
              <ul className="mt-3 space-y-3 text-xs">
                {uploads.map((upload) => (
                  <li key={upload.id} className="rounded-sm border border-border-subtle bg-surface/50 p-3">
                    <p className="font-medium text-foreground">{upload.status} · {upload.visibility}</p>
                    <p className="mt-1 text-muted">Upload {upload.id} · video {upload.video_id ?? "—"}</p>
                    <p className="mt-1 text-secondary">{upload.title}</p>
                    {upload.upload_error ? <p className="mt-1 text-accent-hover">{upload.upload_error}</p> : null}
                  </li>
                ))}
              </ul>
            )}
            {publicationEvents.length > 0 ? (
              <ul className="mt-4 space-y-2 border-t border-border-subtle pt-3 text-xs">
                {publicationEvents.map((event) => (
                  <li key={event.id} className="text-secondary">{formatDateTime(event.created_at)} · {event.event_type.replace(/_/g, " ")}</li>
                ))}
              </ul>
            ) : null}
          </Card>

          <Card className="p-5">
            <h3 className="font-display text-xl text-foreground">Dispute &amp; removal requests</h3>
            {removalRequests.length === 0 ? <p className="mt-2 text-xs text-secondary">No removal or dispute requests.</p> : (
              <ul className="mt-3 space-y-3 text-xs">
                {removalRequests.map((request) => (
                  <li key={request.id} className="rounded-sm border border-border-subtle bg-surface/50 p-3">
                    <p className="font-medium text-foreground">{request.scope.replace(/_/g, " ")} · {request.reason.replace(/_/g, " ")} · {request.status}</p>
                    <p className="mt-1 text-muted">{formatDateTime(request.created_at)}</p>
                    {request.details ? <p className="mt-1 text-secondary">{request.details}</p> : null}
                    {request.staff_notes ? <p className="mt-1 text-secondary">Staff notes: {request.staff_notes}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { Alert, Card, EmptyState } from "@/components/ui/misc";
import { EmailRequeueButton } from "@/components/admin/email-requeue-button";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { readEmailDeliveryConfig } from "@/lib/email/provider";
import { readOutboxDailyLimit } from "@/lib/email/worker";
import { EMAIL_EVENT_LABELS } from "@/lib/email/templates";
import { formatDateTime, maskEmail } from "@/lib/utils/format";
import type { EmailOutboxRow } from "@/types/domain";

export const metadata: Metadata = { title: "Email delivery" };

const STATUS_ORDER = ["queued", "sending", "sent", "failed"] as const;

const STATUS_TONES: Record<string, string> = {
  queued: "border-[#C9A44C]/45 bg-[#C9A44C]/10 text-[#C9A44C]",
  sending: "border-[#C9A44C]/45 bg-[#C9A44C]/10 text-[#C9A44C]",
  sent: "border-[#D4AF37]/45 bg-[#D4AF37]/10 text-[#D4AF37]",
  failed: "border-[#8F8C84]/50 bg-[#201F1C] text-[#F2EFE9]",
};

export default async function AdminEmailsPage() {
  await requireAdmin();
  const supabase = await createClient();

  const utcDayStart = new Date();
  utcDayStart.setUTCHours(0, 0, 0, 0);
  const [countsRes, rowsRes, dailySentRes] = await Promise.all([
    Promise.all(
      STATUS_ORDER.map(async (status) => {
        const { count } = await supabase
          .from("email_outbox")
          .select("id", { count: "exact", head: true })
          .eq("status", status);
        return [status, count ?? 0] as const;
      }),
    ),
    supabase.from("email_outbox").select("*").order("created_at", { ascending: false }).limit(100),
    supabase
      .from("email_outbox")
      .select("id", { count: "exact", head: true })
      .eq("status", "sent")
      .gte("sent_at", utcDayStart.toISOString()),
  ]);

  const counts = Object.fromEntries(countsRes) as Record<(typeof STATUS_ORDER)[number], number>;
  const dailyLimit = readOutboxDailyLimit();
  const dailySent = dailySentRes.count ?? 0;
  const rows = (rowsRes.data ?? []) as unknown as EmailOutboxRow[];
  const providerConfigured = readEmailDeliveryConfig() !== null;
  const cronConfigured = Boolean((process.env.CRON_SECRET ?? "").trim());

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl text-foreground">Email delivery</h2>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-secondary">
          Transactional emails are queued automatically from in-app notifications (submission received,
          changes requested, approved, rejected, published/unpublished, revision decisions, report updates
          and role changes). Routine new-submission alerts for staff stay in the moderation dashboard and
          are not sent by email. Failed deliveries can be reviewed here and requeued.
          Recipient addresses are masked; private moderator notes are never included in emails.
        </p>
      </div>

      {!providerConfigured ? (
        <Alert tone="warning">
          <strong className="font-medium">Email provider not configured.</strong> Emails stay queued and are
          not sent until <code>RESEND_API_KEY</code> and <code>EMAIL_FROM</code> are set in the server
          environment. See <code>docs/EMAIL_SETUP.md</code>.
        </Alert>
      ) : null}
      {!cronConfigured ? (
        <Alert tone="warning">
          <strong className="font-medium">Worker authentication not configured.</strong> Set{" "}
          <code>CRON_SECRET</code> and schedule an authenticated call to <code>/api/cron/email</code>.
          The endpoint rejects all unauthenticated requests.
        </Alert>
      ) : null}

      {counts.failed > 0 ? (
        <Alert tone="error">
          <strong className="font-medium">{counts.failed} failed email{counts.failed === 1 ? "" : "s"} need review.</strong>{" "}
          Open the failed delivery record, inspect the last error, and requeue only after confirming the
          original attempt was not delivered.
        </Alert>
      ) : null}
      {counts.queued > 25 ? (
        <Alert tone="warning">
          <strong className="font-medium">Email backlog warning.</strong> {counts.queued} emails are queued.
          Check that the worker schedule and provider quota are healthy.
        </Alert>
      ) : null}
      {dailySent >= Math.ceil(dailyLimit * 0.8) ? (
        <Alert tone="warning">
          <strong className="font-medium">Transactional email budget near its daily guardrail.</strong>{" "}
          {dailySent} of {dailyLimit} outbox sends used today (UTC). Sends pause at the limit so provider
          quota remains available for account verification and password resets.
        </Alert>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {STATUS_ORDER.map((status) => (
          <div key={status} className="min-w-0 rounded-md border border-border-subtle bg-card p-4">
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">
              {status === "sent" ? "provider accepted" : status}
            </dt>
            <dd className="mt-2 font-display text-3xl leading-none text-foreground">{counts[status]}</dd>
          </div>
        ))}
        <div className="min-w-0 rounded-md border border-border-subtle bg-card p-4">
          <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Outbox sent today</dt>
          <dd className="mt-2 font-display text-3xl leading-none text-foreground">
            {dailySent}<span className="text-base text-muted">/{dailyLimit}</span>
          </dd>
        </div>
      </dl>
      <p className="text-xs leading-relaxed text-muted">
        <strong className="font-medium text-secondary">Delivery semantics:</strong> &ldquo;provider accepted&rdquo;
        means Resend accepted the message and returned an id. It does not confirm inbox delivery because no
        provider delivery webhook is configured. Provider rate limits/quota exhaustion defer a queued email
        without consuming a retry attempt.
      </p>

      {rows.length === 0 ? (
        <EmptyState
          title="No emails have been queued yet"
          description="When a member triggers a notification, a delivery record appears here. No test or fictional emails are seeded."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="border-b border-border-subtle p-5">
            <h3 className="font-display text-xl text-foreground">Latest 100 delivery records</h3>
            <p className="mt-1 text-xs text-muted">
              Provider: {providerConfigured ? "Resend (configured)" : "not configured"} · Worker auth:{" "}
              {cronConfigured ? "configured" : "not configured"} · /api/cron/email
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-border-subtle bg-surface/60 text-[11px] uppercase tracking-[0.14em] text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Created</th>
                  <th scope="col" className="px-4 py-3 font-medium">Type</th>
                  <th scope="col" className="px-4 py-3 font-medium">Recipient</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 font-medium">Attempts</th>
                  <th scope="col" className="px-4 py-3 font-medium">Last error</th>
                  <th scope="col" className="px-4 py-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {rows.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-secondary">
                      {formatDateTime(row.created_at)}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-foreground">
                        {EMAIL_EVENT_LABELS[row.type] ?? row.type}
                      </p>
                      <p className="mt-0.5 max-w-[220px] truncate text-xs text-muted" title={row.title}>
                        {row.title}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-secondary">{maskEmail(row.recipient_email)}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-xs border px-2 py-0.5 text-[11px] font-medium leading-5 ${
                          STATUS_TONES[row.status] ?? STATUS_TONES.queued
                        }`}
                      >
                        {row.status}
                      </span>
                      {row.sent_at ? (
                        <p className="mt-1 text-[11px] text-muted">{formatDateTime(row.sent_at)}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-secondary">
                      {row.attempts}/{row.max_attempts}
                    </td>
                    <td className="max-w-[240px] px-4 py-3.5 text-xs leading-relaxed text-muted">
                      {row.last_error ? <span className="break-words">{row.last_error}</span> : "—"}
                    </td>
                    <td className="px-4 py-3.5">
                      {row.status === "failed" ? (
                        <EmailRequeueButton emailId={row.id} />
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

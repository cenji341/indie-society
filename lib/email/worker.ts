import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/supabase/env";
import { logServerEvent } from "@/lib/observability/logger";
import { buildNotificationEmail, type RenderedEmail } from "./templates";
import {
  readEmailDeliveryConfig,
  sendEmailWithResend,
  type EmailDeliveryConfig,
  type OutgoingEmail,
  type SendEmailOutcome,
} from "./provider";

export interface EmailOutboxRow {
  id: string;
  user_id: string | null;
  notification_id: string | null;
  recipient_email: string;
  type: string;
  title: string;
  body: string;
  link_path: string | null;
  status: "queued" | "sending" | "sent" | "failed";
  attempts: number;
  max_attempts: number;
  next_attempt_at: string;
  locked_at: string | null;
  last_error: string | null;
  provider_message_id: string | null;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmailWorkerSummary {
  providerConfigured: boolean;
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
  errors: number;
}

export interface EmailWorkerAdminClient {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface EmailWorkerOptions {
  limit?: number;
  admin?: EmailWorkerAdminClient;
  config?: EmailDeliveryConfig | null;
  send?: (email: OutgoingEmail) => Promise<SendEmailOutcome>;
  render?: (row: EmailOutboxRow) => RenderedEmail;
  siteUrl?: string;
  logger?: (level: "info" | "warn" | "error", event: string, fields?: Record<string, unknown>) => void;
}

function retryDelaySeconds(attempts: number): number {
  const exponent = Math.max(0, attempts - 1);
  return Math.min(3600, 60 * 2 ** exponent);
}

/**
 * Claims due outbox rows and attempts delivery once per row.
 * Idempotent by notification_id at enqueue time and by outbox id as the
 * provider idempotency key at send time. Provider/network failures are stored
 * with bounded exponential retry; permanent failures are marked failed for
 * administrator review. Safe to run concurrently (SKIP LOCKED claim RPC).
 */
export async function processEmailOutbox(
  options: EmailWorkerOptions = {},
): Promise<EmailWorkerSummary> {
  const log = options.logger ?? logServerEvent;
  const config =
    options.config === undefined ? readEmailDeliveryConfig() : options.config;
  const sendFn =
    options.send ??
    (config ? (email: OutgoingEmail) => sendEmailWithResend(config, email) : null);

  if (!sendFn) {
    return { providerConfigured: false, claimed: 0, sent: 0, retried: 0, failed: 0, errors: 0 };
  }

  const admin = options.admin ?? (createAdminClient() as unknown as EmailWorkerAdminClient);
  const siteUrl = options.siteUrl ?? getSiteUrl();
  const limit = Math.min(50, Math.max(1, Math.trunc(options.limit ?? 20)));

  const claim = await admin.rpc("claim_email_outbox", { p_limit: limit });
  if (claim.error) {
    log("error", "email_outbox_claim_failed", { error: claim.error.message });
    throw new Error("Unable to claim email outbox rows.");
  }
  const rows = (Array.isArray(claim.data) ? claim.data : []) as EmailOutboxRow[];

  const summary: EmailWorkerSummary = {
    providerConfigured: true,
    claimed: rows.length,
    sent: 0,
    retried: 0,
    failed: 0,
    errors: 0,
  };

  for (const row of rows) {
    try {
      const rendered = options.render
        ? options.render(row)
        : buildNotificationEmail({ notification: row, siteUrl });

      const outcome = await sendFn({
        to: row.recipient_email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: `indie-society-email-${row.id}`,
      });

      if (outcome.ok) {
        const marked = await admin.rpc("mark_email_outbox_sent", {
          p_id: row.id,
          p_provider_message_id: outcome.providerMessageId,
        });
        if (marked.error) {
          summary.errors += 1;
          log("error", "email_outbox_mark_sent_failed", {
            outboxId: row.id,
            type: row.type,
            error: marked.error.message,
          });
        } else {
          summary.sent += 1;
        }
        continue;
      }

      const delay = retryDelaySeconds(row.attempts);
      const marked = await admin.rpc("mark_email_outbox_failed", {
        p_id: row.id,
        p_error: outcome.error,
        p_retryable: outcome.retryable,
        p_retry_delay_seconds: delay,
      });
      if (marked.error) {
        summary.errors += 1;
        log("error", "email_outbox_mark_failed_failed", {
          outboxId: row.id,
          type: row.type,
          error: marked.error.message,
        });
      } else if (outcome.retryable && row.attempts < row.max_attempts) {
        summary.retried += 1;
      } else {
        summary.failed += 1;
      }
      log("warn", "email_delivery_attempt_failed", {
        outboxId: row.id,
        type: row.type,
        attempt: row.attempts,
        maxAttempts: row.max_attempts,
        retryable: outcome.retryable,
        error: outcome.error,
      });
    } catch (error) {
      summary.errors += 1;
      log("error", "email_outbox_processing_error", {
        outboxId: row.id,
        type: row.type,
        error: error instanceof Error ? error.message : "unexpected error",
      });
      // Best-effort release so the row is not stuck in 'sending' until lock expiry.
      try {
        await admin.rpc("mark_email_outbox_failed", {
          p_id: row.id,
          p_error: "processing_error",
          p_retryable: true,
          p_retry_delay_seconds: retryDelaySeconds(row.attempts),
        });
      } catch {
        // Lock recovery in claim_email_outbox will requeue after 15 minutes.
      }
    }
  }

  return summary;
}

export function isEmailWorkerConfigured(): boolean {
  return readEmailDeliveryConfig() !== null;
}

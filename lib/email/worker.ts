import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/supabase/env";
import { logServerEvent } from "@/lib/observability/logger";
import { buildNotificationEmail, type RenderedEmail } from "./templates";
import {
  isReservedRecipientDomain,
  readEmailDeliveryConfig,
  sendEmailWithResend,
  type EmailDeliveryConfig,
  type OutgoingEmail,
  type SendEmailOutcome,
} from "./provider";
import { readLocalEmailSinkConfig, sendEmailToLocalSink } from "./local-sink";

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
  priority?: number;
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
  deferred: number;
  dailySent: number;
  dailyLimit: number;
  quotaBlocked: boolean;
}

export interface EmailWorkerAdminClient {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface EmailWorkerOptions {
  limit?: number;
  dailyLimit?: number;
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

export function readOutboxDailyLimit(raw: string | undefined = process.env.EMAIL_OUTBOX_DAILY_LIMIT): number {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) return 75;
  // Never allow the outbox to consume the full Resend free-tier daily quota:
  // reserve at least 10 sends for Supabase Auth verification/reset messages.
  return Math.min(90, parsed);
}

function readStats(value: unknown): { sentToday: number; queued: number; failed: number } {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const num = (key: string) => {
    const candidate = Number(record[key]);
    return Number.isFinite(candidate) && candidate >= 0 ? candidate : 0;
  };
  return { sentToday: num("sent_today"), queued: num("queued"), failed: num("failed") };
}

/**
 * Claims due outbox rows and attempts delivery once per row.
 * Idempotent by notification_id at enqueue time and by outbox id as the
 * provider idempotency key at send time. Provider/network failures are stored
 * with bounded exponential retry; 429/quota responses defer with a longer
 * delay without consuming a retry attempt; permanent failures are marked failed
 * for administrator review. A daily outbox budget leaves provider quota
 * headroom for authentication/password-reset emails. Safe to run concurrently
 * (SKIP LOCKED claim RPC).
 */
export async function processEmailOutbox(
  options: EmailWorkerOptions = {},
): Promise<EmailWorkerSummary> {
  const log = options.logger ?? logServerEvent;
  const config =
    options.config === undefined ? readEmailDeliveryConfig() : options.config;
  const localSink = options.config === undefined && !options.send ? readLocalEmailSinkConfig() : null;
  const sendFn =
    options.send ??
    (config
      ? (email: OutgoingEmail) => sendEmailWithResend(config, email)
      : localSink
        ? (email: OutgoingEmail) => sendEmailToLocalSink(localSink, email)
        : null);

  const dailyLimit = options.dailyLimit ?? readOutboxDailyLimit();
  if (!sendFn) {
    return {
      providerConfigured: false,
      claimed: 0,
      sent: 0,
      retried: 0,
      failed: 0,
      errors: 0,
      deferred: 0,
      dailySent: 0,
      dailyLimit,
      quotaBlocked: false,
    };
  }

  const admin = options.admin ?? (createAdminClient() as unknown as EmailWorkerAdminClient);
  const siteUrl = options.siteUrl ?? getSiteUrl();
  const limit = Math.min(50, Math.max(1, Math.trunc(options.limit ?? 20)));
  const effectiveDailyLimit = Math.min(90, Math.max(1, Math.trunc(dailyLimit)));

  let dailySent = 0;
  let quotaBlocked = false;
  const stats = await admin.rpc("get_email_outbox_stats", {});
  if (stats.error) {
    // Fail closed: without the daily budget counter the worker must not risk
    // exhausting the provider quota. Durable queued rows are retried next run.
    log("error", "email_outbox_stats_unavailable", { error: stats.error.message });
    throw new Error("Unable to read email outbox stats.");
  }
  const parsed = readStats(stats.data);
  dailySent = parsed.sentToday;
  if (dailySent >= effectiveDailyLimit) {
    quotaBlocked = true;
    log("warn", "email_outbox_daily_budget_reached", {
      dailySent,
      dailyLimit: effectiveDailyLimit,
      queued: parsed.queued,
      failed: parsed.failed,
    });
    return {
      providerConfigured: true,
      claimed: 0,
      sent: 0,
      retried: 0,
      failed: 0,
      errors: 0,
      deferred: 0,
      dailySent,
      dailyLimit: effectiveDailyLimit,
      quotaBlocked,
    };
  }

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
    deferred: 0,
    dailySent,
    dailyLimit: effectiveDailyLimit,
    quotaBlocked,
  };

  for (const row of rows) {
    // Stop mid-batch once the daily budget is exhausted; remaining claimed
    // rows are released back to queued WITHOUT consuming a retry attempt.
    if (dailySent >= effectiveDailyLimit) {
      const deferred = await admin.rpc("defer_email_outbox", {
        p_id: row.id,
        p_reason: "daily_outbox_budget_reached",
        p_delay_seconds: 900,
      });
      if (deferred.error) {
        const fallback = await admin.rpc("mark_email_outbox_failed", {
          p_id: row.id,
          p_error: "daily_outbox_budget_reached",
          p_retryable: true,
          p_retry_delay_seconds: 900,
        });
        if (fallback.error) summary.errors += 1;
      }
      summary.deferred += 1;
      summary.quotaBlocked = true;
      continue;
    }

    try {
      // Never spend provider quota on automated-test/reserved recipient domains.
      if (isReservedRecipientDomain(row.recipient_email)) {
        const marked = await admin.rpc("mark_email_outbox_failed", {
          p_id: row.id,
          p_error: "reserved_test_recipient",
          p_retryable: false,
          p_retry_delay_seconds: 60,
        });
        if (marked.error) summary.errors += 1;
        else summary.failed += 1;
        log("warn", "email_delivery_skipped_reserved_recipient", {
          outboxId: row.id,
          type: row.type,
        });
        continue;
      }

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
          dailySent += 1;
          summary.dailySent = dailySent;
          if (dailySent >= effectiveDailyLimit) summary.quotaBlocked = true;
        }
        continue;
      }

      if (outcome.rateLimited) {
        const delay = Math.min(86400, Math.max(60, outcome.retryAfterSeconds ?? 900));
        const deferred = await admin.rpc("defer_email_outbox", {
          p_id: row.id,
          p_reason: outcome.error,
          p_delay_seconds: delay,
        });
        if (deferred.error) {
          const fallback = await admin.rpc("mark_email_outbox_failed", {
            p_id: row.id,
            p_error: outcome.error,
            p_retryable: true,
            p_retry_delay_seconds: delay,
          });
          if (fallback.error) summary.errors += 1;
          else summary.retried += 1;
        } else {
          summary.deferred += 1;
        }
        log("warn", "email_delivery_deferred_rate_limit", {
          outboxId: row.id,
          type: row.type,
          delaySeconds: delay,
          error: outcome.error,
        });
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
  return readEmailDeliveryConfig() !== null || readLocalEmailSinkConfig() !== null;
}

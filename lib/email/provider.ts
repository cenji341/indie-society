import { resolveAppEnvironment } from "@/lib/config/environment";

export interface EmailDeliveryConfig {
  provider: "resend";
  apiKey: string;
  from: string;
  replyTo: string | null;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
}

export type SendEmailOutcome =
  | { ok: true; providerMessageId: string | null }
  | {
      ok: false;
      retryable: boolean;
      error: string;
      rateLimited?: boolean;
      retryAfterSeconds?: number;
    };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Reserved/automated-test recipient domains must never consume provider quota.
 * `.test`, `.invalid`, `.example`, `example.com/org/net`, localhost and the
 * disposable domain used by repository QA scripts are non-production inboxes.
 */
export function isReservedRecipientDomain(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@").pop() ?? "";
  if (!domain) return true;
  return (
    domain.endsWith(".test") ||
    domain.endsWith(".invalid") ||
    domain.endsWith(".example") ||
    domain.endsWith(".localhost") ||
    domain === "example.com" ||
    domain === "example.org" ||
    domain === "example.net" ||
    domain === "localhost" ||
    domain === "guerrillamailblock.com" ||
    domain === "guerrillamail.com" ||
    domain === "sharklasers.com" ||
    domain === "grr.la" ||
    domain === "mailinator.com" ||
    domain === "yopmail.com"
  );
}

export function readEmailDeliveryConfig(
  env: Record<string, string | undefined> = process.env,
): EmailDeliveryConfig | null {
  // Real Resend delivery is production-only. Development, test and staging
  // environments never fall back to production Resend credentials even if a
  // stray key is present in the process environment.
  let environment;
  try {
    environment = resolveAppEnvironment(env);
  } catch {
    return null;
  }
  if (environment !== "production") return null;
  const apiKey = (env.RESEND_API_KEY ?? "").trim();
  const from = (env.EMAIL_FROM ?? "").trim();
  if (!apiKey || !from) return null;
  // Require either a bare valid address or "Display Name <address>".
  const addressMatch = from.match(/<([^<>]+)>$/);
  const address = (addressMatch ? addressMatch[1] : from).trim();
  if (!EMAIL_PATTERN.test(address)) return null;
  const replyToRaw = (env.EMAIL_REPLY_TO ?? "").trim();
  const replyTo = replyToRaw && EMAIL_PATTERN.test(replyToRaw) ? replyToRaw : null;
  return { provider: "resend", apiKey, from, replyTo };
}

function retryAfterSeconds(response: Response, providerMessage: string): number {
  const header = response.headers.get("retry-after");
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(86400, Math.max(60, Math.ceil(seconds)));
    const date = Date.parse(header);
    if (Number.isFinite(date)) {
      const delta = Math.ceil((date - Date.now()) / 1000);
      if (delta > 0) return Math.min(86400, Math.max(60, delta));
    }
  }
  // Resend daily quota exhaustion should wait hours, not seconds. Generic rate
  // limits defer for 15 minutes so the scheduled worker does not hammer it.
  return /daily|quota/i.test(providerMessage) ? 21600 : 900;
}

/**
 * Sends one email through Resend's HTTPS API. No SDK dependency and no secret
 * is ever logged. Returns a typed retryable/permanent/rate-limited outcome so
 * the worker can retry with backoff, defer during quota exhaustion, or mark the
 * delivery failed. Provider acceptance is tracked as `sent`/accepted only; it
 * is not represented as inbox delivery without a webhook.
 */
export async function sendEmailWithResend(
  config: EmailDeliveryConfig,
  email: OutgoingEmail,
  fetchImpl: typeof fetch = fetch,
): Promise<SendEmailOutcome> {
  if (!EMAIL_PATTERN.test(email.to)) {
    return { ok: false, retryable: false, error: "invalid_recipient" };
  }
  if (isReservedRecipientDomain(email.to)) {
    return { ok: false, retryable: false, error: "reserved_test_recipient" };
  }

  const payload: Record<string, unknown> = {
    from: config.from,
    to: [email.to],
    subject: email.subject,
    html: email.html,
    text: email.text,
  };
  if (config.replyTo) payload.reply_to = config.replyTo;

  let response: Response;
  try {
    response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": email.idempotencyKey.slice(0, 200),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return { ok: false, retryable: true, error: "network_error_contacting_provider" };
  }

  const raw = await response.text().catch(() => "");
  let parsed: Record<string, unknown> | null = null;
  try {
    const candidate = JSON.parse(raw);
    if (candidate && typeof candidate === "object") parsed = candidate as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (response.ok) {
    const id = typeof parsed?.id === "string" ? parsed.id.slice(0, 200) : null;
    return { ok: true, providerMessageId: id };
  }

  const providerMessage =
    (typeof parsed?.message === "string" && parsed.message) ||
    (typeof parsed?.error === "string" && parsed.error) ||
    "provider_rejected_request";
  const status = response.status;
  const rateLimited = status === 429;
  const retryable = status === 408 || status === 425 || status === 429 || status >= 500;
  const outcome: SendEmailOutcome = {
    ok: false,
    retryable,
    error: `provider_${status}: ${providerMessage.replace(/\s+/g, " ").slice(0, 220)}`,
  };
  if (rateLimited) {
    (outcome as Extract<SendEmailOutcome, { ok: false }>).rateLimited = true;
    (outcome as Extract<SendEmailOutcome, { ok: false }>).retryAfterSeconds = retryAfterSeconds(response, providerMessage);
  }
  return outcome;
}

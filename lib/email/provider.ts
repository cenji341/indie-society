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
  | { ok: false; retryable: boolean; error: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function readEmailDeliveryConfig(
  env: Record<string, string | undefined> = process.env,
): EmailDeliveryConfig | null {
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

/**
 * Sends one email through Resend's HTTPS API. No SDK dependency and no secret
 * is ever logged. Returns a typed retryable/permanent outcome so the worker can
 * decide whether to retry with backoff or mark the delivery failed.
 */
export async function sendEmailWithResend(
  config: EmailDeliveryConfig,
  email: OutgoingEmail,
  fetchImpl: typeof fetch = fetch,
): Promise<SendEmailOutcome> {
  if (!EMAIL_PATTERN.test(email.to)) {
    return { ok: false, retryable: false, error: "invalid_recipient" };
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
  const retryable = status === 408 || status === 425 || status === 429 || status >= 500;
  return {
    ok: false,
    retryable,
    error: `provider_${status}: ${providerMessage.replace(/\s+/g, " ").slice(0, 220)}`,
  };
}

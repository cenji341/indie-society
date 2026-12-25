import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { resolveAppEnvironment } from "@/lib/config/environment";
import type { OutgoingEmail, SendEmailOutcome } from "./provider";

export interface LocalEmailSinkConfig {
  provider: "local-file";
  directory: string;
}

/**
 * Cloudflare Workers (workerd) cannot write the Node filesystem. Development
 * previews in workerd still exercise the real templates and outbox state
 * machine; they acknowledge the local send without touching Resend and without
 * attempting a failing fs write.
 */
export function isWorkersRuntime(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

/**
 * Local email catcher ("file" transport). Enabled only outside production when
 * EMAIL_DELIVERY_MODE=file. Emails are rendered through the real templates and
 * written as .json/.html previews under EMAIL_CATCHER_DIR (default .local/mail),
 * so development and automated tests can inspect subject/recipient/body without
 * contacting Resend or delivering to a real inbox.
 */
export function readLocalEmailSinkConfig(env: Record<string, string | undefined> = process.env): LocalEmailSinkConfig | null {
  let environment;
  try {
    environment = resolveAppEnvironment(env);
  } catch {
    return null;
  }
  if (environment === "production") return null;
  if ((env.EMAIL_DELIVERY_MODE ?? "").trim().toLowerCase() !== "file") return null;
  const directory = (env.EMAIL_CATCHER_DIR ?? ".local/mail").trim() || ".local/mail";
  if (isWorkersRuntime()) {
    return { provider: "local-file", directory };
  }
  try {
    return { provider: "local-file", directory: path.resolve(/* turbopackIgnore: true */ process.cwd(), directory) };
  } catch {
    return { provider: "local-file", directory };
  }
}

export async function sendEmailToLocalSink(
  config: LocalEmailSinkConfig,
  email: OutgoingEmail,
  env: Record<string, string | undefined> = process.env,
): Promise<SendEmailOutcome> {
  if (resolveAppEnvironment(env) === "production") {
    return { ok: false, retryable: false, error: "local_email_sink_forbidden_in_production" };
  }
  const id = crypto.randomUUID();
  if (isWorkersRuntime()) {
    // No filesystem in workerd; outbox state still advances so previews and
    // staging-like verification can exercise retries/idempotency safely.
    return { ok: true, providerMessageId: `local-workers-${id}` };
  }
  const safeStamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = `${safeStamp}-${id.slice(0, 8)}`;
  try {
    await fs.mkdir(config.directory, { recursive: true });
    const payload = {
      id,
      createdAt: new Date().toISOString(),
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
      idempotencyKey: email.idempotencyKey,
      transport: "local-file",
    };
    await fs.writeFile(path.join(config.directory, `${base}.json`), JSON.stringify(payload, null, 2), "utf8");
    await fs.writeFile(path.join(config.directory, `${base}.html`), email.html, "utf8");
    return { ok: true, providerMessageId: `local-${id}` };
  } catch {
    return { ok: false, retryable: true, error: "local_email_sink_write_failed" };
  }
}

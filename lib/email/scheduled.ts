/**
 * Cloudflare scheduled email dispatch helper.
 *
 * The scheduled Worker entry delegates to the existing authenticated
 * `/api/cron/email` route handler with the `CRON_SECRET` header. The scheduler
 * is explicitly opt-in per Worker via EMAIL_SCHEDULER_ENABLED=true so production
 * Cloudflare cron cannot run alongside the Netlify scheduler before cutover.
 */
export interface EmailSchedulerEnv {
  EMAIL_SCHEDULER_ENABLED?: string | null;
  CRON_SECRET?: string | null;
}

export interface EmailSchedulerResult {
  ran: boolean;
  reason?: "disabled" | "missing_cron_secret" | "request_failed";
  status?: number;
}

export function isEmailSchedulerEnabled(env: EmailSchedulerEnv): boolean {
  return (env.EMAIL_SCHEDULER_ENABLED ?? "").trim().toLowerCase() === "true";
}

export function buildScheduledEmailRequest(cronSecret: string, limit = 20): Request {
  const safeLimit = Math.min(50, Math.max(1, Math.trunc(limit)));
  return new Request(`https://indie-society.internal/api/cron/email?limit=${safeLimit}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cronSecret}`,
      "x-indie-society-scheduler": "cloudflare-cron",
    },
  });
}

export async function runScheduledEmail(
  env: EmailSchedulerEnv,
  fetchImpl: (request: Request, env: unknown, ctx: unknown) => Promise<Response>,
  ctx?: unknown,
): Promise<EmailSchedulerResult> {
  if (!isEmailSchedulerEnabled(env)) return { ran: false, reason: "disabled" };
  const secret = (env.CRON_SECRET ?? "").trim();
  if (!secret) return { ran: false, reason: "missing_cron_secret" };
  try {
    const response = await fetchImpl(buildScheduledEmailRequest(secret), env, ctx);
    return { ran: true, status: response.status };
  } catch {
    return { ran: false, reason: "request_failed" };
  }
}

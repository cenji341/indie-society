/**
 * Netlify Scheduled Function: invokes the authenticated transactional email
 * worker every 5 minutes on the published production deploy.
 *
 * The worker endpoint (/api/cron/email) still requires the server-only
 * CRON_SECRET Bearer token and handles idempotent outbox claiming, retries,
 * and failure logging; this function only triggers it. No secrets are logged.
 */
export default async function scheduledEmailWorker() {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) {
    console.error("email-worker schedule skipped: CRON_SECRET is not configured");
    return;
  }
  const siteUrl = (process.env.URL ?? "https://indiesociety.online").trim().replace(/\/+$/, "");
  try {
    const response = await fetch(`${siteUrl}/api/cron/email?limit=20`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(20000),
    });
    const text = await response.text().catch(() => "");
    let summary: Record<string, unknown> = {};
    try {
      summary = JSON.parse(text);
    } catch {
      summary = {};
    }
    console.log(
      JSON.stringify({
        event: "scheduled_email_worker",
        status: response.status,
        ok: Boolean(summary.ok),
        error: typeof summary.error === "string" ? summary.error : null,
        claimed: typeof summary.claimed === "number" ? summary.claimed : null,
        sent: typeof summary.sent === "number" ? summary.sent : null,
        retried: typeof summary.retried === "number" ? summary.retried : null,
        deferred: typeof summary.deferred === "number" ? summary.deferred : null,
        failed: typeof summary.failed === "number" ? summary.failed : null,
        dailySent: typeof summary.dailySent === "number" ? summary.dailySent : null,
        dailyLimit: typeof summary.dailyLimit === "number" ? summary.dailyLimit : null,
        quotaBlocked: typeof summary.quotaBlocked === "boolean" ? summary.quotaBlocked : null,
      }),
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "scheduled_email_worker_failed",
        error: error instanceof Error ? error.message.slice(0, 160) : "unknown error",
      }),
    );
  }
}

export const config = {
  schedule: "*/5 * * * *",
};

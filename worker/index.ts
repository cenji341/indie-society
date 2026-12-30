import handler from "vinext/server/fetch-handler";
import { runScheduledEmail, type EmailSchedulerEnv } from "@/lib/email/scheduled";
import { handleMediaRequest, type MediaWorkerEnv } from "./media";
import { canonicalProductionRedirect } from "./canonical";
import { withPublicMediaRuntime, type PublicMediaRuntimeEnv } from "@/lib/media/publication-runtime";

type WorkerEnv = EmailSchedulerEnv & MediaWorkerEnv & PublicMediaRuntimeEnv & Record<string, unknown>;

interface WorkerContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

interface ScheduledEvent {
  scheduledTime: number;
  cron: string;
  noRetry(): void;
}

/**
 * Cloudflare Worker entry for Indie Society.
 *
 * Requests are handled by vinext (Next.js App Router), except `/media/...`
 * public Supabase Storage images which are read-through transformed via the
 * Cloudflare Images binding. The scheduled handler runs every 5 minutes
 * (configured by the Cloudflare Cron Trigger) and only processes the existing
 * Supabase email outbox when EMAIL_SCHEDULER_ENABLED is explicitly "true".
 * Production stays on the Netlify scheduler until cutover.
 */
const worker = {
  async fetch(request: Request, env: WorkerEnv, ctx: WorkerContext): Promise<Response> {
    const url = new URL(request.url);
    // Canonical HTTPS apex: preserve paths/queries and match the previous host
    // redirect contract when both apex and www custom domains are attached.
    const canonicalRedirect = canonicalProductionRedirect(url);
    if (canonicalRedirect) {
      return new Response(null, {
        status: 301,
        headers: { Location: canonicalRedirect, "Cache-Control": "no-store" },
      });
    }
    if (url.pathname === "/media" || url.pathname.startsWith("/media/")) {
      return handleMediaRequest(request, env, ctx);
    }
    return withPublicMediaRuntime(env, () => handler.fetch(request, env as never, ctx as never));
  },

  async scheduled(_controller: ScheduledEvent, env: WorkerEnv, ctx: WorkerContext): Promise<void> {
    const task = runScheduledEmail(
      env,
      (request, runtimeEnv, executionCtx) =>
        handler.fetch(request, runtimeEnv as WorkerEnv, executionCtx as never),
      ctx,
    ).then((result) => {
      if (!result.ran) {
        if (result.reason === "request_failed") {
          console.error(
            JSON.stringify({
              level: "error",
              event: "scheduled_email_failed",
              timestamp: new Date().toISOString(),
            }),
          );
        }
        return;
      }
      if (result.status !== undefined && result.status >= 500) {
        console.error(
          JSON.stringify({
            level: "error",
            event: "scheduled_email_non_2xx",
            status: result.status,
            timestamp: new Date().toISOString(),
          }),
        );
      }
    });
    ctx.waitUntil(task);
  },
};

export default worker;

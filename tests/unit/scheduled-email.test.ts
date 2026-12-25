import { describe, expect, it, vi } from "vitest";
import {
  buildScheduledEmailRequest,
  isEmailSchedulerEnabled,
  runScheduledEmail,
} from "@/lib/email/scheduled";

describe("Cloudflare scheduled email dispatch", () => {
  it("is disabled unless EMAIL_SCHEDULER_ENABLED=true", () => {
    expect(isEmailSchedulerEnabled({})).toBe(false);
    expect(isEmailSchedulerEnabled({ EMAIL_SCHEDULER_ENABLED: "false" })).toBe(false);
    expect(isEmailSchedulerEnabled({ EMAIL_SCHEDULER_ENABLED: "1" })).toBe(false);
    expect(isEmailSchedulerEnabled({ EMAIL_SCHEDULER_ENABLED: " TRUE " })).toBe(true);
  });

  it("calls the authenticated cron route with a bounded limit", async () => {
    const request = buildScheduledEmailRequest("cron-secret-value", 999);
    expect(request.method).toBe("POST");
    expect(request.url).toBe("https://indie-society.internal/api/cron/email?limit=50");
    expect(request.headers.get("authorization")).toBe("Bearer cron-secret-value");
    expect(request.headers.get("x-indie-society-scheduler")).toBe("cloudflare-cron");

    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const result = await runScheduledEmail(
      { EMAIL_SCHEDULER_ENABLED: "true", CRON_SECRET: "cron-secret-value" },
      fetchImpl,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ran: true, status: 200 });
  });

  it("does nothing when disabled or missing the cron secret", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(await runScheduledEmail({ EMAIL_SCHEDULER_ENABLED: "false", CRON_SECRET: "x" }, fetchImpl)).toEqual({
      ran: false,
      reason: "disabled",
    });
    expect(await runScheduledEmail({ EMAIL_SCHEDULER_ENABLED: "true", CRON_SECRET: "" }, fetchImpl)).toEqual({
      ran: false,
      reason: "missing_cron_secret",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports request failures without throwing", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("boom");
    });
    expect(
      await runScheduledEmail({ EMAIL_SCHEDULER_ENABLED: "true", CRON_SECRET: "x" }, fetchImpl),
    ).toEqual({ ran: false, reason: "request_failed" });
  });
});

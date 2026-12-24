import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

vi.mock("server-only", () => ({}));

import { buildNotificationEmail, escapeHtml } from "@/lib/email/templates";
import {
  isReservedRecipientDomain,
  readEmailDeliveryConfig,
  sendEmailWithResend,
} from "@/lib/email/provider";
import { readLocalEmailSinkConfig, sendEmailToLocalSink } from "@/lib/email/local-sink";
import {
  processEmailOutbox,
  readOutboxDailyLimit,
  type EmailOutboxRow,
} from "@/lib/email/worker";
import type { OutgoingEmail, SendEmailOutcome } from "@/lib/email/provider";

const CONFIG = {
  provider: "resend" as const,
  apiKey: "re_test_key_value",
  from: "Indie Society <hello@indiesociety.example>",
  replyTo: null,
};

const DELIVERABLE_EMAIL = "member@indiesociety-mail.org";

function row(overrides: Partial<EmailOutboxRow> = {}): EmailOutboxRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    user_id: "22222222-2222-4222-8222-222222222222",
    notification_id: "33333333-3333-4333-8333-333333333333",
    recipient_email: DELIVERABLE_EMAIL,
    type: "submission_received",
    title: "Submission received",
    body: "Your film is now queued for moderator review.",
    link_path: "/dashboard/films",
    status: "queued",
    attempts: 0,
    max_attempts: 4,
    next_attempt_at: new Date().toISOString(),
    locked_at: null,
    last_error: null,
    provider_message_id: null,
    sent_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

function fakeAdmin(
  rows: EmailOutboxRow[],
  stats: Record<string, number> = { sent_today: 0, queued: rows.length, failed: 0 },
) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  return {
    calls,
    admin: {
      async rpc(fn: string, args: Record<string, unknown>) {
        calls.push({ fn, args });
        if (fn === "get_email_outbox_stats") return { data: stats, error: null };
        if (fn === "claim_email_outbox") return { data: rows, error: null };
        if (fn === "mark_email_outbox_sent") return { data: null, error: null };
        if (fn === "mark_email_outbox_failed") return { data: null, error: null };
        if (fn === "defer_email_outbox") return { data: null, error: null };
        return { data: null, error: { message: `unexpected rpc ${fn}` } };
      },
    },
  };
}

describe("email templates", () => {
  it("escapes HTML special characters", () => {
    expect(escapeHtml(`<script>alert("x") & 'y'</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;) &amp; &#39;y&#39;&lt;/script&gt;",
    );
  });

  it("renders a branded, escaped notification email without private moderation fields", () => {
    const rendered = buildNotificationEmail({
      siteUrl: "https://indiesociety.example/",
      notification: {
        type: "changes_requested",
        title: "Changes requested: <b>Draft</b>",
        body: "Please update the poster.\nUse &amp; signs carefully.",
        link_path: "/dashboard/films/abc",
        // @ts-expect-error verifying extra internal fields are ignored at runtime
        private_notes: "SECRET MODERATOR NOTE",
      },
    });
    expect(rendered.subject).toContain("Changes requested: <b>Draft</b>");
    expect(rendered.html).toContain("<!doctype html>");
    expect(rendered.html).toContain("https://indiesociety.example/dashboard/films/abc");
    expect(rendered.html).toContain("&lt;b&gt;Draft&lt;/b&gt;");
    expect(rendered.html).not.toContain("<b>Draft</b>");
    expect(rendered.html).not.toContain("SECRET MODERATOR NOTE");
    expect(rendered.text).toContain("Please update the poster.");
    expect(rendered.text).toContain("https://indiesociety.example/dashboard/films/abc");
    expect(rendered.text).not.toContain("SECRET MODERATOR NOTE");
    expect(rendered.text).not.toContain("private_notes");
    expect(rendered.html).toContain("#D4AF37");
    expect(rendered.html).toContain("#0E0E0D");
  });

  it("rejects unsafe or non-local notification links", () => {
    for (const link of ["https://evil.example/phish", "//evil.example", "javascript:alert(1)", "/\\evil.example", "/ok\nbad"]) {
      const rendered = buildNotificationEmail({
        siteUrl: "https://indiesociety.example",
        notification: { type: "report_updated", title: "Update", body: "Body", link_path: link },
      });
      expect(rendered.actionUrl).toBe("https://indiesociety.example/dashboard/notifications");
    }
  });

  it("falls back to the local site URL when misconfigured and limits body length", () => {
    const rendered = buildNotificationEmail({
      siteUrl: "not-a-url",
      notification: { type: "role_changed", title: "Role updated", body: "x".repeat(5000), link_path: null },
    });
    expect(rendered.actionUrl).toBe("http://localhost:3000/dashboard/notifications");
    expect(rendered.text.length).toBeLessThan(6000);
    expect(rendered.subject.length).toBeLessThanOrEqual(180);
  });
});

describe("Resend provider adapter", () => {
  it("reads config only in production when api key and valid sender are present", () => {
    const prod = { APP_ENV: "production" };
    expect(readEmailDeliveryConfig(prod)).toBeNull();
    expect(readEmailDeliveryConfig({ ...prod, RESEND_API_KEY: "re_x", EMAIL_FROM: "not-an-email" })).toBeNull();
    expect(readEmailDeliveryConfig({ ...prod, RESEND_API_KEY: "re_x", EMAIL_FROM: "hello@indiesociety.example" })).toEqual({
      provider: "resend",
      apiKey: "re_x",
      from: "hello@indiesociety.example",
      replyTo: null,
    });
    expect(
      readEmailDeliveryConfig({
        ...prod,
        RESEND_API_KEY: "re_x",
        EMAIL_FROM: "Indie Society <hello@indiesociety.example>",
        EMAIL_REPLY_TO: "invalid",
      })?.replyTo,
    ).toBeNull();
  });

  it("never falls back to Resend credentials outside production", () => {
    for (const appEnv of ["development", "test", "staging"]) {
      expect(
        readEmailDeliveryConfig({
          APP_ENV: appEnv,
          RESEND_API_KEY: "re_production_key",
          EMAIL_FROM: "Indie Society <notifications@indiesociety.online>",
        }),
      ).toBeNull();
    }
  });

  it("uses a local file catcher outside production and refuses it in production", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "indie-mail-"));
    try {
      const config = readLocalEmailSinkConfig({
        APP_ENV: "development",
        EMAIL_DELIVERY_MODE: "file",
        EMAIL_CATCHER_DIR: dir,
      });
      expect(config).toEqual({ provider: "local-file", directory: path.resolve(dir) });
      const outcome = await sendEmailToLocalSink(config!, {
        to: "dev.viewer@example.invalid",
        subject: "Local catcher test",
        html: "<p>Hello catcher</p>",
        text: "Hello catcher",
        idempotencyKey: "local-test-1",
      });
      expect(outcome.ok).toBe(true);
      if (outcome.ok) expect(outcome.providerMessageId).toMatch(/^local-/);
      const files = await fs.readdir(dir);
      expect(files.some((file) => file.endsWith(".json"))).toBe(true);
      expect(files.some((file) => file.endsWith(".html"))).toBe(true);
      const jsonFile = files.find((file) => file.endsWith(".json"))!;
      const payload = JSON.parse(await fs.readFile(path.join(dir, jsonFile), "utf8"));
      expect(payload).toMatchObject({
        to: "dev.viewer@example.invalid",
        subject: "Local catcher test",
        transport: "local-file",
      });
      expect(
        readLocalEmailSinkConfig({ APP_ENV: "production", EMAIL_DELIVERY_MODE: "file", EMAIL_CATCHER_DIR: dir }),
      ).toBeNull();
      const forbidden = await sendEmailToLocalSink(
        { provider: "local-file", directory: dir },
        { to: "x@example.org", subject: "s", html: "h", text: "t", idempotencyKey: "k" },
        { APP_ENV: "production" },
      );
      expect(forbidden).toEqual({ ok: false, retryable: false, error: "local_email_sink_forbidden_in_production" });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("blocks reserved test/example/disposable recipient domains before any provider request", () => {
    for (const email of [
      "qa@indiesociety.test",
      "qa@example.com",
      "qa@example.org",
      "qa@example.net",
      "qa@sub.example",
      "qa@host.invalid",
      "qa@guerrillamailblock.com",
      "qa@mailinator.com",
    ]) {
      expect(isReservedRecipientDomain(email), email).toBe(true);
    }
    expect(isReservedRecipientDomain(DELIVERABLE_EMAIL)).toBe(false);
  });

  it("refuses reserved recipients without calling fetch", async () => {
    const fetchMock = vi.fn();
    const outcome = await sendEmailWithResend(
      CONFIG,
      {
        to: "qa@indiesociety.test",
        subject: "Hello",
        html: "<p>Hi</p>",
        text: "Hi",
        idempotencyKey: "key",
      },
      fetchMock as unknown as typeof fetch,
    );
    expect(outcome).toEqual({ ok: false, retryable: false, error: "reserved_test_recipient" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the email with an idempotency key and maps success", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "re_msg_123" }), { status: 200 }));
    const outcome = await sendEmailWithResend(
      { ...CONFIG, replyTo: "reply@indiesociety.example" },
      {
        to: DELIVERABLE_EMAIL,
        subject: "Hello",
        html: "<p>Hi</p>",
        text: "Hi",
        idempotencyKey: "indie-society-email-row-1",
      },
      fetchMock as unknown as typeof fetch,
    );
    expect(outcome).toEqual({ ok: true, providerMessageId: "re_msg_123" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test_key_value");
    expect(headers["Idempotency-Key"]).toBe("indie-society-email-row-1");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      from: CONFIG.from,
      to: [DELIVERABLE_EMAIL],
      subject: "Hello",
      html: "<p>Hi</p>",
      text: "Hi",
      reply_to: "reply@indiesociety.example",
    });
  });

  it("classifies provider/network failures and honours 429 retry/quota guidance", async () => {
    const email: OutgoingEmail = {
      to: DELIVERABLE_EMAIL,
      subject: "Hello",
      html: "<p>Hi</p>",
      text: "Hi",
      idempotencyKey: "key",
    };
    const rateLimited = await sendEmailWithResend(
      CONFIG,
      email,
      vi.fn(async () => new Response(JSON.stringify({ message: "Too many requests" }), { status: 429 })) as unknown as typeof fetch,
    );
    expect(rateLimited).toEqual({
      ok: false,
      retryable: true,
      error: "provider_429: Too many requests",
      rateLimited: true,
      retryAfterSeconds: 900,
    });

    const retryAfter = await sendEmailWithResend(
      CONFIG,
      email,
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "Slow down" }), {
            status: 429,
            headers: { "Retry-After": "120" },
          }),
      ) as unknown as typeof fetch,
    );
    expect(retryAfter).toMatchObject({ ok: false, rateLimited: true, retryAfterSeconds: 120 });

    const dailyQuota = await sendEmailWithResend(
      CONFIG,
      email,
      vi.fn(async () => new Response(JSON.stringify({ message: "Daily quota exceeded" }), { status: 429 })) as unknown as typeof fetch,
    );
    expect(dailyQuota).toMatchObject({ ok: false, rateLimited: true, retryAfterSeconds: 21600 });

    const badRequest = await sendEmailWithResend(
      CONFIG,
      email,
      vi.fn(async () => new Response(JSON.stringify({ message: "Invalid from" }), { status: 422 })) as unknown as typeof fetch,
    );
    expect(badRequest).toEqual({ ok: false, retryable: false, error: "provider_422: Invalid from" });

    const network = await sendEmailWithResend(
      CONFIG,
      email,
      vi.fn(async () => {
        throw new Error("socket closed");
      }) as unknown as typeof fetch,
    );
    expect(network).toEqual({ ok: false, retryable: true, error: "network_error_contacting_provider" });

    const badGateway = await sendEmailWithResend(
      CONFIG,
      email,
      vi.fn(async () => new Response("<html>bad gateway</html>", { status: 502 })) as unknown as typeof fetch,
    );
    expect(badGateway.ok).toBe(false);
    if (!badGateway.ok) expect(badGateway.retryable).toBe(true);
    expect(badGateway).not.toHaveProperty("error", expect.stringContaining("re_test_key_value"));
  });
});

describe("email outbox worker", () => {
  it("returns not-configured without touching the database when no provider or sender exists", async () => {
    const { admin, calls } = fakeAdmin([row()]);
    const summary = await processEmailOutbox({ admin, config: null });
    expect(summary).toEqual({
      providerConfigured: false,
      claimed: 0,
      sent: 0,
      retried: 0,
      failed: 0,
      errors: 0,
      deferred: 0,
      dailySent: 0,
      dailyLimit: 75,
      quotaBlocked: false,
    });
    expect(calls).toHaveLength(0);
  });

  it("clamps the daily outbox budget to reserve Resend headroom for auth email", () => {
    expect(readOutboxDailyLimit(undefined)).toBe(75);
    expect(readOutboxDailyLimit("bad")).toBe(75);
    expect(readOutboxDailyLimit("50")).toBe(50);
    expect(readOutboxDailyLimit("100")).toBe(90);
    expect(readOutboxDailyLimit("0")).toBe(75);
  });

  it("claims due rows, renders them with the site URL and marks sent with an idempotency key", async () => {
    const { admin, calls } = fakeAdmin([row()]);
    const sent: OutgoingEmail[] = [];
    const summary = await processEmailOutbox({
      admin,
      send: async (email) => {
        sent.push(email);
        return { ok: true, providerMessageId: "re_msg_1" };
      },
      siteUrl: "https://indiesociety.example",
      logger: () => {},
    });
    expect(summary).toEqual({
      providerConfigured: true,
      claimed: 1,
      sent: 1,
      retried: 0,
      failed: 0,
      errors: 0,
      deferred: 0,
      dailySent: 1,
      dailyLimit: 75,
      quotaBlocked: false,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: DELIVERABLE_EMAIL, idempotencyKey: `indie-society-email-${row().id}` });
    expect(sent[0].html).toContain("https://indiesociety.example/dashboard/films");
    expect(calls.map((call) => call.fn)).toEqual([
      "get_email_outbox_stats",
      "claim_email_outbox",
      "mark_email_outbox_sent",
    ]);
    expect(calls[2].args).toMatchObject({ p_id: row().id, p_provider_message_id: "re_msg_1" });
  });

  it("does not claim rows once the daily transactional budget is reached", async () => {
    const { admin, calls } = fakeAdmin([row()], { sent_today: 75, queued: 4, failed: 0 });
    const summary = await processEmailOutbox({
      admin,
      dailyLimit: 75,
      send: async () => ({ ok: true, providerMessageId: "unexpected" }),
      logger: () => {},
    });
    expect(summary).toMatchObject({
      providerConfigured: true,
      claimed: 0,
      sent: 0,
      deferred: 0,
      dailySent: 75,
      dailyLimit: 75,
      quotaBlocked: true,
    });
    expect(calls.map((call) => call.fn)).toEqual(["get_email_outbox_stats"]);
  });

  it("defers mid-batch rows released by the daily cap without consuming retry attempts", async () => {
    const { admin, calls } = fakeAdmin(
      [row({ id: "row-1" }), row({ id: "row-2" })],
      { sent_today: 0, queued: 2, failed: 0 },
    );
    let sentCount = 0;
    const summary = await processEmailOutbox({
      admin,
      dailyLimit: 1,
      send: async () => {
        sentCount += 1;
        return { ok: true, providerMessageId: "re_msg_1" };
      },
      logger: () => {},
    });
    expect(sentCount).toBe(1);
    expect(summary).toMatchObject({ sent: 1, deferred: 1, quotaBlocked: true });
    expect(calls.some((call) => call.fn === "mark_email_outbox_failed")).toBe(false);
    const deferred = calls.find((call) => call.fn === "defer_email_outbox");
    expect(deferred?.args).toMatchObject({
      p_id: "row-2",
      p_reason: "daily_outbox_budget_reached",
      p_delay_seconds: 900,
    });
  });

  it("defers provider 429 responses without burning an attempt", async () => {
    const { admin, calls } = fakeAdmin([row({ attempts: 1 })]);
    const summary = await processEmailOutbox({
      admin,
      send: async () => ({
        ok: false,
        retryable: true,
        rateLimited: true,
        retryAfterSeconds: 600,
        error: "provider_429: Too many requests",
      }),
      logger: () => {},
    });
    expect(summary).toMatchObject({ sent: 0, deferred: 1, retried: 0, failed: 0, errors: 0 });
    expect(calls.map((call) => call.fn)).toEqual([
      "get_email_outbox_stats",
      "claim_email_outbox",
      "defer_email_outbox",
    ]);
    expect(calls[2].args).toMatchObject({ p_delay_seconds: 600 });
  });

  it("never calls the provider for reserved test recipients", async () => {
    const testRow = row({ recipient_email: "qa@indiesociety.test" });
    const { admin, calls } = fakeAdmin([testRow]);
    const send = vi.fn(async () => ({ ok: true, providerMessageId: "unexpected" }) as SendEmailOutcome);
    const summary = await processEmailOutbox({ admin, send, logger: () => {} });
    expect(send).not.toHaveBeenCalled();
    expect(summary).toMatchObject({ sent: 0, failed: 1, errors: 0 });
    expect(calls[2]).toMatchObject({
      fn: "mark_email_outbox_failed",
      args: { p_id: testRow.id, p_error: "reserved_test_recipient", p_retryable: false },
    });
  });

  it("requeues retryable failures with exponential backoff and caps at max attempts", async () => {
    const retryableRow = row({ attempts: 1, max_attempts: 4 });
    const { admin, calls } = fakeAdmin([retryableRow]);
    const summary = await processEmailOutbox({
      admin,
      send: async () => ({ ok: false, retryable: true, error: "provider_500: oops" }),
      logger: () => {},
    });
    expect(summary).toMatchObject({ sent: 0, retried: 1, failed: 0, errors: 0 });
    const marked = calls.find((call) => call.fn === "mark_email_outbox_failed");
    expect(marked?.args).toMatchObject({
      p_id: retryableRow.id,
      p_retryable: true,
      p_retry_delay_seconds: 60,
    });

    const lastRow = row({ attempts: 4, max_attempts: 4 });
    const second = fakeAdmin([lastRow]);
    const finalSummary = await processEmailOutbox({
      admin: second.admin,
      send: async () => ({ ok: false, retryable: true, error: "provider_500: still down" }),
      logger: () => {},
    });
    expect(finalSummary).toMatchObject({ sent: 0, retried: 0, failed: 1, errors: 0 });
    expect(second.calls.find((call) => call.fn === "mark_email_outbox_failed")?.args).toMatchObject({
      p_retryable: true,
      p_retry_delay_seconds: 480,
    });
  });

  it("marks permanent provider failures as failed", async () => {
    const failingRow = row();
    const { admin, calls } = fakeAdmin([failingRow]);
    const summary = await processEmailOutbox({
      admin,
      send: async () => ({ ok: false, retryable: false, error: "provider_422: invalid recipient" }),
      logger: () => {},
    });
    expect(summary).toMatchObject({ sent: 0, retried: 0, failed: 1, errors: 0 });
    expect(calls.find((call) => call.fn === "mark_email_outbox_failed")?.args).toMatchObject({
      p_retryable: false,
    });
  });

  it("releases the row for retry if processing throws unexpectedly", async () => {
    const throwingRow = row({ attempts: 2 });
    const { admin, calls } = fakeAdmin([throwingRow]);
    const summary = await processEmailOutbox({
      admin,
      render: () => {
        throw new Error("render boom");
      },
      send: async () => ({ ok: true, providerMessageId: null }) as SendEmailOutcome,
      logger: () => {},
    });
    expect(summary.errors).toBe(1);
    expect(calls.map((call) => call.fn)).toEqual([
      "get_email_outbox_stats",
      "claim_email_outbox",
      "mark_email_outbox_failed",
    ]);
    expect(calls[2].args).toMatchObject({
      p_error: "processing_error",
      p_retryable: true,
      p_retry_delay_seconds: 120,
    });
  });

  it("fails closed when the daily budget stats RPC is unavailable", async () => {
    const calls: string[] = [];
    const admin = {
      rpc: async (fn: string) => {
        calls.push(fn);
        return { data: null, error: { message: "stats unavailable" } };
      },
    };
    await expect(
      processEmailOutbox({
        admin,
        config: CONFIG,
        send: async () => ({ ok: true, providerMessageId: null }),
        logger: () => {},
      }),
    ).rejects.toThrow("Unable to read email outbox stats.");
    expect(calls).toEqual(["get_email_outbox_stats"]);
  });

  it("throws when the claim RPC fails so the route returns an error", async () => {
    const admin = {
      rpc: async (fn: string) => {
        if (fn === "get_email_outbox_stats") {
          return { data: { sent_today: 0, queued: 0, failed: 0 }, error: null };
        }
        return { data: null, error: { message: "permission denied" } };
      },
    };
    await expect(
      processEmailOutbox({
        admin,
        config: CONFIG,
        send: async () => ({ ok: true, providerMessageId: null }),
        logger: () => {},
      }),
    ).rejects.toThrow("Unable to claim email outbox rows.");
  });
});

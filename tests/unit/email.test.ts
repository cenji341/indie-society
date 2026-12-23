import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buildNotificationEmail, escapeHtml } from "@/lib/email/templates";
import { readEmailDeliveryConfig, sendEmailWithResend } from "@/lib/email/provider";
import { processEmailOutbox, type EmailOutboxRow } from "@/lib/email/worker";
import type { OutgoingEmail, SendEmailOutcome } from "@/lib/email/provider";

const CONFIG = {
  provider: "resend" as const,
  apiKey: "re_test_key_value",
  from: "Indie Society <hello@indiesociety.example>",
  replyTo: null,
};

function row(overrides: Partial<EmailOutboxRow> = {}): EmailOutboxRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    user_id: "22222222-2222-4222-8222-222222222222",
    notification_id: "33333333-3333-4333-8333-333333333333",
    recipient_email: "filmmaker@example.com",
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

function fakeAdmin(rows: EmailOutboxRow[]) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  return {
    calls,
    admin: {
      async rpc(fn: string, args: Record<string, unknown>) {
        calls.push({ fn, args });
        if (fn === "claim_email_outbox") return { data: rows, error: null };
        if (fn === "mark_email_outbox_sent") return { data: null, error: null };
        if (fn === "mark_email_outbox_failed") return { data: null, error: null };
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
  it("reads config only when api key and valid sender are present", () => {
    expect(readEmailDeliveryConfig({})).toBeNull();
    expect(readEmailDeliveryConfig({ RESEND_API_KEY: "re_x", EMAIL_FROM: "not-an-email" })).toBeNull();
    expect(readEmailDeliveryConfig({ RESEND_API_KEY: "re_x", EMAIL_FROM: "hello@indiesociety.example" })).toEqual({
      provider: "resend",
      apiKey: "re_x",
      from: "hello@indiesociety.example",
      replyTo: null,
    });
    expect(
      readEmailDeliveryConfig({
        RESEND_API_KEY: "re_x",
        EMAIL_FROM: "Indie Society <hello@indiesociety.example>",
        EMAIL_REPLY_TO: "invalid",
      })?.replyTo,
    ).toBeNull();
  });

  it("posts the email with an idempotency key and maps success", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "re_msg_123" }), { status: 200 }));
    const outcome = await sendEmailWithResend(
      { ...CONFIG, replyTo: "reply@indiesociety.example" },
      {
        to: "member@example.com",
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
      to: ["member@example.com"],
      subject: "Hello",
      html: "<p>Hi</p>",
      text: "Hi",
      reply_to: "reply@indiesociety.example",
    });
  });

  it("classifies provider and network failures into retryable and permanent outcomes", async () => {
    const email: OutgoingEmail = {
      to: "member@example.com",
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
    expect(rateLimited).toEqual({ ok: false, retryable: true, error: "provider_429: Too many requests" });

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

    const notRetried = await sendEmailWithResend(
      CONFIG,
      email,
      vi.fn(async () => new Response("<html>bad gateway</html>", { status: 502 })) as unknown as typeof fetch,
    );
    expect(notRetried.ok).toBe(false);
    if (!notRetried.ok) expect(notRetried.retryable).toBe(true);
    expect(notRetried).not.toHaveProperty("error", expect.stringContaining("re_test_key_value"));
  });
});

describe("email outbox worker", () => {
  it("returns not-configured without touching the database when no provider or sender exists", async () => {
    const { admin, calls } = fakeAdmin([row()]);
    const summary = await processEmailOutbox({ admin, config: null });
    expect(summary).toEqual({ providerConfigured: false, claimed: 0, sent: 0, retried: 0, failed: 0, errors: 0 });
    expect(calls).toHaveLength(0);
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
    expect(summary).toEqual({ providerConfigured: true, claimed: 1, sent: 1, retried: 0, failed: 0, errors: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "filmmaker@example.com", idempotencyKey: `indie-society-email-${row().id}` });
    expect(sent[0].html).toContain("https://indiesociety.example/dashboard/films");
    expect(calls.map((call) => call.fn)).toEqual(["claim_email_outbox", "mark_email_outbox_sent"]);
    expect(calls[1].args).toMatchObject({ p_id: row().id, p_provider_message_id: "re_msg_1" });
  });

  it("requeues retryable failures with exponential backoff and caps at max attempts", async () => {
    const retryableRow = row({ attempts: 1, max_attempts: 4 });
    const { admin, calls } = fakeAdmin([retryableRow]);
    const summary = await processEmailOutbox({
      admin,
      send: async () => ({ ok: false, retryable: true, error: "provider_500: oops" }),
      logger: () => {},
    });
    expect(summary).toEqual({ providerConfigured: true, claimed: 1, sent: 0, retried: 1, failed: 0, errors: 0 });
    expect(calls[1]).toMatchObject({
      fn: "mark_email_outbox_failed",
      args: { p_id: retryableRow.id, p_retryable: true, p_retry_delay_seconds: 60 },
    });

    const lastRow = row({ attempts: 4, max_attempts: 4 });
    const second = fakeAdmin([lastRow]);
    const finalSummary = await processEmailOutbox({
      admin: second.admin,
      send: async () => ({ ok: false, retryable: true, error: "provider_500: still down" }),
      logger: () => {},
    });
    expect(finalSummary).toEqual({ providerConfigured: true, claimed: 1, sent: 0, retried: 0, failed: 1, errors: 0 });
    expect(second.calls[1].args).toMatchObject({ p_retryable: true, p_retry_delay_seconds: 480 });
  });

  it("marks permanent provider failures as failed", async () => {
    const failingRow = row();
    const { admin, calls } = fakeAdmin([failingRow]);
    const summary = await processEmailOutbox({
      admin,
      send: async () => ({ ok: false, retryable: false, error: "provider_422: invalid recipient" }),
      logger: () => {},
    });
    expect(summary).toEqual({ providerConfigured: true, claimed: 1, sent: 0, retried: 0, failed: 1, errors: 0 });
    expect(calls[1].args).toMatchObject({ p_retryable: false });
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
    expect(calls.map((call) => call.fn)).toEqual(["claim_email_outbox", "mark_email_outbox_failed"]);
    expect(calls[1].args).toMatchObject({ p_error: "processing_error", p_retryable: true, p_retry_delay_seconds: 120 });
  });

  it("throws when the claim RPC fails so the route returns an error", async () => {
    const admin = {
      rpc: async () => ({ data: null, error: { message: "permission denied" } }),
    };
    await expect(processEmailOutbox({ admin, config: CONFIG, send: async () => ({ ok: true, providerMessageId: null }), logger: () => {} })).rejects.toThrow(
      "Unable to claim email outbox rows.",
    );
  });
});

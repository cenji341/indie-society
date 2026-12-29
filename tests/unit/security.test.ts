import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

vi.mock("server-only", () => ({}));

import { buildCsp, SECURITY_HEADERS } from "@/lib/security/csp";
import { logServerEvent, sanitizeLogString } from "@/lib/observability/logger";
import { DEFAULT_DISCORD_INVITE_URL, getVerifiedDiscordInviteUrl } from "@/lib/config/community";
import { extractClientIp, hashRateLimitKey } from "@/lib/security/rate-limit-keys";

describe("verified community invite", () => {
  it("uses the owner-supplied Discord invite by default", () => {
    expect(DEFAULT_DISCORD_INVITE_URL).toBe("https://discord.gg/qPZKWvzjXE");
    expect(getVerifiedDiscordInviteUrl(undefined)).toBe("https://discord.gg/qPZKWvzjXE");
    expect(getVerifiedDiscordInviteUrl("")).toBe("https://discord.gg/qPZKWvzjXE");
    expect(getVerifiedDiscordInviteUrl("https://discord.com/invite/qPZKWvzjXE")).toBe(
      "https://discord.com/invite/qPZKWvzjXE",
    );
  });

  it("rejects non-Discord, insecure, credential-bearing and malformed invite URLs", () => {
    expect(getVerifiedDiscordInviteUrl("http://discord.gg/qPZKWvzjXE")).toBeNull();
    expect(getVerifiedDiscordInviteUrl("https://evil.example/invite")).toBeNull();
    expect(getVerifiedDiscordInviteUrl("https://user:pass@discord.gg/qPZKWvzjXE")).toBeNull();
    expect(getVerifiedDiscordInviteUrl("https://discord.gg/")).toBeNull();
    expect(getVerifiedDiscordInviteUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("rate-limit key hashing and client IP extraction", () => {
  it("hashes keys deterministically without exposing the raw value", () => {
    const a = hashRateLimitKey("203.0.113.10", "salt-a");
    const b = hashRateLimitKey(" 203.0.113.10 ", "salt-a");
    const c = hashRateLimitKey("203.0.113.10", "salt-b");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toContain("203.0.113.10");
  });

  it("prefers infrastructure client IP headers and rejects oversized values", () => {
    const headers = new Headers({
      "x-nf-client-connection-ip": "198.51.100.7",
      "x-forwarded-for": "203.0.113.5, 10.0.0.1",
    });
    expect(extractClientIp(headers)).toBe("198.51.100.7");
    const forwardedOnly = new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" });
    expect(extractClientIp(forwardedOnly)).toBe("203.0.113.5");
    expect(extractClientIp(new Headers({ "x-real-ip": "x".repeat(65) }))).toBe("unknown");
    expect(extractClientIp(new Headers())).toBe("unknown");
  });
});

describe("security headers and CSP", () => {
  it("builds a strict nonce-based production CSP without unsafe-eval or wildcards", () => {
    const csp = buildCsp({
      nonce: "abc123",
      isDev: false,
      isHttps: true,
      supabaseUrl: "https://npxhpftsogmnwakgfrkz.supabase.co",
    });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("'nonce-abc123'");
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toContain("script-src 'self' *");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.googletagmanager.com");
    expect(csp).toContain("connect-src 'self' https://*.supabase.co");
    expect(csp).toContain("https://www.googletagmanager.com");
    expect(csp).toContain("https://googleads.g.doubleclick.net");
    expect(csp).toContain("https://ad.doubleclick.net");
    expect(csp).toContain("https://www.google-analytics.com");
    expect(csp).toContain("upgrade-insecure-requests");
    // No broad frame or script allowances.
    expect(csp).not.toMatch(/frame-src[^;]*\*/);
    expect(csp).not.toMatch(/script-src[^;]*\*/);
    expect(csp).not.toContain("script-src 'self' https:");
  });

  it("allows development tooling only in development and omits HSTS upgrade on HTTP", () => {
    const csp = buildCsp({ nonce: "n", isDev: true, isHttps: false, supabaseUrl: "" });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(csp).toContain("ws:");
  });

  it("defines defensive headers including clickjacking, sniffing and referrer controls", () => {
    const keys = SECURITY_HEADERS.map((header) => header.key);
    expect(keys).toContain("X-Content-Type-Options");
    expect(keys).toContain("X-Frame-Options");
    expect(keys).toContain("Referrer-Policy");
    expect(keys).toContain("Permissions-Policy");
    expect(keys).toContain("Cross-Origin-Opener-Policy");
  });
});

describe("structured server logger redaction", () => {
  let infoSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("redacts sensitive keys, bearer tokens, Supabase keys, JWTs and email addresses", () => {
    logServerEvent("warn", "email_delivery_attempt_failed", {
      outboxId: "outbox-1",
      authorization: "Bearer super-secret-token",
      apiKey: "sb_secret_abcdefghijklmnop",
      recipient: "filmmaker@example.com",
      error: "failed for filmmaker@example.com with sb_secret_abcdefghijklmnop",
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const line = String(warnSpy.mock.calls[0][0]);
    const parsed = JSON.parse(line);
    expect(parsed.event).toBe("email_delivery_attempt_failed");
    expect(parsed.outboxId).toBe("outbox-1");
    expect(parsed.authorization).toBe("[redacted]");
    expect(parsed.apiKey).toBe("[redacted]");
    expect(parsed.recipient).toBe("[redacted]");
    expect(line).not.toContain("super-secret-token");
    expect(line).not.toContain("sb_secret_abcdefghijklmnop");
    expect(line).not.toContain("filmmaker@example.com");
    expect(parsed.error).toContain("[redacted-email]");
  });

  it("scrubs key patterns from free-form strings and caps length", () => {
    const scrubbed = sanitizeLogString(
      "Bearer abc.def.ghi sbp_123456789 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature",
    );
    expect(scrubbed).not.toContain("abc.def.ghi");
    expect(scrubbed).not.toContain("sbp_123456789");
    expect(scrubbed).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(sanitizeLogString("x".repeat(1000)).length).toBe(300);
  });

  it("routes levels to the matching console method and never logs error stacks", () => {
    const error = new Error("boom for user@example.com");
    logServerEvent("error", "worker_failed", { error, details: { nested: { deep: { tooFar: true } } } });
    const line = String(errorSpy.mock.calls[0][0]);
    expect(line).toContain("worker_failed");
    expect(line).not.toContain("user@example.com");
    expect(line).not.toContain("stack");
    expect(line).toContain("[truncated]");
    expect(infoSpy).not.toHaveBeenCalled();
  });
});

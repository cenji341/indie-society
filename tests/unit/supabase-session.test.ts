import { describe, expect, it } from "vitest";
import {
  getJwtExpiryMs,
  hasSupabaseAuthCookie,
  readSupabaseAccessToken,
  supabaseSessionNeedsRefresh,
} from "@/lib/supabase/auth-cookie";

function makeJwt(expSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: "user-1", exp: expSeconds })).toString("base64url");
  return `${header}.${payload}.signature`;
}

function sessionCookieValue(accessToken: string): string {
  return `base64-${Buffer.from(JSON.stringify({ access_token: accessToken, refresh_token: "refresh" })).toString("base64url")}`;
}

describe("Supabase session cookie inspection", () => {
  const now = 2_000_000_000_000;
  const freshToken = makeJwt(Math.floor((now + 30 * 60_000) / 1000));
  const expiringToken = makeJwt(Math.floor((now + 15_000) / 1000));
  const expiredToken = makeJwt(Math.floor((now - 60_000) / 1000));

  it("recognises only session cookies", () => {
    expect(hasSupabaseAuthCookie([{ name: "sb-abcdefghijklmnopqrst-auth-token" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "sb-abcdefghijklmnopqrst-auth-token.0" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "sb-abcdefghijklmnopqrst-auth-token-code-verifier" }])).toBe(false);
    expect(hasSupabaseAuthCookie([{ name: "other" }])).toBe(false);
  });

  it("reads direct and chunked base64url session cookies", () => {
    const direct = sessionCookieValue(freshToken);
    expect(readSupabaseAccessToken([{ name: "sb-project-auth-token", value: direct }])).toBe(freshToken);

    const chunk1 = direct.slice(0, 20);
    const chunk2 = direct.slice(20);
    expect(
      readSupabaseAccessToken([
        { name: "sb-project-auth-token.1", value: chunk2 },
        { name: "sb-project-auth-token.0", value: chunk1 },
      ]),
    ).toBe(freshToken);
  });

  it("extracts JWT expiry in milliseconds", () => {
    expect(getJwtExpiryMs(freshToken)).toBe(Math.floor((now + 30 * 60_000) / 1000) * 1000);
    expect(getJwtExpiryMs("not-a-jwt")).toBeNull();
    expect(getJwtExpiryMs("a.%%%.c")).toBeNull();
  });

  it("only requests proxy refresh for cookies nearing expiry or unreadable", () => {
    expect(supabaseSessionNeedsRefresh([], now)).toBe(false);
    expect(
      supabaseSessionNeedsRefresh([{ name: "sb-project-auth-token", value: sessionCookieValue(freshToken) }], now),
    ).toBe(false);
    expect(
      supabaseSessionNeedsRefresh([{ name: "sb-project-auth-token", value: sessionCookieValue(expiringToken) }], now),
    ).toBe(true);
    expect(
      supabaseSessionNeedsRefresh([{ name: "sb-project-auth-token", value: sessionCookieValue(expiredToken) }], now),
    ).toBe(true);
    expect(supabaseSessionNeedsRefresh([{ name: "sb-project-auth-token", value: "corrupt" }], now)).toBe(true);
  });
});

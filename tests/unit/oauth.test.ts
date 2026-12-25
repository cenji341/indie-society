import { describe, expect, it } from "vitest";
import {
  OAUTH_PROVIDERS,
  OAUTH_PROVIDER_SCOPES,
  isExplicitlyUnverifiedIdentity,
  isOAuthProvider,
  oauthActionErrorMessage,
  oauthCallbackErrorMessage,
  oauthCallbackUrl,
  oauthLinkReturnPath,
  oauthRedirectTarget,
  userHasUnverifiedOAuthIdentity,
} from "@/lib/auth/oauth";

describe("OAuth sign-in helpers", () => {
  it("supports only Google and Discord with minimum scopes", () => {
    expect(OAUTH_PROVIDERS).toEqual(["google", "discord"]);
    expect(isOAuthProvider("google")).toBe(true);
    expect(isOAuthProvider("discord")).toBe(true);
    expect(isOAuthProvider("github")).toBe(false);
    expect(OAUTH_PROVIDER_SCOPES).toEqual({
      google: "openid email profile",
      discord: "identify email",
    });
  });

  it("only accepts same-origin relative redirect targets", () => {
    expect(oauthRedirectTarget("/dashboard/watchlist")).toBe("/dashboard/watchlist");
    expect(oauthRedirectTarget("https://evil.example/phish")).toBe("/dashboard");
    expect(oauthRedirectTarget("//evil.example")).toBe("/dashboard");
    expect(oauthRedirectTarget("/\\evil.example")).toBe("/dashboard");
    expect(oauthRedirectTarget(undefined)).toBe("/dashboard");
    expect(oauthCallbackUrl("https://indiesociety.online", "/dashboard?tab=1")).toBe(
      "https://indiesociety.online/auth/callback?next=%2Fdashboard%3Ftab%3D1",
    );
  });

  it("returns to account settings after linking an existing account", () => {
    expect(oauthLinkReturnPath("google")).toBe("/dashboard/settings?linked=google");
    expect(oauthLinkReturnPath("discord")).toBe("/dashboard/settings?linked=discord");
  });

  it("maps OAuth callback errors to safe messages", () => {
    expect(oauthCallbackErrorMessage("access_denied")).toContain("cancelled");
    expect(oauthCallbackErrorMessage("identity_already_exists")).toContain("different Indie Society account");
    expect(oauthCallbackErrorMessage("email_exists")).toContain("existing method");
    expect(oauthCallbackErrorMessage("provider_disabled")).toContain("isn't available");
    expect(oauthCallbackErrorMessage("email_not_verified")).toContain("verified");
    expect(oauthCallbackErrorMessage("something_unexpected")).toBe(
      "We couldn't complete that sign-in. Please try again, or use email and password.",
    );
  });

  it("maps server-action errors without exposing raw provider details", () => {
    expect(oauthActionErrorMessage("Provider is not enabled", "google")).toContain("Google sign-in");
    expect(oauthActionErrorMessage("Manual linking is disabled", "discord")).toContain(
      "Account linking is not available",
    );
    const leaky = oauthActionErrorMessage("internal secret-looking failure xyz", "discord");
    expect(leaky).not.toContain("secret-looking");
    expect(leaky).toContain("Discord sign-in");
  });

  it("detects explicitly unverified OAuth identities but not unknown ones", () => {
    expect(
      isExplicitlyUnverifiedIdentity({
        provider: "google",
        identity_data: { email_verified: false },
      }),
    ).toBe(true);
    expect(
      isExplicitlyUnverifiedIdentity({
        provider: "discord",
        identity_data: { verified: false },
      }),
    ).toBe(true);
    expect(
      isExplicitlyUnverifiedIdentity({
        provider: "google",
        identity_data: { email_verified: true },
      }),
    ).toBe(false);
    expect(isExplicitlyUnverifiedIdentity({ provider: "google", identity_data: {} })).toBe(false);
    expect(isExplicitlyUnverifiedIdentity({ provider: "email", identity_data: { email_verified: false } })).toBe(
      false,
    );
    expect(
      userHasUnverifiedOAuthIdentity({
        identities: [{ provider: "google", identity_data: { email_verified: false } }],
      }),
    ).toBe(true);
    expect(userHasUnverifiedOAuthIdentity({ identities: [] })).toBe(false);
  });
});

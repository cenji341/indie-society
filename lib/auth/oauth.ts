import { safeRedirectPath } from "@/lib/utils/format";

export const OAUTH_PROVIDERS = ["google", "discord"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export const OAUTH_PROVIDER_LABELS: Record<OAuthProvider, string> = {
  google: "Google",
  discord: "Discord",
};

/** Minimum scopes requested from each provider. */
export const OAUTH_PROVIDER_SCOPES: Record<OAuthProvider, string> = {
  google: "openid email profile",
  discord: "identify email",
};

export function isOAuthProvider(value: unknown): value is OAuthProvider {
  return typeof value === "string" && (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

/** Only same-origin relative destinations are allowed after an OAuth round trip. */
export function oauthRedirectTarget(next: string | null | undefined): string {
  return safeRedirectPath(next, "/dashboard");
}

export function oauthCallbackUrl(origin: string, next: string | null | undefined): string {
  const target = oauthRedirectTarget(next);
  return `${origin}/auth/callback?next=${encodeURIComponent(target)}`;
}

/** Settings destination used after linking a provider to an already signed-in account. */
export function oauthLinkReturnPath(provider: OAuthProvider): string {
  return `/dashboard/settings?linked=${provider}`;
}

const GENERIC_OAUTH_ERROR =
  "We couldn't complete that sign-in. Please try again, or use email and password.";

/**
 * Maps provider/Supabase OAuth callback error codes to safe, actionable copy.
 * Raw provider error descriptions are never reflected back to the browser.
 */
export function oauthCallbackErrorMessage(code: string | null | undefined): string {
  const normalized = (code ?? "").trim().toLowerCase();
  switch (normalized) {
    case "access_denied":
    case "cancelled":
    case "canceled":
    case "user_cancelled":
    case "oauth_cancelled":
      return "Sign-in was cancelled. You can try again whenever you're ready.";
    case "identity_already_exists":
    case "identity_exists":
      return "That Google or Discord account is already connected to a different Indie Society account. Sign in to that account, or use a different sign-in method.";
    case "email_exists":
    case "user_already_exists":
    case "account_exists":
      return "An account with that email already exists. Sign in with your existing method, then connect Google or Discord from Account settings.";
    case "provider_disabled":
    case "unsupported_provider":
      return "That sign-in option isn't available right now. Please use email and password or try again later.";
    case "manual_linking_disabled":
      return "Account linking is not available right now. Please use email and password for this account.";
    case "validation_failed":
    case "bad_oauth_state":
    case "bad_code_verifier":
      return "That sign-in link expired. Please try again.";
    case "email_not_verified":
    case "unverified_email":
      return "Your Google or Discord email address must be verified before it can be used to sign in.";
    default:
      return GENERIC_OAUTH_ERROR;
  }
}

/**
 * Returns true only when the provider explicitly reports an unverified email
 * or account. Missing fields are treated as unknown (Supabase applies its own
 * provider verification rules), but an explicit false is never trusted for
 * sign-in or account linking.
 */
export function isExplicitlyUnverifiedIdentity(identity: {
  provider?: string | null;
  identity_data?: Record<string, unknown> | null;
}): boolean {
  const provider = (identity.provider ?? "").toLowerCase();
  if (provider !== "google" && provider !== "discord") return false;
  const data = identity.identity_data ?? {};
  const flags = [data.email_verified, data.verified];
  return flags.some((value) => value === false || value === "false");
}

export function userHasUnverifiedOAuthIdentity(user: {
  identities?: Array<{
    provider?: string | null;
    identity_data?: Record<string, unknown> | null;
  }> | null;
} | null | undefined): boolean {
  if (!user?.identities) return false;
  return user.identities.some((identity) => isExplicitlyUnverifiedIdentity(identity));
}

/** Safe user-facing message for a failed server action, never leaking raw errors. */
export function oauthActionErrorMessage(message: string | null | undefined, provider?: OAuthProvider): string {
  const lower = (message ?? "").toLowerCase();
  const name = provider ? OAUTH_PROVIDER_LABELS[provider] : "That provider";
  if (lower.includes("manual linking") || lower.includes("manual_linking")) {
    return "Account linking is not available right now. Please use email and password.";
  }
  if (lower.includes("provider") && (lower.includes("not enabled") || lower.includes("disabled"))) {
    return `${name} sign-in isn't available right now. Please use email and password or try again later.`;
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts right now. Please wait a little while and try again.";
  }
  return `We couldn't start ${name} sign-in right now. Please try again or use email and password.`;
}

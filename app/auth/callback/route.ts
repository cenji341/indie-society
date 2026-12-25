import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/utils/format";
import { oauthCallbackErrorMessage, userHasUnverifiedOAuthIdentity } from "@/lib/auth/oauth";

const GENERIC_LINK_ERROR =
  "That link is invalid or has expired. Please request a new one and try again.";

/**
 * Handles Supabase auth redirects:
 *  - PKCE `code` (OAuth sign-in/linking, email verification, password recovery)
 *  - `token_hash` + `type` for OTP-style email links
 *  - provider/OAuth `error`/`error_code` cancellations and failures
 * Only same-origin relative `next` targets are accepted.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeRedirectPath(searchParams.get("next"), "/dashboard");

  const errorCode = searchParams.get("error_code") ?? searchParams.get("error");
  if (errorCode) {
    // Provider/OAuth errors get actionable, safe copy. Email link errors keep
    // the generic link message so account existence is never disclosed.
    const oauthRelated =
      Boolean(searchParams.get("error_code")) ||
      /oauth|provider|identity|access_denied|cancel|email_exists|email_not_verified|unverified_email|manual_linking|state|verifier|validation_failed/.test(
        errorCode,
      );
    const message = oauthRelated ? oauthCallbackErrorMessage(errorCode) : GENERIC_LINK_ERROR;
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(message)}`, origin));
  }

  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  const supabase = await createClient();
  let failure = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    failure = Boolean(error);
  } else if (tokenHash && type) {
    const allowedTypes: EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];
    if (!allowedTypes.includes(type as EmailOtpType)) {
      failure = true;
    } else {
      const { error } = await supabase.auth.verifyOtp({
        type: type as EmailOtpType,
        token_hash: tokenHash,
      });
      failure = Boolean(error);
    }
  } else {
    failure = true;
  }

  if (failure) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(GENERIC_LINK_ERROR)}`, origin),
    );
  }

  if (code) {
    // Refuse explicitly unverified provider emails for OAuth sign-in/linking.
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (userHasUnverifiedOAuthIdentity(user)) {
      await supabase.auth.signOut();
      return NextResponse.redirect(
        new URL(
          `/login?error=${encodeURIComponent(oauthCallbackErrorMessage("email_not_verified"))}`,
          origin,
        ),
      );
    }
  }

  return NextResponse.redirect(new URL(next, origin));
}

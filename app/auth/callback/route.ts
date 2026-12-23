import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/utils/format";

const GENERIC_LINK_ERROR =
  "That link is invalid or has expired. Please request a new one and try again.";

/**
 * Handles Supabase auth redirects:
 *  - PKCE `code` (email verification, password recovery)
 *  - `token_hash` + `type` for OTP-style email links
 * Only same-origin relative `next` targets are accepted.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeRedirectPath(searchParams.get("next"), "/dashboard");

  const errorCode = searchParams.get("error") ?? searchParams.get("error_code");
  if (errorCode) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(GENERIC_LINK_ERROR)}`, origin),
    );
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

  return NextResponse.redirect(new URL(next, origin));
}

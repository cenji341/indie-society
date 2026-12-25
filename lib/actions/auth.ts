"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isReservedRecipientDomain } from "@/lib/email/provider";
import { getSiteUrl } from "@/lib/supabase/env";
import {
  emailSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type ResetPasswordInput,
  type SignupInput,
} from "@/lib/validation/auth";
import { safeRedirectPath, usernameFromName } from "@/lib/utils/format";
import {
  OAUTH_PROVIDER_SCOPES,
  isOAuthProvider,
  oauthActionErrorMessage,
  oauthCallbackUrl,
  oauthLinkReturnPath,
  oauthRedirectTarget,
  type OAuthProvider,
} from "@/lib/auth/oauth";

export interface AuthResult {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string>;
}

function firstFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/**
 * Always use the configured canonical origin for auth email redirects so a
 * spoofed Origin/Host header cannot influence the redirect target. Supabase
 * Auth additionally enforces its redirect URL allow-list.
 */
function canonicalOrigin(): string {
  return getSiteUrl();
}

function authErrorMessage(message: string | undefined, fallback: string): string {
  const lower = (message ?? "").toLowerCase();
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts right now. Please wait a little while and try again.";
  }
  return fallback;
}

export async function signUpAction(input: SignupInput): Promise<AuthResult> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) return { fieldErrors: firstFieldErrors(parsed.error) };

  const { displayName, email, password } = parsed.data;
  if (isReservedRecipientDomain(email)) {
    return { fieldErrors: { email: "Enter a real email address." } };
  }
  const suffix = Math.floor(Math.random() * 0xffff)
    .toString(16)
    .padStart(4, "0");
  const username = usernameFromName(displayName, suffix);
  const origin = canonicalOrigin();
  const supabase = await createClient();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName, username },
      emailRedirectTo: `${origin}/auth/callback?next=/dashboard`,
    },
  });

  if (error) {
    const lower = (error.message ?? "").toLowerCase();
    if (lower.includes("already") || error.code === "user_already_exists") {
      return { error: "An account with this email already exists. Try logging in instead." };
    }
    return { error: authErrorMessage(error.message, "We couldn't create your account right now. Please try again.") };
  }

  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { error: "An account with this email already exists. Try logging in instead." };
  }

  if (data.session) {
    revalidatePath("/", "layout");
    redirect("/dashboard");
  }

  redirect(`/verify-email?email=${encodeURIComponent(email)}`);
}

export async function loginAction(input: LoginInput & { next?: string }): Promise<AuthResult> {
  const parsed = loginSchema.safeParse({ email: input.email, password: input.password });
  if (!parsed.success) return { fieldErrors: firstFieldErrors(parsed.error) };

  const next = safeRedirectPath(input.next);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    const lower = (error.message ?? "").toLowerCase();
    if (lower.includes("email not confirmed")) {
      return { error: "Please verify your email address before signing in. Check your inbox for the confirmation link." };
    }
    return { error: authErrorMessage(error.message, "Invalid email or password. Please try again.") };
  }

  revalidatePath("/", "layout");
  redirect(next);
}

export async function requestPasswordResetAction(input: ForgotPasswordInput): Promise<AuthResult> {
  const parsed = forgotPasswordSchema.safeParse({ email: input.email });
  if (!parsed.success) return { fieldErrors: firstFieldErrors(parsed.error) };
  if (isReservedRecipientDomain(parsed.data.email)) {
    // Do not spend Supabase Auth/Resend quota on automated-test addresses.
    return {
      success:
        "If an account exists for that email address, a password reset link is on its way. Check your inbox and spam folder.",
    };
  }

  const origin = canonicalOrigin();
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });

  if (error) {
    const lower = (error.message ?? "").toLowerCase();
    if (lower.includes("rate limit") || lower.includes("too many")) {
      return { error: "Too many reset requests right now. Please wait a little while and try again." };
    }
  }

  return {
    success:
      "If an account exists for that email address, a password reset link is on its way. Check your inbox and spam folder.",
  };
}

export async function updatePasswordAction(input: ResetPasswordInput): Promise<AuthResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return { fieldErrors: firstFieldErrors(parsed.error) };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Your reset link has expired or is invalid. Request a new password reset email." };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return { error: authErrorMessage(error.message, "We couldn't update your password. Please request a new reset link.") };
  }

  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect(`/login?message=${encodeURIComponent("Your password has been updated. Sign in with your new password.")}`);
}

export async function resendVerificationAction(input: { email: string }): Promise<AuthResult> {
  const parsed = z.object({ email: emailSchema }).safeParse({ email: input.email });
  if (!parsed.success) return { fieldErrors: firstFieldErrors(parsed.error) };
  if (isReservedRecipientDomain(parsed.data.email)) {
    return { success: "If that address needs verification, a new confirmation link has been sent." };
  }

  const origin = canonicalOrigin();
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: `${origin}/auth/callback?next=/dashboard` },
  });
  if (error) {
    const lower = (error.message ?? "").toLowerCase();
    if (lower.includes("rate limit") || lower.includes("too many")) {
      return { error: "Too many emails requested right now. Please wait a little while and try again." };
    }
  }
  return { success: "If that address needs verification, a new confirmation link has been sent." };
}

export interface OAuthStartResult {
  url?: string;
  error?: string;
}

const oauthStartSchema = z.object({
  provider: z.enum(["google", "discord"]),
  next: z.string().max(500).optional(),
  intent: z.enum(["signin", "signup"]).optional(),
});

/**
 * Starts a Google or Discord OAuth sign-in/sign-up through Supabase Auth.
 * Returns the provider URL for the browser to navigate to. Only same-origin
 * relative `next` targets are accepted.
 */
export async function startOAuthAction(input: {
  provider: string;
  next?: string;
  intent?: "signin" | "signup";
}): Promise<OAuthStartResult> {
  const parsed = oauthStartSchema.safeParse(input);
  if (!parsed.success || !isOAuthProvider(parsed.data.provider)) {
    return { error: "Choose Google or Discord to continue." };
  }
  const provider = parsed.data.provider as OAuthProvider;
  const next = oauthRedirectTarget(parsed.data.next);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: oauthCallbackUrl(canonicalOrigin(), next),
      scopes: OAUTH_PROVIDER_SCOPES[provider],
      skipBrowserRedirect: true,
    },
  });
  if (error || !data?.url) {
    return { error: oauthActionErrorMessage(error?.message, provider) };
  }
  return { url: data.url };
}

/**
 * Links Google or Discord to the currently signed-in account. Requires an
 * authenticated session and Supabase manual linking; never merges by email.
 */
export async function linkOAuthAction(input: { provider: string }): Promise<OAuthStartResult> {
  const parsed = oauthStartSchema.safeParse(input);
  if (!parsed.success || !isOAuthProvider(parsed.data.provider)) {
    return { error: "Choose Google or Discord to connect." };
  }
  const provider = parsed.data.provider as OAuthProvider;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Sign in to your account before connecting another sign-in method." };
  }
  const { data, error } = await supabase.auth.linkIdentity({
    provider,
    options: {
      redirectTo: oauthCallbackUrl(canonicalOrigin(), oauthLinkReturnPath(provider)),
      scopes: OAUTH_PROVIDER_SCOPES[provider],
      skipBrowserRedirect: true,
    },
  });
  const url = (data as { url?: string | null } | null)?.url;
  if (error || !url) {
    return { error: oauthActionErrorMessage(error?.message, provider) };
  }
  return { url };
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

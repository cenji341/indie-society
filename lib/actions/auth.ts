"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/supabase/env";
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
} from "@/lib/validation/auth";
import { safeRedirectPath, usernameFromName } from "@/lib/utils/format";

export interface AuthFormState {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  success?: string;
}

function fieldErrors(error: z.ZodError): Record<string, string[]> {
  const flat = z.flattenError(error) as { fieldErrors: Record<string, string[] | undefined> };
  const out: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(flat.fieldErrors)) {
    if (value && value.length > 0) out[key] = value;
  }
  return out;
}

async function currentOrigin(): Promise<string> {
  const h = await headers();
  return h.get("origin") ?? getSiteUrl();
}

function authErrorMessage(message: string | undefined, fallback: string): string {
  const lower = (message ?? "").toLowerCase();
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts right now. Please wait a little while and try again.";
  }
  return fallback;
}

export async function signUpAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signupSchema.safeParse({
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    acceptTerms: formData.get("acceptTerms") === "on" ? true : false,
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const { displayName, email, password } = parsed.data;
  const suffix = Math.floor(Math.random() * 0xffff)
    .toString(16)
    .padStart(4, "0");
  const username = usernameFromName(displayName, suffix);
  const origin = await currentOrigin();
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

export async function loginAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const next = safeRedirectPath(formData.get("next") as string | null);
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

export async function requestPasswordResetAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const origin = await currentOrigin();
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

export async function updatePasswordAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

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

export async function resendVerificationAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = z.object({ email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")) }).safeParse({
    email: formData.get("email"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const origin = await currentOrigin();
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

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

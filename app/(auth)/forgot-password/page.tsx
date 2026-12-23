import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/password-forms";

export const metadata: Metadata = {
  title: "Forgot password",
  description: "Request a password reset link for your Indie Society account.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-2xl sm:p-8">
      <div className="mb-6 space-y-2">
        <p className="eyebrow">Account recovery</p>
        <h1 className="font-display text-3xl leading-tight text-foreground">Reset your password</h1>
        <p className="text-sm leading-relaxed text-secondary">
          Enter the email address linked to your account and we will send you a secure reset link.
        </p>
      </div>
      <ForgotPasswordForm />
    </div>
  );
}

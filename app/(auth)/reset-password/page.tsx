import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/password-forms";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { getAuthContext } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Choose a new password",
  description: "Set a new password for your Indie Society account.",
  robots: { index: false, follow: false },
};

export default async function ResetPasswordPage() {
  const ctx = await getAuthContext();

  if (!ctx) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 shadow-2xl sm:p-8">
        <div className="mb-5 space-y-2">
          <p className="eyebrow">Link expired</p>
          <h1 className="font-display text-3xl leading-tight text-foreground">Reset link needed</h1>
        </div>
        <Alert tone="error">
          This password reset link is invalid or has expired. Request a fresh link to continue.
        </Alert>
        <Button asChild className="mt-6 w-full" size="lg">
          <Link href="/forgot-password">Request a new reset link</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-2xl sm:p-8">
      <div className="mb-6 space-y-2">
        <p className="eyebrow">Account recovery</p>
        <h1 className="font-display text-3xl leading-tight text-foreground">Choose a new password</h1>
        <p className="text-sm leading-relaxed text-secondary">
          Signed in as <span className="break-all text-foreground">{ctx.user.email}</span>. After updating,
          you will be asked to sign in again with your new password.
        </p>
      </div>
      <ResetPasswordForm />
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResendVerificationForm } from "@/components/auth/resend-verification-form";
import { firstParam } from "@/lib/validation/queries";

export const metadata: Metadata = {
  title: "Verify your email",
  description: "Check your inbox to verify your Indie Society account.",
  robots: { index: false, follow: false },
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const email = firstParam(params.email) ?? "";
  const safeEmail = email.length <= 254 && email.includes("@") ? email : "";

  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-2xl sm:p-8">
      <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-elevated">
        <Mail className="h-5 w-5 text-secondary" aria-hidden="true" />
      </div>
      <div className="space-y-2">
        <p className="eyebrow">One last step</p>
        <h1 className="font-display text-3xl leading-tight text-foreground">Check your inbox</h1>
        <p className="text-sm leading-relaxed text-secondary">
          {safeEmail ? (
            <>
              We sent a verification link to <span className="text-foreground">{safeEmail}</span>. Open
              it to activate your account, then sign in.
            </>
          ) : (
            <>We sent a verification link to your email address. Open it to activate your account, then sign in.</>
          )}
        </p>
      </div>

      <div className="mt-6 space-y-4">
        <p className="text-xs leading-relaxed text-muted">
          The link expires after a short time. If you cannot find the email, check your spam folder or
          request another one below. Delivery is handled by Supabase Auth.
        </p>
        {safeEmail ? <ResendVerificationForm email={safeEmail} /> : null}
        <Button asChild variant="secondary" className="w-full">
          <Link href="/login">Go to sign in</Link>
        </Button>
      </div>
    </div>
  );
}

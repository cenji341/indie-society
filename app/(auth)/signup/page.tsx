import type { Metadata } from "next";
import Link from "next/link";
import { SignupForm } from "@/components/auth/signup-form";
import { OAuthButtons } from "@/components/auth/oauth-buttons";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Join Indie Society to discover independent films, follow filmmakers and submit your own work.",
  robots: { index: false, follow: false },
};

export default function SignupPage() {
  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-2xl sm:p-8">
      <div className="mb-6 space-y-2">
        <p className="eyebrow">Join the Society</p>
        <h1 className="font-display text-3xl leading-tight text-foreground">Create your account</h1>
        <p className="text-sm leading-relaxed text-secondary">
          Save films to watch, follow new voices and — whenever you are ready — submit your own work.
        </p>
      </div>

      <OAuthButtons intent="signup" />
      <div className="mt-5">
        <SignupForm />
      </div>

      <div className="mt-6 border-t border-border-subtle pt-5 text-center text-sm text-secondary">
        Already a member?{" "}
        <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Sign in
        </Link>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { Alert } from "@/components/ui/misc";
import { firstParam } from "@/lib/validation/queries";
import { safeRedirectPath } from "@/lib/utils/format";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your Indie Society account.",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const message = firstParam(params.message);
  const error = firstParam(params.error);
  const rawNext = firstParam(params.next);
  const next = rawNext && rawNext.startsWith("/") ? safeRedirectPath(rawNext, "") : "";

  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-2xl sm:p-8">
      <div className="mb-6 space-y-2">
        <p className="eyebrow">Welcome back</p>
        <h1 className="font-display text-3xl leading-tight text-foreground">Sign in</h1>
        <p className="text-sm leading-relaxed text-secondary">
          Pick up where you left off — manage your films, watchlist and submissions.
        </p>
      </div>

      <div className="space-y-4">
        {message ? <Alert tone="success">{message}</Alert> : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
        <OAuthButtons next={next || undefined} intent="signin" />
        <LoginForm next={next || undefined} />
      </div>

      <div className="mt-6 border-t border-border-subtle pt-5 text-center text-sm text-secondary">
        New to Indie Society?{" "}
        <Link href="/signup" className="font-medium text-foreground underline-offset-4 hover:underline">
          Create an account
        </Link>
      </div>
    </div>
  );
}

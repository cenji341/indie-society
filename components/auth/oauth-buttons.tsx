"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { startOAuthAction } from "@/lib/actions/auth";
import { OAUTH_PROVIDER_LABELS, type OAuthProvider } from "@/lib/auth/oauth";
import { DiscordIcon } from "@/components/icons/discord-icon";
import { GoogleIcon } from "@/components/icons/google-icon";
import { Button } from "@/components/ui/button";

const PROVIDERS: OAuthProvider[] = ["google", "discord"];

/**
 * Google and Discord OAuth entry points for login and signup. The server
 * action asks Supabase for the provider URL and validates the `next` target;
 * the browser then navigates to the provider.
 */
export function OAuthButtons({
  next,
  intent = "signin",
}: {
  next?: string;
  intent?: "signin" | "signup";
}) {
  const [pendingProvider, setPendingProvider] = useState<OAuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const begin = (provider: OAuthProvider) => {
    if (isPending || pendingProvider) return;
    setError(null);
    setPendingProvider(provider);
    startTransition(async () => {
      try {
        const result = await startOAuthAction({ provider, next, intent });
        if (result.url) {
          window.location.assign(result.url);
          return;
        }
        setError(result.error ?? `We couldn't start ${OAUTH_PROVIDER_LABELS[provider]} sign-in right now.`);
        setPendingProvider(null);
      } catch {
        setError(`We couldn't start ${OAUTH_PROVIDER_LABELS[provider]} sign-in right now. Please try again.`);
        setPendingProvider(null);
      }
    });
  };

  const busy = isPending || pendingProvider !== null;

  return (
    <div className="space-y-3">
      {error ? (
        <p
          role="alert"
          className="rounded-sm border border-accent/40 bg-accent/[0.06] px-3 py-2 text-xs leading-relaxed text-accent-hover"
        >
          {error}
        </p>
      ) : null}
      <div className="grid gap-2.5">
        {PROVIDERS.map((provider) => {
          const loading = pendingProvider === provider;
          return (
            <Button
              key={provider}
              type="button"
              variant="secondary"
              size="lg"
              className="w-full justify-center gap-2.5 text-[14px]"
              onClick={() => begin(provider)}
              disabled={busy}
              aria-busy={loading}
              aria-label={`Continue with ${OAUTH_PROVIDER_LABELS[provider]}`}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : provider === "google" ? (
                <GoogleIcon className="h-4 w-4" />
              ) : (
                <DiscordIcon className="h-4 w-4 text-[#949CF7]" />
              )}
              {loading
                ? `Connecting to ${OAUTH_PROVIDER_LABELS[provider]}…`
                : `Continue with ${OAUTH_PROVIDER_LABELS[provider]}`}
            </Button>
          );
        })}
      </div>
      {intent === "signup" ? (
        <p className="text-center text-[11px] leading-relaxed text-muted">
          By continuing with Google or Discord, you agree to our{" "}
          <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-secondary">
            Terms of Use
          </a>{" "}
          and{" "}
          <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-secondary">
            Privacy Policy
          </a>
          .
        </p>
      ) : null}
      <div className="flex items-center gap-3 py-1" aria-hidden="true">
        <span className="h-px flex-1 bg-border-subtle" />
        <span className="text-[11px] uppercase tracking-[0.14em] text-muted">or continue with email</span>
        <span className="h-px flex-1 bg-border-subtle" />
      </div>
    </div>
  );
}

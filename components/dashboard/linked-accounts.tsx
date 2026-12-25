"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, Link2 } from "lucide-react";
import { linkOAuthAction } from "@/lib/actions/auth";
import { OAUTH_PROVIDERS, OAUTH_PROVIDER_LABELS, type OAuthProvider } from "@/lib/auth/oauth";
import { DiscordIcon } from "@/components/icons/discord-icon";
import { GoogleIcon } from "@/components/icons/google-icon";
import { Button } from "@/components/ui/button";

export function LinkedAccountsCard({
  linkedProviders,
  hasEmailIdentity,
}: {
  linkedProviders: OAuthProvider[];
  hasEmailIdentity: boolean;
}) {
  const [pendingProvider, setPendingProvider] = useState<OAuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const linked = new Set(linkedProviders);
  const busy = isPending || pendingProvider !== null;

  const connect = (provider: OAuthProvider) => {
    if (busy) return;
    setError(null);
    setPendingProvider(provider);
    startTransition(async () => {
      try {
        const result = await linkOAuthAction({ provider });
        if (result.url) {
          window.location.assign(result.url);
          return;
        }
        setError(result.error ?? `We couldn't connect ${OAUTH_PROVIDER_LABELS[provider]} right now.`);
        setPendingProvider(null);
      } catch {
        setError(`We couldn't connect ${OAUTH_PROVIDER_LABELS[provider]} right now. Please try again.`);
        setPendingProvider(null);
      }
    });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-secondary">
        Add Google or Discord as a way to sign in to this same account. You must be signed in here first and
        complete the provider&apos;s own sign-in, so accounts are never merged automatically by email.
      </p>
      {error ? (
        <p
          role="alert"
          className="rounded-sm border border-accent/40 bg-accent/[0.06] px-3 py-2 text-xs leading-relaxed text-accent-hover"
        >
          {error}
        </p>
      ) : null}
      <ul className="divide-y divide-border-subtle rounded-md border border-border-subtle">
        <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-sm font-medium text-foreground">Email &amp; password</p>
            <p className="text-xs text-muted">
              {hasEmailIdentity ? "Connected — you can sign in with your email and password." : "Not set up for this account."}
            </p>
          </div>
          {hasEmailIdentity ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-success">
              <Check className="h-3.5 w-3.5" aria-hidden="true" /> Connected
            </span>
          ) : null}
        </li>
        {OAUTH_PROVIDERS.map((provider) => {
          const isLinked = linked.has(provider);
          const loading = pendingProvider === provider;
          return (
            <li key={provider} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex items-center gap-2.5">
                {provider === "google" ? (
                  <GoogleIcon className="h-4 w-4" />
                ) : (
                  <DiscordIcon className="h-4 w-4 text-[#949CF7]" />
                )}
                <div>
                  <p className="text-sm font-medium text-foreground">{OAUTH_PROVIDER_LABELS[provider]}</p>
                  <p className="text-xs text-muted">
                    {isLinked
                      ? "Connected — you can sign in with this account."
                      : `Not connected — sign in with ${OAUTH_PROVIDER_LABELS[provider]} after linking.`}
                  </p>
                </div>
              </div>
              {isLinked ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-success">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Connected
                </span>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => connect(provider)}
                  disabled={busy}
                  aria-busy={loading}
                >
                  {loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {loading ? "Connecting…" : `Connect ${OAUTH_PROVIDER_LABELS[provider]}`}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs leading-relaxed text-muted">
        If your Google or Discord email matches an existing account, sign in with your existing method first
        instead of creating a second account, then connect the provider here. We do not merge accounts based
        on an unverified email address.
      </p>
    </div>
  );
}

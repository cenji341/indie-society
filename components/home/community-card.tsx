"use client";

import { useSyncExternalStore } from "react";
import { ExternalLink, X } from "lucide-react";
import { DiscordIcon } from "@/components/icons/discord-icon";

const STORAGE_KEY = "indie-society-community-invite-dismissed";
const DISMISS_EVENT = "indie-society:community-dismissed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(DISMISS_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(DISMISS_EVENT, onChange);
  };
}

function getSnapshot(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * Optional community invitation (verified Discord invite). Dismissal is
 * remembered locally so it never nags a visitor.
 */
export function CommunityCard({
  inviteUrl,
  label = "Join our Discord",
}: {
  inviteUrl: string | null;
  label?: string;
}) {
  const dismissed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  if (!inviteUrl || dismissed) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Storage unavailable (private mode) — still dismiss for this view.
    }
    window.dispatchEvent(new Event(DISMISS_EVENT));
  };

  return (
    <aside
      aria-label="Community invitation"
      className="relative rounded-md border border-border-subtle bg-card p-4"
    >
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss community invitation"
        className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-sm text-muted transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-offset-1"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <h2 className="flex items-center gap-2 pr-7 font-display text-[18px] leading-tight text-foreground">
        <DiscordIcon className="h-4 w-4 shrink-0 text-accent-hover" />
        {label}
      </h2>
      <p className="mt-2 pr-2 text-xs leading-relaxed text-secondary">
        Talk independent film with filmmakers and audiences, and hear when new selections are published.
      </p>
      <a
        href={inviteUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3.5 inline-flex h-9 w-full items-center justify-center gap-2 rounded-sm border border-accent/50 bg-accent/10 px-3 text-xs font-medium text-foreground transition-colors hover:border-accent hover:bg-accent/15 focus-visible:outline-offset-2"
      >
        <DiscordIcon className="h-3.5 w-3.5" />
        Join Discord
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </a>
    </aside>
  );
}

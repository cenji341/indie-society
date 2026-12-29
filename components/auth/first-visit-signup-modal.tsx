"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  SIGNUP_PROMPT_DELAY_MS,
  hasActiveMediaPlayback,
  hasOpenBlockingDialog,
  isSignupPromptEligiblePath,
  markSignupPromptDismissed,
  readSignupPromptDismissal,
} from "@/lib/auth/signup-prompt";

/**
 * First-visit invitation for anonymous visitors. It waits briefly after the
 * page has loaded, appears once per 30-day dismissal window, never renders for
 * authenticated users, and never blocks page navigation or public playback.
 */
export function FirstVisitSignupModal({ isAuthenticated }: { isAuthenticated: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const initialPathRef = useRef<string | null>(pathname ?? null);
  const currentPathRef = useRef<string | null>(pathname ?? null);
  const evaluatedRef = useRef(false);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const primaryActionRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    currentPathRef.current = pathname ?? null;
  }, [pathname]);

  useEffect(() => {
    if (isAuthenticated) {
      evaluatedRef.current = true;
      markSignupPromptDismissed();
      if (open) {
        window.setTimeout(() => setOpen(false), 0);
      }
      return;
    }
    if (evaluatedRef.current) return;
    if (!isSignupPromptEligiblePath(initialPathRef.current)) {
      evaluatedRef.current = true;
      return;
    }
    if (readSignupPromptDismissal() === "dismissed") {
      evaluatedRef.current = true;
      return;
    }

    let cancelled = false;
    let timer: number | null = null;

    const evaluate = () => {
      if (cancelled || evaluatedRef.current) return;
      evaluatedRef.current = true;
      if (readSignupPromptDismissal() === "dismissed") return;
      if (currentPathRef.current !== initialPathRef.current) return;
      if (!isSignupPromptEligiblePath(currentPathRef.current)) return;
      if (typeof document === "undefined") return;
      if (hasOpenBlockingDialog(document) || hasActiveMediaPlayback(document)) return;
      previouslyFocusedRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOpen(true);
    };

    const schedule = () => {
      if (cancelled) return;
      timer = window.setTimeout(evaluate, SIGNUP_PROMPT_DELAY_MS);
    };

    if (typeof document !== "undefined" && document.readyState !== "complete") {
      window.addEventListener("load", schedule, { once: true });
    } else {
      schedule();
    }

    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("load", schedule);
    };
  }, [isAuthenticated, open]);

  const dismiss = useCallback(() => {
    markSignupPromptDismissed();
    setOpen(false);
  }, []);

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    if (nextOpen) {
      setOpen(true);
      return;
    }
    markSignupPromptDismissed();
    setOpen(false);
  }, []);

  if (isAuthenticated) return null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showClose={false}
        className="max-w-[430px] overflow-hidden rounded-lg border-border bg-card p-0 sm:p-0"
        onOpenAutoFocus={(event) => {
          if (primaryActionRef.current) {
            event.preventDefault();
            primaryActionRef.current.focus();
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const previous = previouslyFocusedRef.current;
          previouslyFocusedRef.current = null;
          if (previous && document.contains(previous)) previous.focus();
        }}
      >
        <div className="first-visit-signup-enter relative p-6 sm:p-8">
          <div className="mb-5 flex items-center gap-3">
            <span className="accent-dot" aria-hidden="true" />
            <p className="eyebrow">Independent cinema, considered</p>
          </div>

          <DialogTitle className="display-title text-[clamp(1.9rem,5vw,2.35rem)]">
            Join Indie Society
          </DialogTitle>
          <DialogDescription className="mt-3 text-[15px] leading-relaxed">
            Discover independent films, follow your favorite filmmakers, save films to your watchlist, and
            connect with a growing creative community.
          </DialogDescription>

          <div className="mt-7 space-y-3">
            <Button asChild size="lg" className="w-full">
              <Link ref={primaryActionRef} href="/signup" onClick={dismiss}>
                Create Free Account
              </Link>
            </Button>
            <button
              type="button"
              onClick={dismiss}
              className="w-full rounded-sm px-3 py-2 text-center text-[13px] text-secondary underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-offset-2"
            >
              Continue Watching Without an Account
            </button>
          </div>

          <DialogClose
            type="button"
            aria-label="Close signup prompt"
            className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-sm text-muted transition-colors hover:bg-elevated hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

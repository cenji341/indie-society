// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirstVisitSignupModal } from "@/components/auth/first-visit-signup-modal";
import {
  SIGNUP_PROMPT_DELAY_MS,
  SIGNUP_PROMPT_STORAGE_KEY,
  SIGNUP_PROMPT_TTL_MS,
  hasActiveMediaPlayback,
  hasOpenBlockingDialog,
  isSignupPromptEligiblePath,
  markSignupPromptDismissed,
  parseSignupPromptDismissal,
  readSignupPromptDismissal,
  resetSignupPromptMemory,
} from "@/lib/auth/signup-prompt";

const nav = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}));

vi.mock("next/link", () => ({
  default: function MockLink({
    href,
    children,
    ...rest
  }: { href: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

function setReadyState(state: DocumentReadyState) {
  Object.defineProperty(document, "readyState", {
    configurable: true,
    value: state,
  });
}

function renderModal(isAuthenticated = false) {
  return render(<FirstVisitSignupModal isAuthenticated={isAuthenticated} />);
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  nav.pathname = "/";
  window.localStorage.clear();
  window.sessionStorage.clear();
  resetSignupPromptMemory();
  vi.useFakeTimers();
  setReadyState("complete");
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanup();
});

describe("signup prompt persistence helpers", () => {
  it("stores only a timestamp in a versioned namespaced key and expires after 30 days", () => {
    const now = 1_800_000_000_000;
    markSignupPromptDismissed(now);
    const raw = window.localStorage.getItem(SIGNUP_PROMPT_STORAGE_KEY);
    expect(raw).toBe(JSON.stringify({ dismissedAt: now }));
    expect(readSignupPromptDismissal(now + SIGNUP_PROMPT_TTL_MS - 1)).toBe("dismissed");
    expect(readSignupPromptDismissal(now + SIGNUP_PROMPT_TTL_MS)).toBe("expired");
    // Expired entries are cleaned up and treated as eligible again.
    expect(window.localStorage.getItem(SIGNUP_PROMPT_STORAGE_KEY)).toBeNull();
    expect(readSignupPromptDismissal(now + SIGNUP_PROMPT_TTL_MS)).toBe("none");
  });

  it("rejects malformed, invalid and far-future records gracefully", () => {
    expect(parseSignupPromptDismissal(null)).toBe("none");
    expect(parseSignupPromptDismissal("not json")).toBe("none");
    expect(parseSignupPromptDismissal("null")).toBe("none");
    expect(parseSignupPromptDismissal("[]")).toBe("none");
    expect(parseSignupPromptDismissal(JSON.stringify({ dismissedAt: "yesterday" }))).toBe("none");
    expect(parseSignupPromptDismissal(JSON.stringify({ dismissedAt: -1 }))).toBe("none");
    expect(parseSignupPromptDismissal(JSON.stringify({ dismissedAt: 1_900_000_000_000 }), 1_800_000_000_000)).toBe("none");
  });

  it("handles blocked storage using an in-memory fallback", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readSignupPromptDismissal()).toBe("none");
    expect(() => markSignupPromptDismissed(1_800_000_000_000)).not.toThrow();
    expect(readSignupPromptDismissal(1_800_000_000_000 + 1000)).toBe("dismissed");
    expect(readSignupPromptDismissal(1_800_000_000_000 + SIGNUP_PROMPT_TTL_MS)).toBe("expired");
  });
});

describe("signup prompt eligibility helpers", () => {
  it("allows public routes and excludes auth, staff, dashboard and submission routes", () => {
    for (const path of ["/", "/films/caecus", "/series", "/browse", "/filmmakers/name", "/members/name", "/privacy"]) {
      expect(isSignupPromptEligiblePath(path)).toBe(true);
    }
    for (const path of ["/login", "/signup", "/forgot-password", "/reset-password", "/verify-email", "/admin", "/admin/films", "/dashboard", "/dashboard/films", "/submit", "/submit/123", "/auth/callback"]) {
      expect(isSignupPromptEligiblePath(path)).toBe(false);
    }
    expect(isSignupPromptEligiblePath("//evil.example")).toBe(false);
    expect(isSignupPromptEligiblePath(null)).toBe(false);
  });

  it("detects blocking dialogs, active video playback and loaded embed players", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("data-state", "open");
    document.body.appendChild(dialog);
    expect(hasOpenBlockingDialog(document)).toBe(true);
    dialog.remove();
    expect(hasOpenBlockingDialog(document)).toBe(false);

    const video = document.createElement("video");
    Object.defineProperty(video, "paused", { configurable: true, value: true });
    Object.defineProperty(video, "ended", { configurable: true, value: false });
    document.body.appendChild(video);
    expect(hasActiveMediaPlayback(document)).toBe(false);
    Object.defineProperty(video, "paused", { configurable: true, value: false });
    expect(hasActiveMediaPlayback(document)).toBe(true);
    video.remove();

    const embed = document.createElement("div");
    embed.setAttribute("data-testid", "film-player-embed");
    const iframe = document.createElement("iframe");
    iframe.src = "https://www.youtube-nocookie.com/embed/example";
    embed.appendChild(iframe);
    document.body.appendChild(embed);
    expect(hasActiveMediaPlayback(document)).toBe(true);
    embed.remove();
    expect(hasActiveMediaPlayback(document)).toBe(false);
  });
});

describe("FirstVisitSignupModal", () => {
  it("waits for the page and approximately two seconds before inviting an anonymous visitor", () => {
    renderModal();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    advance(SIGNUP_PROMPT_DELAY_MS - 1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    advance(1);
    expect(screen.getByRole("dialog", { name: "Join Indie Society" })).toBeInTheDocument();
    expect(screen.getByText(/Discover independent films/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create Free Account" })).toHaveAttribute("href", "/signup");
    expect(screen.getByRole("button", { name: "Continue Watching Without an Account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close signup prompt" })).toBeInTheDocument();
  });

  it("waits for the window load event when the document is still loading", () => {
    setReadyState("loading");
    renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS * 2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event("load"));
    });
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.getByRole("dialog", { name: "Join Indie Society" })).toBeInTheDocument();
  });

  it("closes on the X button and remembers the dismissal", () => {
    renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    fireEvent.click(screen.getByRole("button", { name: "Close signup prompt" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(SIGNUP_PROMPT_STORAGE_KEY) ?? "{}")).toHaveProperty("dismissedAt");
  });

  it("closes on Continue Watching Without an Account without navigating", () => {
    const before = window.location.href;
    renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    fireEvent.click(screen.getByRole("button", { name: "Continue Watching Without an Account" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.location.href).toBe(before);
    expect(readSignupPromptDismissal()).toBe("dismissed");
  });

  it("closes on Escape and restores focus to the previously focused control", () => {
    const trigger = document.createElement("button");
    trigger.textContent = "Opener";
    document.body.appendChild(trigger);
    trigger.focus();
    renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(trigger).not.toHaveFocus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape", code: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    advance(0);
    expect(trigger).toHaveFocus();
    expect(readSignupPromptDismissal()).toBe("dismissed");
  });

  it("dismisses when the visitor chooses to create a free account", () => {
    renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    fireEvent.click(screen.getByRole("link", { name: "Create Free Account" }));
    expect(readSignupPromptDismissal()).toBe("dismissed");
  });

  it("does not show again within 30 days and shows again after the record expires", () => {
    window.localStorage.setItem(SIGNUP_PROMPT_STORAGE_KEY, JSON.stringify({ dismissedAt: Date.now() - 1000 }));
    const first = renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    first.unmount();

    nav.pathname = "/films/example";
    window.localStorage.setItem(
      SIGNUP_PROMPT_STORAGE_KEY,
      JSON.stringify({ dismissedAt: Date.now() - SIGNUP_PROMPT_TTL_MS - 1000 }),
    );
    renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.getByRole("dialog", { name: "Join Indie Society" })).toBeInTheDocument();
  });

  it("never shows for authenticated visitors and records a dismissal for post-logout safety", () => {
    renderModal(true);
    advance(SIGNUP_PROMPT_DELAY_MS * 2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(readSignupPromptDismissal()).toBe("dismissed");
  });

  it("immediately closes and records dismissal if the visitor becomes authenticated", () => {
    const { rerender } = renderModal(false);
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    rerender(<FirstVisitSignupModal isAuthenticated />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(readSignupPromptDismissal()).toBe("dismissed");

    rerender(<FirstVisitSignupModal isAuthenticated={false} />);
    advance(SIGNUP_PROMPT_DELAY_MS * 2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not show on excluded routes, after route changes, or when another dialog is open", () => {
    nav.pathname = "/login";
    const excluded = renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    excluded.unmount();

    nav.pathname = "/";
    const moving = renderModal();
    nav.pathname = "/films/second-film";
    moving.rerender(<FirstVisitSignupModal isAuthenticated={false} />);
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    moving.unmount();

    nav.pathname = "/";
    const otherDialog = document.createElement("div");
    otherDialog.setAttribute("role", "dialog");
    otherDialog.setAttribute("data-state", "open");
    document.body.appendChild(otherDialog);
    renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.queryByRole("dialog", { name: "Join Indie Society" })).not.toBeInTheDocument();
  });

  it("does not interrupt active video or embedded player playback", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "paused", { configurable: true, value: false });
    Object.defineProperty(video, "ended", { configurable: true, value: false });
    document.body.appendChild(video);
    const first = renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    first.unmount();
    video.remove();

    const embed = document.createElement("div");
    embed.setAttribute("data-testid", "film-player-embed");
    const iframe = document.createElement("iframe");
    iframe.src = "https://player.vimeo.com/video/123";
    embed.appendChild(iframe);
    document.body.appendChild(embed);
    renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("fails gracefully with blocked storage and does not reappear during the session", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const first = renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.getByRole("dialog", { name: "Join Indie Society" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue Watching Without an Account" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    first.unmount();

    renderModal();
    advance(SIGNUP_PROMPT_DELAY_MS);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

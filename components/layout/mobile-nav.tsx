"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  Bell,
  Bookmark,
  Compass,
  Film,
  Flag,
  HeartHandshake,
  Home,
  Info,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  Shield,
  Tv,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DiscordIcon } from "@/components/icons/discord-icon";
import { getVerifiedDiscordInviteUrl } from "@/lib/config/community";
import { Wordmark } from "./wordmark";
import { isStaff } from "@/lib/permissions/roles";
import type { Role } from "@/lib/permissions/roles";
import { cn } from "@/lib/utils/cn";

export function MobileNav({
  user,
  signOut,
}: {
  user: { displayName: string; username: string; role: Role; unreadCount: number } | null;
  signOut: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const sort = searchParams?.get("sort") ?? null;
  const discordUrl = getVerifiedDiscordInviteUrl();

  const onFilms = pathname === "/films" || pathname.startsWith("/films/");
  const filmsAZ = onFilms && sort === "title_asc";

  const primary = [
    { href: "/", label: "Home", icon: Home, active: pathname === "/" },
    { href: "/films", label: "Discover films", icon: Compass, active: (onFilms && !filmsAZ) || pathname === "/browse" },
    { href: "/films?sort=title_asc", label: "Films A to Z", icon: Film, active: filmsAZ },
    { href: "/series", label: "Series", icon: Tv, active: pathname === "/series" || pathname.startsWith("/series/") },
    { href: "/filmmakers", label: "Filmmakers", icon: Users, active: pathname === "/filmmakers" || pathname.startsWith("/filmmakers/") },
    { href: "/feedback", label: "Feedback & reporting", icon: Flag, active: pathname === "/feedback" },
    { href: "/about", label: "About Indie Society", icon: Info, active: pathname === "/about" },
    { href: "/support", label: "Support Indie Society", icon: HeartHandshake, active: pathname === "/support" },
  ];

  const library = [
    { href: "/dashboard/watchlist", label: "Watchlist", icon: Bookmark, active: pathname.startsWith("/dashboard/watchlist") },
    { href: "/submit", label: "Submit a project", icon: Upload, active: pathname === "/submit" || pathname.startsWith("/submit/") },
    ...(user
      ? [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, active: pathname.startsWith("/dashboard") && !pathname.startsWith("/dashboard/watchlist") }]
      : []),
  ];

  return (
    <>
      <div className="flex items-center gap-1 lg:hidden">
        <Link
          href="/films"
          aria-label="Search films"
          className="inline-flex h-11 w-11 items-center justify-center rounded-sm text-secondary transition-colors hover:bg-elevated hover:text-foreground md:hidden"
        >
          <Search className="h-[18px] w-[18px]" aria-hidden="true" />
        </Link>
        <button
          type="button"
          ref={triggerRef}
          onClick={() => setOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={open}
          className="inline-flex h-11 w-11 items-center justify-center rounded-sm text-foreground transition-colors hover:bg-elevated"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showClose={false}
          onCloseAutoFocus={(event) => { event.preventDefault(); triggerRef.current?.focus(); }}
          className="ui-drawer left-auto right-0 top-0 h-dvh max-h-dvh w-[88vw] max-w-sm translate-x-0 translate-y-0 overflow-y-auto rounded-none border-y-0 border-r-0 border-l border-border bg-surface p-0 sm:p-0"
        >
          <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
            <DialogTitle className="sr-only">Navigation menu</DialogTitle>
            <span onClick={() => setOpen(false)}>
              <Wordmark />
            </span>
            <DialogPrimitive.Close
              className="inline-flex h-11 w-11 items-center justify-center rounded-sm text-secondary transition-colors hover:bg-elevated hover:text-foreground"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>

          <form action="/films" method="get" role="search" className="px-5 pt-4" onSubmit={() => setOpen(false)}>
            <label htmlFor="mobile-search" className="sr-only">
              Search films
            </label>
            <div className="relative flex h-10 items-center rounded-full border border-border-subtle bg-background focus-within:border-accent/60">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted" aria-hidden="true" />
              <input
                id="mobile-search"
                type="search"
                name="q"
                maxLength={80}
                placeholder="Search films, people, genres"
                className="h-full w-full rounded-full bg-transparent pl-9 pr-3 text-sm text-foreground outline-none placeholder:text-muted focus-visible:outline-none"
              />
            </div>
          </form>

          <div className="flex flex-col gap-1 px-3 py-4">
            {user ? (
              <div className="mb-3 rounded-md border border-border-subtle bg-card p-4">
                <p className="truncate text-sm font-medium text-foreground">{user.displayName}</p>
                <Link href={`/members/${user.username}`} className="block truncate text-sm text-secondary hover:underline" onClick={() => setOpen(false)}>@{user.username}</Link>
                <Link href={`/members/${user.username}/following`} onClick={() => setOpen(false)} className="mt-2 inline-block py-2 text-sm hover:underline">Following</Link>
              </div>
            ) : null}

            <nav aria-label="Mobile" className="flex flex-col">
              {primary.map((item) => {
                const Icon = item.icon;
                const active = item.active;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      if (item.href === "/films" && typeof window !== "undefined") {
                        const input = document.getElementById("mobile-search") as HTMLInputElement | null;
                        if (input && input.value.trim()) {
                          input.form?.submit();
                          return;
                        }
                      }
                      setOpen(false);
                    }}
                    className={cn(
                      "flex items-center gap-3 rounded-sm px-3 py-3 text-[15px] transition-colors",
                      active ? "bg-elevated text-foreground" : "text-secondary hover:bg-elevated hover:text-foreground",
                    )}
                  >
                    <Icon className={cn("h-[18px] w-[18px]", active ? "text-accent-hover" : "text-muted")} aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
              {discordUrl ? (
                <a
                  href={discordUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-sm px-3 py-3 text-[15px] text-secondary transition-colors hover:bg-elevated hover:text-foreground"
                >
                  <DiscordIcon className="h-[18px] w-[18px] text-muted" />
                  Join our Discord
                </a>
              ) : null}
              <div className="my-2 h-px bg-border-subtle" aria-hidden="true" />
              {library.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={item.active ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-sm px-3 py-2.5 text-sm transition-colors",
                      item.active ? "bg-elevated text-foreground" : "text-secondary hover:bg-elevated hover:text-foreground",
                    )}
                  >
                    <Icon className={cn("h-4 w-4", item.active ? "text-accent-hover" : "text-muted")} aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {user ? (
              <>
                <div className="my-3 h-px bg-border-subtle" />
                <nav aria-label="Account" className="flex flex-col">
                  {[
                    {
                      href: "/dashboard/films",
                      label: "My projects",
                      icon: Film,
                      active: pathname.startsWith("/dashboard/films") || pathname.startsWith("/dashboard/series"),
                    },
                    { href: "/dashboard/notifications", label: "Notifications", icon: Bell, active: pathname.startsWith("/dashboard/notifications") },
                    { href: "/dashboard/settings", label: "Settings", icon: Settings, active: pathname.startsWith("/dashboard/settings") },
                    ...(isStaff(user.role)
                      ? [{ href: "/admin", label: "Moderation", icon: Shield, active: pathname === "/admin" || pathname.startsWith("/admin/") }]
                      : []),
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={item.active ? "page" : undefined}
                        onClick={() => setOpen(false)}
                        className={cn(
                          "flex items-center gap-3 rounded-sm px-3 py-2.5 text-sm transition-colors",
                          item.active ? "bg-elevated text-foreground" : "text-secondary hover:bg-elevated hover:text-foreground",
                        )}
                      >
                        <Icon className={cn("h-4 w-4", item.active ? "text-accent-hover" : "text-muted")} aria-hidden="true" />
                        {item.label}
                        {item.label === "Notifications" && user.unreadCount > 0 ? (
                          <span className="ml-auto rounded-full bg-accent-strong px-1.5 text-[10px] font-semibold leading-4 text-accent-ink">
                            {user.unreadCount}
                          </span>
                        ) : null}
                      </Link>
                    );
                  })}
                </nav>
                <div className="my-3 h-px bg-border-subtle" />
                <form action={signOut}>
                  <button
                    type="submit"
                    className="flex w-full items-center gap-3 rounded-sm px-3 py-2.5 text-left text-sm text-secondary hover:bg-elevated hover:text-foreground"
                  >
                    <LogOut className="h-4 w-4 text-muted" aria-hidden="true" /> Sign out
                  </button>
                </form>
              </>
            ) : (
              <div className="mt-4 flex flex-col gap-2 border-t border-border-subtle pt-5">
                <Button asChild size="lg">
                  <Link href="/submit" onClick={() => setOpen(false)}>
                    Submit your film
                  </Link>
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button asChild variant="secondary">
                    <Link href="/login" onClick={() => setOpen(false)}>Log in</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/signup" onClick={() => setOpen(false)}>Join</Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

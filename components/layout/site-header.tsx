import Link from "next/link";
import { ArrowRight, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Wordmark } from "./wordmark";
import { MobileNav } from "./mobile-nav";
import { UserMenu } from "./user-menu";
import { getAuthContext } from "@/lib/auth/session";
import { signOutAction } from "@/lib/actions/auth";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/utils/storage";
import { isStaff } from "@/lib/permissions/roles";

export async function SiteHeader({ unreadCount: providedUnread, staffWorkspace = false }: { unreadCount?: number; staffWorkspace?: boolean } = {}) {
  const ctx = await getAuthContext();
  let unreadCount = providedUnread ?? 0;
  if (providedUnread === undefined && ctx) {
    const supabase = await createClient();
    const { count } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", ctx.user.id)
      .is("read_at", null);
    unreadCount = count ?? 0;
  }
  const avatarUrl = ctx ? publicStorageUrl("avatars", ctx.profile.avatar_path) : null;

  return (
    <header className="safe-header sticky top-0 z-40 border-b border-border-subtle bg-background/95 backdrop-blur-md">
      <div className="flex h-16 w-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-5">
          <div className="lg:hidden">
            <Wordmark />
          </div>

          {staffWorkspace ? (
            <Link href="/admin" className="hidden items-center gap-2 text-sm font-medium text-foreground lg:flex">
              <span className="accent-dot" aria-hidden="true" /> Indie Society Staff
            </Link>
          ) : <form
            action="/films"
            method="get"
            role="search"
            className="hidden w-full max-w-[520px] items-center md:flex"
          >
            <div className="relative flex h-9 w-full items-center rounded-full border border-border-subtle bg-surface/80 transition-colors focus-within:border-accent/60 focus-within:ring-1 focus-within:ring-accent/20">
              <label htmlFor="global-search" className="sr-only">
                Search films and filmmakers
              </label>
              <input
                id="global-search"
                type="search"
                name="q"
                maxLength={80}
                placeholder="Search films, people, genres"
                className="h-full w-full rounded-full bg-transparent pl-4 pr-10 text-[13px] text-foreground outline-none placeholder:text-muted focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              <button
                type="submit"
                aria-label="Search films"
                className="absolute right-1 inline-flex h-7 w-7 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated hover:text-accent-hover focus-visible:outline-offset-1"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>}
        </div>

        <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
          {!staffWorkspace && <Button asChild variant="ghost" size="sm" className="h-9 text-[13px]">
            <Link href="/submit">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Submit Project
            </Link>
          </Button>}
          {ctx ? (
            <UserMenu
              displayName={ctx.profile.display_name}
              username={ctx.profile.username}
              role={ctx.profile.role}
              avatarUrl={avatarUrl}
              unreadCount={unreadCount}
              signOut={signOutAction}
            />
          ) : (
            <div className="flex items-center gap-1 pl-1">
              <Link
                href="/login"
                className="rounded-sm px-3 py-2 text-[13px] text-secondary transition-colors hover:text-foreground"
              >
                Log in
              </Link>
              <Button asChild size="sm" className="h-9">
                <Link href="/signup">
                  Join the Society <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          )}
        </div>

        <MobileNav
          user={
            ctx
              ? {
                  displayName: ctx.profile.display_name,
                  username: ctx.profile.username,
                  role: ctx.profile.role,
                  unreadCount,
                }
              : null
          }
          signOut={signOutAction}
        />
      </div>
      {!staffWorkspace && ctx && isStaff(ctx.profile.role) ? (
        <div className="hidden border-t border-border-subtle bg-surface/60 lg:block">
          <div className="flex h-7 w-full items-center justify-end gap-4 px-4 text-xs text-muted sm:px-6 lg:px-8">
            <span className="text-muted">Staff view</span>
            <Link href="/admin" className="text-secondary hover:text-foreground">
              Moderation
            </Link>
            <Link href="/admin/submissions" className="text-secondary hover:text-foreground">
              Queue
            </Link>
            <Link href="/admin/reports" className="text-secondary hover:text-foreground">
              Reports
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}

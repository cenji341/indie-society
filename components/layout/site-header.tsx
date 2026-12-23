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

export async function SiteHeader({ unreadCount: providedUnread }: { unreadCount?: number } = {}) {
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
    <header className="sticky top-0 z-40 border-b border-border-subtle bg-background/88 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-6">
          <div className="lg:hidden">
            <Wordmark />
          </div>

          <form
            action="/films"
            method="get"
            role="search"
            className="hidden w-full max-w-md items-center md:flex"
          >
            <div className="relative flex h-10 w-full items-center rounded-full border border-border bg-surface/80 transition-colors focus-within:border-accent/70 focus-within:ring-1 focus-within:ring-accent/25">
              <label htmlFor="global-search" className="sr-only">
                Search films and filmmakers
              </label>
              <input
                id="global-search"
                type="search"
                name="q"
                maxLength={80}
                placeholder="Search films, genres, filmmakers"
                className="h-full w-full rounded-full bg-transparent pl-4 pr-11 text-sm text-foreground outline-none placeholder:text-muted focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              <button
                type="submit"
                aria-label="Search films"
                className="absolute right-1 inline-flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-elevated hover:text-accent-hover focus-visible:outline-offset-1"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>

        <div className="hidden shrink-0 items-center gap-2 lg:flex">
          <Button asChild variant="ghost" size="sm">
            <Link href="/submit">
              <Upload className="h-4 w-4" aria-hidden="true" /> Submit a Film
            </Link>
          </Button>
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
            <div className="flex items-center gap-2 pl-1">
              <Link
                href="/login"
                className="rounded-sm px-3 py-2 text-sm text-secondary transition-colors hover:text-foreground"
              >
                Log in
              </Link>
              <Button asChild size="sm">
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
      {ctx && isStaff(ctx.profile.role) ? (
        <div className="hidden border-t border-border-subtle bg-surface/60 lg:block">
          <div className="mx-auto flex h-8 w-full max-w-[1600px] items-center justify-end gap-4 px-4 text-xs text-muted sm:px-6 lg:px-8">
            <span className="text-muted">Staff view</span>
            <Link href="/admin" className="text-secondary hover:text-foreground">
              Moderation overview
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

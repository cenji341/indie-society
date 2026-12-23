import Link from "next/link";
import { Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Wordmark } from "./wordmark";
import { DesktopNav } from "./nav-links";
import { MobileNav } from "./mobile-nav";
import { UserMenu } from "./user-menu";
import { getAuthContext } from "@/lib/auth/session";
import { signOutAction } from "@/lib/actions/auth";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/utils/storage";
import { isStaff } from "@/lib/permissions/roles";

export async function SiteHeader() {
  const ctx = await getAuthContext();
  let unreadCount = 0;
  if (ctx) {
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
    <header className="sticky top-0 z-40 border-b border-border-subtle bg-background/92 backdrop-blur-md">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-8">
          <Wordmark />
          <DesktopNav />
        </div>

        <div className="hidden items-center gap-1.5 md:flex">
          <Link
            href="/films"
            aria-label="Search films"
            className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-secondary transition-colors hover:bg-elevated hover:text-foreground"
          >
            <Search className="h-[18px] w-[18px]" aria-hidden="true" />
          </Link>
          <Button asChild variant="ghost" size="sm" className="hidden lg:inline-flex">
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
            <div className="flex items-center gap-2 pl-2">
              <Link
                href="/login"
                className="rounded-sm px-3 py-2 text-sm text-secondary transition-colors hover:text-foreground"
              >
                Log in
              </Link>
              <Button asChild size="sm">
                <Link href="/signup">Join the Society</Link>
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
        <div className="hidden border-t border-border-subtle bg-surface/60 md:block">
          <div className="container-page flex h-8 items-center justify-end gap-4 text-xs text-muted">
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

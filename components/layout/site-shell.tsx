import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";
import { SideRail } from "./side-rail";
import { getAuthContext } from "@/lib/auth/session";
import { publicStorageUrl } from "@/lib/utils/storage";
import { getVerifiedDiscordInviteUrl } from "@/lib/config/community";
import { createClient } from "@/lib/supabase/server";

/**
 * Shared page shell. `withSideRail` is enabled for the public-facing site only
 * so dashboards and admin keep their own dedicated navigation without a
 * duplicate rail.
 */
export async function SiteShell({
  children,
  withSideRail = false,
}: {
  children: React.ReactNode;
  withSideRail?: boolean;
}) {
  if (!withSideRail) {
    return (
      <div className="flex min-h-dvh flex-col">
        <SiteHeader />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
        <SiteFooter />
      </div>
    );
  }

  const ctx = await getAuthContext();
  const avatarUrl = ctx ? publicStorageUrl("avatars", ctx.profile.avatar_path) : null;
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

  return (
    <div className="min-h-dvh bg-background">
      <SideRail
        user={
          ctx
            ? {
                displayName: ctx.profile.display_name,
                username: ctx.profile.username,
                role: ctx.profile.role,
                avatarUrl,
              }
            : null
        }
        unreadCount={unreadCount}
        discordUrl={getVerifiedDiscordInviteUrl()}
      />
      <div className="flex min-h-dvh flex-col lg:pl-16">
        <SiteHeader unreadCount={unreadCount} />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}

import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";
import { SideRail } from "./side-rail";
import { FirstVisitSignupModal } from "@/components/auth/first-visit-signup-modal";
import { getAuthContext } from "@/lib/auth/session";
import { publicStorageUrl } from "@/lib/utils/storage";
import { getVerifiedDiscordInviteUrl } from "@/lib/config/community";
import { createClient } from "@/lib/supabase/server";

/**
 * Shared application shell used by public, dashboard, submission and staff
 * layouts. The global navigation rail and mobile drawer remain available on
 * every main application page so visitors can always return home and move
 * between streaming, creator and staff areas without duplicate headers.
 */
export async function SiteShell({ children, staffWorkspace = false }: { children: React.ReactNode; staffWorkspace?: boolean }) {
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
        <SiteHeader unreadCount={unreadCount} staffWorkspace={staffWorkspace} />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
        {!staffWorkspace && <SiteFooter />}
      </div>
      <FirstVisitSignupModal isAuthenticated={Boolean(ctx)} />
    </div>
  );
}

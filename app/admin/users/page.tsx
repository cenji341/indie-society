import type { Metadata } from "next";
import { Card } from "@/components/ui/misc";
import { RoleChangeForm, SpotlightForm } from "@/components/moderation/moderation-controls";
import { requireAdmin } from "@/lib/auth/session";
import { listAdminUsers } from "@/lib/queries/admin";
import { listAllFilmmakersForSelect } from "@/lib/queries/filmmakers";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS, isRole } from "@/lib/permissions/roles";
import { formatDate } from "@/lib/utils/format";
import { firstParam, type RawSearchParams } from "@/lib/validation/queries";

export const metadata: Metadata = { title: "Users & roles" };

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const { profile, user } = await requireAdmin();
  const params = await searchParams;
  const error = firstParam(params.error);

  const supabase = await createClient();
  const [users, filmmakers, settingRes] = await Promise.all([
    listAdminUsers(user.id),
    listAllFilmmakersForSelect(),
    supabase.from("site_settings").select("value").eq("key", "featured_filmmaker").maybeSingle(),
  ]);

  const settingValue = settingRes.data?.value as Record<string, unknown> | undefined;
  const currentSpotlightUserId = typeof settingValue?.user_id === "string" ? settingValue.user_id : "";

  return (
    <div className="space-y-6">
      {error === "forbidden" ? (
        <p role="alert" className="rounded-sm border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-sm text-accent-hover">
          Administrator access is required to manage roles and the homepage spotlight.
        </p>
      ) : null}

      <Card className="p-5 sm:p-6">
        <h2 className="font-display text-2xl text-foreground">Homepage filmmaker spotlight</h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-secondary">
          Choose which active filmmaker appears in the Filmmaker Spotlight section of the public homepage.
          Choose “No spotlight” to show the general filmmaker invitation instead.
        </p>
        <div className="mt-5 max-w-2xl">
          <SpotlightForm filmmakers={filmmakers} currentUserId={currentSpotlightUserId} />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-border-subtle p-5 sm:p-6">
          <h2 className="font-display text-2xl text-foreground">Members &amp; roles</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-secondary">
            Roles are changed only through the trusted <code>admin_set_user_role</code> database function, which
            verifies that the caller is an administrator, blocks self-changes, protects the last administrator,
            and records an audit entry. You cannot change your own role ({ROLE_LABELS[profile.role]}).
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-border-subtle bg-surface/60 text-[11px] uppercase tracking-[0.14em] text-muted">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Member</th>
                <th scope="col" className="px-5 py-3 font-medium">Current role</th>
                <th scope="col" className="px-5 py-3 font-medium">Joined</th>
                <th scope="col" className="px-5 py-3 font-medium">Change role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {users.map((item) => {
                const role = isRole(item.role) ? item.role : "member";
                return (
                  <tr key={item.id} className="align-top">
                    <td className="px-5 py-4">
                      <p className="font-medium text-foreground">
                        {item.display_name}
                        {item.is_self ? <span className="ml-2 rounded-xs border border-border px-1.5 py-0.5 text-[10px] text-muted">You</span> : null}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">@{item.username}</p>
                    </td>
                    <td className="px-5 py-4 text-secondary">{ROLE_LABELS[role]}</td>
                    <td className="px-5 py-4 text-secondary">{formatDate(item.created_at)}</td>
                    <td className="px-5 py-4">
                      {item.is_self ? (
                        <p className="text-xs text-muted">You can&apos;t change your own role.</p>
                      ) : (
                        <RoleChangeForm userId={item.id} currentRole={role} username={item.username} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {users.length >= 300 ? (
          <p className="border-t border-border-subtle px-5 py-3 text-xs text-muted">Showing the 300 most recent accounts.</p>
        ) : null}
      </Card>
    </div>
  );
}

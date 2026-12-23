import type { Metadata } from "next";
import { SiteShell } from "@/components/layout/site-shell";
import { AdminNav } from "@/components/admin/admin-nav";
import { requireStaff } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/permissions/roles";

export const metadata: Metadata = {
  title: { default: "Moderation", template: "%s — Moderation — Indie Society" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireStaff();
  return (
    <SiteShell>
      <div className="border-b border-border-subtle bg-surface/50">
        <div className="container-page flex flex-col gap-4 py-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="eyebrow flex items-center gap-2">
              <span className="accent-dot" aria-hidden="true" /> Staff area
            </p>
            <h1 className="mt-2 font-display text-3xl leading-tight text-foreground">Moderation</h1>
            <p className="mt-1 text-xs text-muted">
              Signed in as {profile.display_name} · {ROLE_LABELS[profile.role]}
            </p>
          </div>
          <AdminNav isAdmin={profile.role === "admin"} />
        </div>
      </div>
      <div className="container-page flex-1 py-8 sm:py-10">{children}</div>
    </SiteShell>
  );
}

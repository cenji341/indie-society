import type { Metadata } from "next";
import { SiteShell } from "@/components/layout/site-shell";
import { AdminNav, WorkspaceTabs, StaffHomeLink } from "@/components/admin/admin-nav";
import { requireStaff } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/permissions/roles";
import { ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: { default: "Staff", template: "%s - Staff - Indie Society" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireStaff();
  const isAdmin = profile.role === "admin";
  return (
    <SiteShell staffWorkspace>
      <div className="mx-auto flex w-full max-w-[1800px] flex-1 flex-col lg:flex-row">
        <aside aria-label="Staff navigation" className="border-b border-border-subtle bg-surface/50 p-4 sm:p-5 lg:w-[226px] lg:shrink-0 lg:border-b-0 lg:border-r">
          <div className="lg:sticky lg:top-20">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-accent/30 bg-accent/10 text-accent"><ShieldCheck className="h-5 w-5" aria-hidden="true" /></div>
              <div className="min-w-0">
                <h1 className="font-display text-xl leading-tight text-foreground">Staff workspace</h1>
                <p className="mt-0.5 truncate text-xs text-muted">{ROLE_LABELS[profile.role]}</p>
              </div>
            </div>
            <AdminNav isAdmin={isAdmin} />
            <div className="mt-4 hidden border-t border-border-subtle pt-4 lg:block"><StaffHomeLink /></div>
          </div>
        </aside>
        <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 2xl:px-10">
          <WorkspaceTabs isAdmin={isAdmin} />
          {children}
        </div>
      </div>
    </SiteShell>
  );
}

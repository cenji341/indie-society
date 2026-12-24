import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { publicStorageUrl } from "@/lib/utils/storage";

export const metadata: Metadata = {
  title: { default: "Dashboard", template: "%s — Dashboard — Indie Society" },
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireUser("/dashboard");
  const avatarUrl = publicStorageUrl("avatars", profile.avatar_path);

  return (
    <div className="container-page grid flex-1 grid-cols-1 gap-8 py-8 sm:py-10 lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[236px_minmax(0,1fr)] xl:gap-12">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <DashboardNav
          displayName={profile.display_name}
          username={profile.username}
          role={profile.role}
          avatarUrl={avatarUrl}
        />
      </aside>
      <div className="min-w-0 max-w-full">{children}</div>
    </div>
  );
}

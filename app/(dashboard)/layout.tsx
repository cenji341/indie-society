import { SiteShell } from "@/components/layout/site-shell";
import { requireUser } from "@/lib/auth/session";

export default async function DashboardGroupLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return <SiteShell>{children}</SiteShell>;
}

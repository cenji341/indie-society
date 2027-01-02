"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ArrowUpRight, Clapperboard, ClipboardCheck, LayoutDashboard, Settings, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils/cn";

type Destination = { href: string; label: string; adminOnly?: boolean };
type Workspace = { label: string; icon: LucideIcon; destinations: Destination[]; adminOnly?: boolean };

const workspaces: Workspace[] = [
  { label: "Overview", icon: LayoutDashboard, destinations: [{ href: "/admin", label: "Overview" }] },
  { label: "Review", icon: ClipboardCheck, destinations: [
    { href: "/admin/submissions", label: "Film submissions" },
    { href: "/admin/series", label: "Series & episodes" },
    { href: "/admin/reports", label: "Community reports" },
    { href: "/admin/feedback", label: "Feedback" },
  ] },
  { label: "Catalogue", icon: Clapperboard, destinations: [
    { href: "/admin/films", label: "Films & featured" },
    { href: "/admin/authorizations", label: "Rights & permissions" },
    { href: "/admin/youtube", label: "YouTube" },
    { href: "/admin/curated", label: "Curated films", adminOnly: true },
  ] },
  { label: "Audience", icon: Users, adminOnly: true, destinations: [
    { href: "/admin/viewers", label: "Viewers" },
    { href: "/admin/users", label: "Members & roles" },
  ] },
  { label: "Analytics", icon: Activity, destinations: [{ href: "/admin/analytics", label: "Analytics" }] },
  { label: "Operations", icon: Settings, destinations: [
    { href: "/admin/audit", label: "Audit log" },
    { href: "/admin/emails", label: "Email delivery", adminOnly: true },
  ] },
];

function matches(pathname: string, href: string) {
  return pathname === href || (href !== "/admin" && pathname.startsWith(href + "/"));
}

export function getStaffWorkspaces(isAdmin: boolean) {
  return workspaces.filter((workspace) => isAdmin || !workspace.adminOnly).map((workspace) => ({
    ...workspace,
    destinations: workspace.destinations.filter((destination) => isAdmin || !destination.adminOnly),
  }));
}

export function AdminNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname() ?? "/admin";
  return (
    <nav aria-label="Staff workspaces" className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-1">
      {getStaffWorkspaces(isAdmin).map(({ label, icon: Icon, destinations }) => {
        const active = destinations.some(({ href }) => matches(pathname, href));
        return <Link key={label} href={destinations[0].href} prefetch={false}
          aria-current={active ? (pathname === destinations[0].href ? "page" : "location") : undefined}
          className={cn("ui-nav-item flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors", active ? "border-accent/35 bg-accent/10 text-accent" : "border-transparent text-secondary hover:bg-elevated hover:text-foreground")}>
          <Icon className="h-[19px] w-[19px] shrink-0" strokeWidth={1.7} aria-hidden="true" />
          {label}
        </Link>;
      })}
    </nav>
  );
}

export function WorkspaceTabs({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname() ?? "/admin";
  const workspace = getStaffWorkspaces(isAdmin).find(({ destinations }) => destinations.some(({ href }) => matches(pathname, href)));
  if (!workspace || workspace.destinations.length < 2) return null;
  return <nav aria-label={workspace.label + " tools"} className="mb-6 flex flex-wrap gap-1 rounded-lg border border-border-subtle bg-surface p-1.5">
    {workspace.destinations.map(({ href, label }) => {
      const active = matches(pathname, href);
      return <Link key={href} href={href} prefetch={false} aria-current={active ? (pathname === href ? "page" : "location") : undefined}
        className={cn("ui-nav-item inline-flex min-h-10 items-center rounded-md px-3 py-2 text-sm font-medium transition-colors", active ? "bg-elevated text-accent shadow-sm" : "text-secondary hover:bg-card hover:text-foreground")}>{label}</Link>;
    })}
  </nav>;
}

export function StaffHomeLink() {
  return <Link href="/" className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 text-sm text-secondary transition-colors hover:bg-elevated hover:text-foreground">
    Back to website <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
  </Link>;
}

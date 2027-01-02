"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Bell,
  Clapperboard,
  Film,
  LayoutDashboard,
  Settings,
  Star,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { ROLE_LABELS, canSubmitFilms, isRole } from "@/lib/permissions/roles";
import { getInitials } from "@/lib/utils/format";
import type { Role } from "@/lib/permissions/roles";

export function DashboardNav({
  displayName,
  username,
  role,
  avatarUrl,
}: {
  displayName: string;
  username: string;
  role: Role;
  avatarUrl: string | null;
}) {
  const pathname = usePathname();
  const canSubmit = canSubmitFilms(role);

  const items = [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
    { href: "/dashboard/films", label: "My projects", icon: Film, also: ["/dashboard/series"] },
    { href: "/dashboard/watchlist", label: "Watchlist", icon: Star },
    { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
    { href: "/dashboard/filmmaker", label: "Filmmaker profile", icon: Clapperboard },
    { href: "/dashboard/settings", label: "Settings", icon: Settings },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 lg:rounded-md lg:border lg:border-border-subtle lg:bg-card lg:p-4">
        {avatarUrl ? (
          <Image
            src={avatarUrl}
            alt=""
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 rounded-full border border-border object-cover"
          />
        ) : (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-elevated text-xs font-semibold text-secondary">
            {getInitials(displayName)}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{displayName}</p>
          <p className="truncate text-xs text-muted">
            @{username} · {ROLE_LABELS[isRole(role) ? role : "member"]}
          </p>
        </div>
      </div>

      <nav aria-label="Dashboard" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href ||
              pathname.startsWith(`${item.href}/`) ||
              (item.also ?? []).some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "ui-nav-item flex min-h-11 shrink-0 items-center gap-2.5 rounded-md px-3 py-2.5 text-sm transition-colors",
                active
                  ? "bg-elevated text-foreground"
                  : "text-secondary hover:bg-elevated/70 hover:text-foreground",
              )}
            >
              <Icon className={cn("h-4 w-4", active ? "text-accent-hover" : "text-muted")} aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {canSubmit ? (
        <ButtonLink href="/submit" />
      ) : (
        <div className="hidden rounded-md border border-border-subtle bg-surface/70 p-4 lg:block">
          <p className="text-sm font-medium text-foreground">Want to submit a film?</p>
          <p className="mt-1 text-xs leading-relaxed text-secondary">
            Activate your filmmaker profile from the Filmmaker profile tab.
          </p>
        </div>
      )}
    </div>
  );
}

function ButtonLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="hidden h-10 items-center justify-center gap-2 rounded-sm bg-accent-strong px-4 text-sm font-medium text-accent-ink transition-colors hover:bg-accent-strong-hover lg:flex"
    >
      <Upload className="h-4 w-4" aria-hidden="true" /> Submit a project
    </Link>
  );
}

"use client";

import { useTransition } from "react";
import Link from "next/link";
import { ChevronDown, LayoutDashboard, LogOut, Settings, Star, Film, Shield, Bell } from "lucide-react";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getInitials } from "@/lib/utils/format";
import { isStaff } from "@/lib/permissions/roles";
import type { Role } from "@/lib/permissions/roles";

export function UserMenu({
  displayName,
  username,
  role,
  avatarUrl,
  unreadCount,
  signOut,
}: {
  displayName: string;
  username: string;
  role: Role;
  avatarUrl: string | null;
  unreadCount: number;
  signOut: () => Promise<void>;
}) {
  const [pending, startTransition] = useTransition();

  const handleSignOut = () => {
    startTransition(async () => {
      await signOut();
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-border bg-surface px-2.5 text-sm text-foreground transition-colors hover:border-[#4A463D] hover:bg-elevated"
          aria-label={`Account menu for ${displayName}`}
        >
          {avatarUrl ? (
            <ResponsiveImage
              src={avatarUrl}
              alt=""
              width={24}
              height={24}
              sizes="24px"
              priority
              className="h-6 w-6 rounded-full object-cover"
            />
          ) : (
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-elevated text-[10px] font-semibold text-secondary">
              {getInitials(displayName)}
            </span>
          )}
          <span className="hidden max-w-[110px] truncate text-[13px] lg:inline">{displayName}</span>
          {unreadCount > 0 ? (
            <span className="accent-dot" aria-label={`${unreadCount} unread notifications`} />
          ) : null}
          <ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>
          <span className="block truncate text-sm text-foreground">{displayName}</span>
          <span className="block truncate text-xs text-muted">@{username}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/dashboard">
            <LayoutDashboard aria-hidden="true" /> Dashboard
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/dashboard/films">
            <Film aria-hidden="true" /> My projects
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/dashboard/watchlist">
            <Star aria-hidden="true" /> Watchlist
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/dashboard/notifications">
            <Bell aria-hidden="true" /> Notifications
            {unreadCount > 0 ? (
              <span className="ml-auto rounded-full bg-accent-strong px-1.5 text-[10px] font-semibold leading-4 text-accent-ink">
                {unreadCount}
              </span>
            ) : null}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/dashboard/settings">
            <Settings aria-hidden="true" /> Settings
          </Link>
        </DropdownMenuItem>
        {isStaff(role) ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/admin">
                <Shield aria-hidden="true" /> Moderation
              </Link>
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={`/members/${username}`}>View public profile</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/members/${username}/following`}>Following</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={pending}
          onSelect={(event) => {
            event.preventDefault();
            handleSignOut();
          }}
          className="text-secondary data-[highlighted]:text-foreground"
        >
          <LogOut aria-hidden="true" /> {pending ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Bookmark,
  Compass,
  Film,
  Home,
  HeartHandshake,
  LayoutDashboard,
  Shield,
  Tv,
  Upload,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { BrandMark } from "./wordmark";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { DiscordIcon } from "@/components/icons/discord-icon";
import { cn } from "@/lib/utils/cn";
import { isStaff, type Role } from "@/lib/permissions/roles";

interface RailUser {
  displayName: string;
  username: string;
  role: Role;
  avatarUrl: string | null;
}

interface RailLinkProps {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  badge?: number;
}

function RailLink({ href, label, icon: Icon, active, badge }: RailLinkProps) {
  return (
    <Link
      href={href}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex h-10 w-10 items-center justify-center rounded-md transition-colors duration-150 focus-visible:outline-offset-2",
        active
          ? "bg-elevated text-accent-hover"
          : "text-secondary hover:bg-elevated/70 hover:text-foreground",
      )}
    >
      {active ? (
        <span
          className="absolute -left-[13px] top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent"
          aria-hidden="true"
        />
      ) : null}
      <Icon className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />
      {badge && badge > 0 ? (
        <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
      ) : null}
      <span
        role="tooltip"
        className="pointer-events-none absolute left-full top-1/2 z-50 ml-2.5 hidden -translate-y-1/2 whitespace-nowrap rounded-sm border border-border bg-elevated px-2.5 py-1.5 text-xs font-medium text-foreground shadow-xl group-hover:block group-focus-visible:block"
      >
        {label}
      </span>
    </Link>
  );
}

/**
 * Compact fixed 64px navigation rail for desktop visitors. Navigation
 * semantics live in normal links so proxy, route protection and keyboard
 * behavior continue to work unchanged. Hidden below lg so mobile/tablet keep
 * the uncluttered top bar + drawer.
 */
export function SideRail({
  user,
  unreadCount = 0,
  discordUrl = null,
}: {
  user: RailUser | null;
  unreadCount?: number;
  discordUrl?: string | null;
}) {
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const sort = searchParams?.get("sort") ?? null;

  const onFilms = pathname === "/films" || pathname.startsWith("/films/");
  const filmsAZ = onFilms && sort === "title_asc";
  const discover = (onFilms && !filmsAZ) || pathname === "/browse";
  const onFilmmakers = pathname === "/filmmakers" || pathname.startsWith("/filmmakers/");
  const onWatchlist = pathname.startsWith("/dashboard/watchlist");
  const onSubmit = pathname === "/submit" || pathname.startsWith("/submit/");
  const onDashboard =
    Boolean(user) && pathname.startsWith("/dashboard") && !onWatchlist;
  const onAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const onAuth = !user && (pathname === "/login" || pathname === "/signup");
  const showStaffNav = Boolean(user && isStaff(user.role));

  return (
    <aside
      aria-label="Desktop navigation"
      className="fixed inset-y-0 left-0 z-50 hidden w-16 flex-col items-center border-r border-border-subtle bg-background/95 py-3 backdrop-blur-md lg:flex"
    >
      <Link
        href="/"
        aria-label="Indie Society home"
        title="Indie Society home"
        className="group relative flex h-10 w-10 items-center justify-center rounded-md text-foreground transition-colors hover:bg-elevated focus-visible:outline-offset-2"
      >
        <BrandMark className="h-7 w-7" />
        <span
          role="tooltip"
          className="pointer-events-none absolute left-full top-1/2 z-50 ml-2.5 hidden -translate-y-1/2 whitespace-nowrap rounded-sm border border-border bg-elevated px-2.5 py-1.5 font-display text-base text-foreground shadow-xl group-hover:block group-focus-visible:block"
        >
          Indie <span className="italic">Society</span>
        </span>
      </Link>

      <div className="my-3 h-px w-6 bg-border-subtle" aria-hidden="true" />

      <nav aria-label="Primary navigation" className="flex flex-col items-center gap-1">
        <RailLink href="/" label="Home" icon={Home} active={pathname === "/"} />
        <RailLink href="/films" label="Discover" icon={Compass} active={discover} />
        <RailLink
          href="/films?sort=title_asc"
          label="Films A to Z"
          icon={Film}
          active={filmsAZ}
        />
        <RailLink
          href="/series"
          label="Series"
          icon={Tv}
          active={pathname === "/series" || pathname.startsWith("/series/")}
        />
        <RailLink href="/filmmakers" label="Filmmakers" icon={Users} active={onFilmmakers} />
      </nav>

      <div className="my-3 h-px w-6 bg-border-subtle" aria-hidden="true" />

      <nav aria-label="Library navigation" className="flex flex-col items-center gap-1">
        <RailLink
          href="/dashboard/watchlist"
          label="Watchlist"
          icon={Bookmark}
          active={onWatchlist}
        />
        <RailLink href="/submit" label="Submit Project" icon={Upload} active={onSubmit} />
        {showStaffNav ? (
          <RailLink href="/admin" label="Moderation" icon={Shield} active={onAdmin} />
        ) : null}
      </nav>

      <div className="mt-auto flex flex-col items-center gap-1.5">
        <RailLink href="/support" label="Support Indie Society" icon={HeartHandshake} active={pathname === "/support"} />
        {discordUrl ? (
          <>
            <a
              href={discordUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Join Indie Society on Discord (opens in a new tab)"
              className="group relative flex h-10 w-10 items-center justify-center rounded-md text-secondary transition-colors duration-150 hover:bg-elevated/70 hover:text-accent-hover focus-visible:outline-offset-2"
            >
              <DiscordIcon className="h-[19px] w-[19px]" />
              <span
                role="tooltip"
                className="pointer-events-none absolute left-full top-1/2 z-50 ml-2.5 hidden -translate-y-1/2 whitespace-nowrap rounded-sm border border-border bg-elevated px-2.5 py-1.5 text-xs font-medium text-foreground shadow-xl group-hover:block group-focus-visible:block"
              >
                Join our Discord
              </span>
            </a>
            <div className="my-0.5 h-px w-6 bg-border-subtle" aria-hidden="true" />
          </>
        ) : null}

        {user?.avatarUrl ? (
          <Link
            href="/dashboard"
            aria-label={onDashboard ? "Dashboard (current page)" : "Dashboard"}
            aria-current={onDashboard ? "page" : undefined}
            className={cn(
              "group relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border transition-colors focus-visible:outline-offset-2",
              onDashboard ? "border-accent" : "border-border hover:border-accent/60",
            )}
          >
            <ResponsiveImage src={user.avatarUrl} alt="" width={36} height={36} sizes="36px" priority className="h-full w-full object-cover" />
            {unreadCount > 0 ? (
              <span className="absolute right-0 top-0 h-2 w-2 rounded-full border border-background bg-accent" aria-hidden="true" />
            ) : null}
            <span
              role="tooltip"
              className="pointer-events-none absolute left-full top-1/2 z-50 ml-2.5 hidden -translate-y-1/2 whitespace-nowrap rounded-sm border border-border bg-elevated px-2.5 py-1.5 text-xs font-medium text-foreground shadow-xl group-hover:block group-focus-visible:block"
            >
              Dashboard · {user.displayName}
            </span>
          </Link>
        ) : (
          <RailLink
            href={user ? "/dashboard" : "/login"}
            label={user ? "Dashboard" : "Log in"}
            icon={user ? LayoutDashboard : UserRound}
            active={user ? onDashboard : onAuth}
            badge={unreadCount}
          />
        )}
        {user && onDashboard ? (
          <span className="h-1 w-1 rounded-full bg-accent" aria-hidden="true" />
        ) : null}
      </div>
    </aside>
  );
}

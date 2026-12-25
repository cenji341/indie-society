"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils/cn";

const LINKS = [
  { href: "/films", label: "Discover" },
  { href: "/series", label: "Series" },
  { href: "/filmmakers", label: "Filmmakers" },
  { href: "/about", label: "About" },
  { href: "/support", label: "Support" },
];

export function DesktopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
      {LINKS.map((link) => {
        const active =
          link.href === "/films"
            ? pathname === "/films" || pathname.startsWith("/films/")
            : pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative rounded-sm px-3 py-2 text-sm transition-colors",
              active ? "text-foreground" : "text-secondary hover:text-foreground",
            )}
          >
            {link.label}
            {active ? (
              <span className="absolute inset-x-3 -bottom-[13px] h-px bg-accent" aria-hidden="true" />
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

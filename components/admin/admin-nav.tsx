"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils/cn";

export function AdminNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const items = [
    { href: "/admin", label: "Overview", exact: true },
    { href: "/admin/submissions", label: "Submissions" },
    { href: "/admin/series", label: "Series & episodes" },
    { href: "/admin/films", label: "Films & featured" },
    { href: "/admin/authorizations", label: "Authorizations" },
    { href: "/admin/youtube", label: "YouTube" },
    { href: "/admin/reports", label: "Reports" },
    { href: "/admin/feedback", label: "Feedback" },
    ...(isAdmin
      ? [
          { href: "/admin/users", label: "Users & roles" },
          { href: "/admin/viewers", label: "Viewers" },
          { href: "/admin/curated", label: "Curated open films" },
          { href: "/admin/emails", label: "Emails" },
          { href: "/admin/analytics", label: "Analytics" },
        ]
      : []),
    { href: "/admin/audit", label: "Audit log" },
  ];

  return (
    <nav aria-label="Moderation" className="no-scrollbar -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 sm:mx-0 sm:w-auto sm:px-0">
      {items.map((item) => {
        const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-sm px-3 py-2 text-sm transition-colors",
              active ? "bg-elevated text-foreground" : "text-secondary hover:bg-elevated/60 hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

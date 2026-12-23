"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { trackClientEvent, type ClientAnalyticsEvent } from "@/lib/analytics/client";

const PRIVATE_PREFIXES = ["/admin", "/dashboard", "/submit", "/auth", "/login", "/signup", "/forgot-password", "/reset-password", "/verify-email"];

/**
 * Cookieless page-view counter mounted once in the root layout. Private areas
 * (staff, dashboard, auth, submission wizard) are never tracked.
 */
export function SiteAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    if (PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return;
    trackClientEvent({ type: "page_view", path: pathname });
  }, [pathname]);

  return null;
}

/**
 * Tracks a single event on mount (optionally keyed so client navigations do
 * not double count the same entity within one page view).
 */
export function AnalyticsEvent({ event, onceKey }: { event: ClientAnalyticsEvent; onceKey?: string }) {
  const firedRef = useRef<string | null>(null);

  useEffect(() => {
    const key = onceKey ?? `${event.type}:${event.filmId ?? ""}:${event.path ?? ""}`;
    if (firedRef.current === key) return;
    firedRef.current = key;
    trackClientEvent(event);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onceKey]);

  return null;
}

import type { AnalyticsEventType } from "@/lib/validation/engagement";

export interface ClientAnalyticsEvent {
  type: AnalyticsEventType;
  filmId?: string | null;
  path?: string;
  metadata?: {
    query_length?: number;
    result_count?: number;
    seconds?: number;
    provider?: string;
    reason?: string;
  };
}

/**
 * Sends a single privacy-conscious, first-party analytics event. No cookies,
 * no user identifiers and no raw search text are sent; failures are ignored.
 */
export function trackClientEvent(event: ClientAnalyticsEvent): void {
  if (typeof window === "undefined") return;
  // Never pollute production analytics from local development/test runs.
  if (["localhost", "127.0.0.1", "::1"].includes(window.location.hostname)) return;
  try {
    void fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ events: [event] }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Best-effort only.
  }
}

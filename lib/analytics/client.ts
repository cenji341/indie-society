import { safeAnalyticsMetadata, safeAnalyticsPath } from "@/lib/analytics/traffic";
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

const MAX_BATCH_SIZE = 12;
const FLUSH_DELAY_MS = 350;

let queue: ClientAnalyticsEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let listenersInstalled = false;

function isTrackableHost(): boolean {
  if (process.env.NEXT_PUBLIC_ANALYTICS_DISABLED === "true") return false;
  if (typeof window === "undefined") return false;
  return !["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
}

function installFlushListeners(): void {
  if (listenersInstalled || typeof window === "undefined") return;
  listenersInstalled = true;
  // Flush promptly when the page is hidden/closed so navigation events are
  // retained without sending one HTTP request per event.
  window.addEventListener("pagehide", () => flushAnalyticsQueue());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAnalyticsQueue();
  });
}

function flushAnalyticsQueue(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  if (!isTrackableHost() || queue.length === 0) {
    if (!isTrackableHost()) queue = [];
    return;
  }
  const batch = queue.splice(0, MAX_BATCH_SIZE);
  try {
    void fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ events: batch }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Best-effort only.
  }
  if (queue.length > 0) scheduleFlush();
}

function scheduleFlush(): void {
  if (timer !== null) return;
  timer = setTimeout(() => {
    timer = null;
    flushAnalyticsQueue();
  }, FLUSH_DELAY_MS);
}

/**
 * Queues a single privacy-conscious, first-party analytics event. Multiple
 * events mounted in the same navigation (page_view + film_view, for example)
 * are batched into one request to reduce function invocations and database
 * round-trips. No cookies, user identifiers or raw search text are sent;
 * failures are ignored. Local development never sends analytics.
 */
export function trackClientEvent(event: ClientAnalyticsEvent): void {
  if (!isTrackableHost()) return;
  installFlushListeners();
  queue.push({ ...event, path: safeAnalyticsPath(event.path) ?? undefined, metadata: safeAnalyticsMetadata(event.metadata) });
  if (queue.length >= MAX_BATCH_SIZE) flushAnalyticsQueue();
  else scheduleFlush();
}

export const TRAFFIC_RANGES = { "24h": 24, "7d": 168, "30d": 720 } as const;
export type TrafficRange = keyof typeof TRAFFIC_RANGES;
export const REPORT_LIMIT = 5000;
const HOUR = 60 * 60 * 1000;

export function parseTrafficRange(value: unknown): TrafficRange {
  return value === "24h" || value === "30d" ? value : "7d";
}

// Only fixed public route groups leave the analytics boundary. Never echo a
// supplied path, slug, member name, query string, fragment or private route.
const publicPages: Record<string, string> = {
  "/": "Home", "/films": "Film catalogue", "/series": "Series catalogue",
  "/browse": "Browse", "/filmmakers": "Filmmakers", "/about": "About",
  "/contact": "Contact", "/feedback": "Feedback", "/support": "Support",
  "/privacy": "Privacy", "/terms": "Terms", "/guidelines": "Guidelines",
  "/submission-guidelines": "Submission guidelines",
  "/youtube-distribution-agreement": "Distribution agreement",
  "/films/detail": "Film details", "/series/detail": "Series details",
  "/series/episode": "Episodes", "/filmmakers/detail": "Filmmaker profiles",
  "/members/detail": "Member profiles",
};

export function safeAnalyticsPath(path: string | null | undefined): string | null {
  if (!path || !path.startsWith("/") || path.startsWith("//")) return null;
  const clean = path.split(/[?#]/, 1)[0].replace(/\/$/, "") || "/";
  if (Object.hasOwn(publicPages, clean)) return clean;
  if (/^\/films\/[^/]+$/.test(clean)) return "/films/detail";
  if (/^\/series\/[^/]+\/season\/\d+\/episode\/\d+$/.test(clean)) return "/series/episode";
  if (/^\/series\/[^/]+$/.test(clean)) return "/series/detail";
  if (/^\/filmmakers\/[^/]+$/.test(clean)) return "/filmmakers/detail";
  if (/^\/members\/[^/]+$/.test(clean)) return "/members/detail";
  return null;
}

export interface TrafficEvent { event_type: string; film_id: string | null; path: string | null; created_at: string }
export interface TrafficBucket { start: number; end: number; count: number }
export interface TrafficItem { label: string; count: number }

export function summarizeTraffic(rows: TrafficEvent[], range: TrafficRange, now: number) {
  const start = now - TRAFFIC_RANGES[range] * HOUR;
  const step = range === "24h" ? HOUR : 24 * HOUR;
  const buckets: TrafficBucket[] = Array.from({ length: (now - start) / step }, (_, i) => ({
    start: start + i * step, end: start + (i + 1) * step, count: 0,
  }));
  const pages = new Map<string, number>();
  const types = new Map<string, number>();
  const films = new Map<string, { filmId: string; views: number; plays: number; completions: number }>();
  let pageViews = 0;
  let events = 0;
  for (const row of rows) {
    const time = Date.parse(row.created_at);
    if (!Number.isFinite(time) || time < start || time >= now) continue;
    events++;
    types.set(row.event_type, (types.get(row.event_type) ?? 0) + 1);
    if (row.event_type === "page_view") {
      pageViews++;
      buckets[Math.floor((time - start) / step)].count++;
      const path = safeAnalyticsPath(row.path);
      const label = path ? publicPages[path] : "Unclassified";
      pages.set(label, (pages.get(label) ?? 0) + 1);
    }
    if (row.film_id) {
      const film = films.get(row.film_id) ?? { filmId: row.film_id, views: 0, plays: 0, completions: 0 };
      if (row.event_type === "film_view") film.views++;
      if (row.event_type === "playback_start") film.plays++;
      if (row.event_type === "playback_complete") film.completions++;
      if (film.views + film.plays + film.completions > 0) films.set(row.film_id, film);
    }
  }
  const ranked = (map: Map<string, number>): TrafficItem[] => [...map].map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return { start, now, pageViews, events, buckets, pages: ranked(pages), types: ranked(types),
    films: [...films.values()].sort((a, b) => b.views + b.plays - a.views - a.plays).slice(0, 12) };
}

export function safeAnalyticsMetadata(metadata: { query_length?: number; result_count?: number; seconds?: number; provider?: string; reason?: string } | undefined) {
  if (!metadata) return {};
  const { query_length, result_count, seconds, provider, reason } = metadata;
  return {
    query_length, result_count, seconds,
    provider: provider === "YouTube" || provider === "Vimeo" ? provider : provider ? "Direct file" : undefined,
    reason: reason && (/^media_error_(?:[1-4]|unknown)$/.test(reason) || reason === "embed_load_error") ? reason : undefined,
  };
}

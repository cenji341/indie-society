import "server-only";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { REPORT_LIMIT, TRAFFIC_RANGES, summarizeTraffic, type TrafficEvent, type TrafficRange } from "@/lib/analytics/traffic";

/** Overview needs only exact page-view counts, not the full event report. */
export async function getTrafficOverview(): Promise<{ weekPageViews: number | null; recentPageViews: number | null }> {
  await requireStaff();
  try {
    const db = await createClient();
    const now = Date.now();
    const end = new Date(now).toISOString();
    const countSince = (milliseconds: number) => db.from("platform_events")
      .select("id", { count: "exact", head: true }).eq("event_type", "page_view")
      .gte("created_at", new Date(now - milliseconds).toISOString()).lt("created_at", end);
    const [week, recent] = await Promise.all([countSince(7 * 86400000), countSince(300000)]);
    return { weekPageViews: week.error ? null : week.count, recentPageViews: recent.error ? null : recent.count };
  } catch {
    return { weekPageViews: null, recentPageViews: null };
  }
}

export async function getTrafficReport(range: TrafficRange) {
  // A signed-in staff client, not a service-role client; platform_events RLS
  // independently checks moderator/admin membership.
  await requireStaff();
  try {
    const db = await createClient();
    const now = Date.now();
    const end = new Date(now).toISOString();
    const start = new Date(now - TRAFFIC_RANGES[range] * 3600000).toISOString();
    const recent = await db.from("platform_events").select("id", { count: "exact", head: true })
      .eq("event_type", "page_view").gte("created_at", new Date(now - 300000).toISOString()).lt("created_at", end);
    const rows: TrafficEvent[] = [];
    // Supabase defaults to at most 1,000 rows per request. Page explicitly,
    // deterministically, and fetch one extra row to distinguish a capped report.
    for (let offset = 0; offset <= REPORT_LIMIT; offset += 1000) {
      const size = Math.min(1000, REPORT_LIMIT + 1 - offset);
      const result = await db.from("platform_events").select("event_type,film_id,path,created_at")
        .gte("created_at", start).lt("created_at", end).order("created_at", { ascending: false })
        .order("id", { ascending: false }).range(offset, offset + size - 1);
      if (result.error || !result.data) return null;
      rows.push(...result.data as TrafficEvent[]);
      if (result.data.length < size) break;
    }
    const truncated = rows.length > REPORT_LIMIT;
    const report = summarizeTraffic(rows.slice(0, REPORT_LIMIT), range, now);
    const ids = report.films.map((film) => film.filmId);
    const lookup = ids.length ? await db.from("published_films").select("id,title,slug").in("id", ids) : null;
    const published = new Map((lookup?.data ?? []).map((film) => [String(film.id), { title: String(film.title), slug: String(film.slug ?? "") }]));
    return { ...report, truncated, recentPageViews: recent.error ? null : recent.count,
      films: report.films.flatMap((film) => { const info = published.get(film.filmId); return info ? [{ ...film, ...info }] : []; }),
      filmLookupFailed: Boolean(lookup?.error) };
  } catch {
    return null;
  }
}

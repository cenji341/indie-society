import { describe, expect, it } from "vitest";
import { parseTrafficRange, safeAnalyticsMetadata, safeAnalyticsPath, summarizeTraffic, type TrafficEvent } from "@/lib/analytics/traffic";

const now = Date.parse("2026-12-26T18:00:00Z");
const hour = 3600000;
function event(hoursAgo: number, path: string, type = "page_view"): TrafficEvent {
  return { created_at: new Date(now - hoursAgo * hour).toISOString(), path, event_type: type, film_id: null };
}

describe("staff traffic analytics", () => {
  it("accepts only supported rolling periods", () => {
    expect(parseTrafficRange("24h")).toBe("24h");
    expect(parseTrafficRange("30d")).toBe("30d");
    expect(parseTrafficRange(["24h"])).toBe("7d");
    expect(parseTrafficRange("bad")).toBe("7d");
  });
  it("normalizes public routes without echoing sensitive content", () => {
    expect(safeAnalyticsPath("/films/private-email@example.com?token=secret#id")).toBe("/films/detail");
    expect(safeAnalyticsPath("/series/a/season/2/episode/3")).toBe("/series/episode");
    expect(safeAnalyticsPath("/members/private-name")).toBe("/members/detail");
    for (const path of ["/admin/users", "/dashboard/films/secret", "/submit/secret", "/auth/callback", "//evil.example", "/unknown/secret"]) expect(safeAnalyticsPath(path)).toBeNull();
  });
  it("removes arbitrary provider and error strings", () => {
    expect(safeAnalyticsMetadata({ provider: "MP4 file on private.example", reason: "token=secret", seconds: 2 })).toEqual({ provider: "Direct file", reason: undefined, seconds: 2, query_length: undefined, result_count: undefined });
  });
  it("counts page views separately from product events and handles time boundaries", () => {
    const report = summarizeTraffic([event(1, "/"), event(1, "/films/title"), event(2, "/films/title", "film_view"), event(24, "/browse"), event(25, "/"), event(0, "/"), event(3, "/private/secret")], "24h", now);
    expect(report.pageViews).toBe(4);
    expect(report.events).toBe(5);
    expect(report.buckets).toHaveLength(24);
    expect(report.buckets[0].count).toBe(1);
    expect(report.buckets[23].count).toBe(2);
    expect(report.pages).toContainEqual({ label: "Unclassified", count: 1 });
    expect(JSON.stringify(report)).not.toContain("secret");
    expect(report.buckets.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(report.pageViews);
  });
  it("zero-fills 7 and 30 day periods", () => {
    for (const range of ["7d", "30d"] as const) {
      const report = summarizeTraffic([], range, now);
      expect(report.buckets).toHaveLength(range === "7d" ? 7 : 30);
      expect(report.buckets.every((bucket) => bucket.count === 0)).toBe(true);
    }
  });
});

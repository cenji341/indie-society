import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("client analytics batching", () => {
  it("batches events from one navigation into a single request", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", {
      location: { hostname: "indiesociety.online" },
      addEventListener: vi.fn(),
    });
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: vi.fn(),
    });
    vi.resetModules();
    const { trackClientEvent } = await import("@/lib/analytics/client");

    trackClientEvent({ type: "page_view", path: "/films/sintel" });
    trackClientEvent({ type: "film_view", filmId: "11111111-1111-4111-8111-111111111111", path: "/films/sintel" });
    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(349);
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/events");
    const body = JSON.parse(String(init.body));
    expect(body.events).toHaveLength(2);
    expect(body.events.map((event: { type: string }) => event.type)).toEqual(["page_view", "film_view"]);
    expect(init.keepalive).toBe(true);
  });

  it("never sends analytics from localhost", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", {
      location: { hostname: "localhost" },
      addEventListener: vi.fn(),
    });
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: vi.fn(),
    });
    vi.resetModules();
    const { trackClientEvent } = await import("@/lib/analytics/client");
    trackClientEvent({ type: "page_view", path: "/" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

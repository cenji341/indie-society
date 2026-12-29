import { describe, expect, it, vi } from "vitest";
import { createManagementQuery } from "../../scripts/lib/management-query.mjs";

describe("backup management queries", () => {
  it("backs off after a rate limit and retries the same query", async () => {
    let time = 100000;
    const sleep = vi.fn(async (ms: number) => { time += ms; });
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429, headers: { "retry-after": "65" } }))
      .mockResolvedValueOnce(new Response('[{"count":1}]', { status: 200 }));
    const query = createManagementQuery({ url: "http://localhost", token: "test", fetchImpl, sleep, now: () => time });
    await expect(query("select 1")).resolves.toEqual([{ count: 1 }]);
    expect(sleep).toHaveBeenCalledWith(65000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][1].body).toBe(fetchImpl.mock.calls[1][1].body);
  });

  it("uses bounded exponential backoff with jitter when no Retry-After is given", async () => {
    let time = 100000;
    const sleep = vi.fn(async (ms: number) => { time += ms; });
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(new Response('[{"count":1}]', { status: 200 }));
    const query = createManagementQuery({
      url: "http://localhost",
      token: "test",
      fetchImpl,
      sleep,
      now: () => time,
      random: () => 0.5,
    });
    await expect(query("select 1")).resolves.toEqual([{ count: 1 }]);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([35000, 65000, 125000]);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("does not retry other failures", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("invalid", { status: 400 }));
    const query = createManagementQuery({ url: "http://localhost", token: "test", fetchImpl });
    await expect(query("bad sql")).rejects.toThrow("SQL failed (400)");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

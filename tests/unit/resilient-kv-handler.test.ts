import { describe, expect, it, vi } from "vitest";
import { createResilientKvHandler, type KvDataCacheHandlerLike } from "@/lib/cache/resilient-kv-handler";
import createResilientKvDataCacheAdapter from "@/lib/cache/resilient-kv-data-adapter";

function baseHandler(overrides: Partial<KvDataCacheHandlerLike> = {}): KvDataCacheHandlerLike {
  return {
    get: vi.fn(async () => null),
    set: vi.fn(async () => {}),
    revalidateTag: vi.fn(async () => {}),
    revalidateByPathPrefix: vi.fn(async () => {}),
    resetRequestCache: vi.fn(),
    ...overrides,
  };
}

describe("resilient Cloudflare KV cache handler", () => {
  it("passes reads through unchanged", async () => {
    const base = baseHandler({ get: vi.fn(async () => ({ value: "cached" })) });
    const resilient = createResilientKvHandler(base, { retryDelayMs: 0 });
    await expect(resilient.get("key", {})).resolves.toEqual({ value: "cached" });
  });

  it("falls back to a cache miss when a KV read fails", async () => {
    const log = vi.fn();
    const base = baseHandler({
      get: vi.fn(async () => {
        throw new Error("KV get() limit exceeded for the day.");
      }),
    });
    const resilient = createResilientKvHandler(base, { retryDelayMs: 0, log });
    await expect(resilient.get("key", {})).resolves.toBeNull();
    expect(log).toHaveBeenCalledWith("kv_cache_get_failed", expect.any(Error));
  });

  it("retries a rate-limited invalidation once and resolves", async () => {
    const revalidateTag = vi
      .fn()
      .mockRejectedValueOnce(new Error("KV PUT failed: 429 Too Many Requests"))
      .mockResolvedValueOnce(undefined);
    const base = baseHandler({ revalidateTag });
    const resilient = createResilientKvHandler(base, { retryDelayMs: 0 });
    await expect(resilient.revalidateTag("public-series", { expire: 0 })).resolves.toBeUndefined();
    expect(revalidateTag).toHaveBeenCalledTimes(2);
  });

  it("never rejects a request when KV is rate-limited twice or daily-limited", async () => {
    const log = vi.fn();
    const rateLimited = baseHandler({
      revalidateTag: vi.fn(async () => {
        throw new Error("KV PUT failed: 429 Too Many Requests");
      }),
    });
    const dailyLimited = baseHandler({
      revalidateTag: vi.fn(async () => {
        throw new Error("KV put() limit exceeded for the day.");
      }),
    });

    await expect(
      createResilientKvHandler(rateLimited, { retryDelayMs: 0, log }).revalidateTag("public-home", { expire: 0 }),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith(
      "kv_cache_revalidate_failed_after_retry",
      expect.any(Error),
      { tags: "public-home" },
    );

    await expect(
      createResilientKvHandler(dailyLimited, { retryDelayMs: 0, log }).revalidateTag("public-home", { expire: 0 }),
    ).resolves.toBeUndefined();
    // Daily allowance is not retried.
    expect(dailyLimited.revalidateTag).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("kv_cache_revalidate_failed", expect.any(Error), { tags: "public-home" });
  });

  it("swallows cache-write failures but still delegates successful writes", async () => {
    const log = vi.fn();
    const set = vi.fn().mockRejectedValueOnce(new Error("KV put() limit exceeded for the day.")).mockResolvedValueOnce(undefined);
    const base = baseHandler({ set });
    const resilient = createResilientKvHandler(base, { retryDelayMs: 0, log });
    await expect(resilient.set("entry", { value: 1 })).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith("kv_cache_set_failed", expect.any(Error));
    await expect(resilient.set("entry", { value: 2 })).resolves.toBeUndefined();
    expect(set).toHaveBeenCalledTimes(2);
  });

  it("handles path-prefix invalidation failures without rejecting", async () => {
    const log = vi.fn();
    const base = baseHandler({
      revalidateByPathPrefix: vi.fn(async () => {
        throw new Error("unexpected cache failure");
      }),
    });
    const resilient = createResilientKvHandler(base, { retryDelayMs: 0, log });
    expect(resilient.revalidateByPathPrefix).toBeTypeOf("function");
    await expect(resilient.revalidateByPathPrefix?.("/films")).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith("kv_cache_revalidate_prefix_failed", expect.any(Error), { pathPrefix: "/films" });
  });
});


describe("resilient KV adapter runtime factory", () => {
  it("constructs a working handler from the configured KV namespace", async () => {
    const put = vi.fn(async () => {});
    const kv = {
      get: vi.fn(async () => null),
      put,
      delete: vi.fn(async () => {}),
      list: vi.fn(async () => ({ keys: [], list_complete: true })),
    };
    const handler = createResilientKvDataCacheAdapter({ env: { VINEXT_KV_CACHE: kv }, options: {} });
    await expect(handler.get("missing-key", { softTags: [] })).resolves.toBeNull();
    await expect(handler.revalidateTag("public-series", { expire: 0 })).resolves.toBeUndefined();
    expect(put).toHaveBeenCalledTimes(1);
  });
});

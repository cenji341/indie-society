/**
 * Resilience wrapper for the Cloudflare KV data cache handler.
 *
 * Workers KV enforces a hard limit of one write per second per key and a
 * free-tier daily write allowance. A cache tag invalidation is an optimization:
 * it must never turn an already-committed user write (saving a draft, accepting
 * an authorization, submitting for review, moderating) into an HTTP 500.
 *
 * This wrapper retries rate-limited invalidations once after the KV window
 * resets and otherwise logs and swallows cache-invalidation/cache-write
 * failures so requests succeed with a possibly stale cache entry instead of a
 * false failure. Reads are passed through unchanged.
 */

export interface KvDataCacheHandlerLike {
  get(key: string, ctx?: Record<string, unknown>): Promise<unknown>;
  set(key: string, data: unknown, ctx?: Record<string, unknown>): Promise<void>;
  revalidateTag(tags: string | string[], durations?: { expire?: number }): Promise<void>;
  revalidateByPathPrefix?(pathPrefix: string): Promise<void>;
  resetRequestCache?(): void;
}

export interface ResilientKvHandlerOptions {
  /** Delay before retrying a rate-limited invalidation (default 1100 ms). */
  retryDelayMs?: number;
  /** Structured logger hook used by tests; defaults to console.error JSON. */
  log?: (event: string, error: unknown, fields?: Record<string, unknown>) => void;
}

const MAX_LOG_MESSAGE_LENGTH = 300;

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  try {
    return typeof error === "string" ? error : JSON.stringify(error);
  } catch {
    return "unknown error";
  }
}

function isRateLimitError(error: unknown): boolean {
  return /(?:\b429\b|too many requests|rate.?limit)/i.test(errorMessage(error));
}

function isDailyLimitError(error: unknown): boolean {
  return /(limit exceeded for the day|free usage limit|code[:\s]+10048)/i.test(errorMessage(error));
}

function defaultLog(event: string, error: unknown, fields: Record<string, unknown> = {}): void {
  console.error(
    JSON.stringify({
      level: "error",
      event,
      message: errorMessage(error).slice(0, MAX_LOG_MESSAGE_LENGTH),
      ...fields,
    }),
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createResilientKvHandler(
  base: KvDataCacheHandlerLike,
  options: ResilientKvHandlerOptions = {},
): KvDataCacheHandlerLike {
  const retryDelayMs = options.retryDelayMs ?? 1100;
  const log = options.log ?? defaultLog;

  async function runInvalidation(
    event: string,
    meta: Record<string, unknown>,
    operation: () => Promise<void>,
  ): Promise<void> {
    try {
      await operation();
      return;
    } catch (error) {
      if (isRateLimitError(error) && !isDailyLimitError(error)) {
        await sleep(retryDelayMs);
        try {
          await operation();
          return;
        } catch (retryError) {
          log(`${event}_failed_after_retry`, retryError, meta);
          return;
        }
      }
      log(`${event}_failed`, error, meta);
    }
  }

  return {
    async get(key, ctx) {
      try {
        return await base.get(key, ctx);
      } catch (error) {
        // A cache read failure should fall back to the uncached data source,
        // never fail the page/request.
        log("kv_cache_get_failed", error);
        return null;
      }
    },
    async set(key, data, ctx) {
      try {
        await base.set(key, data, ctx);
      } catch (error) {
        // Cache population is best-effort too; a failed KV write must not fail
        // an otherwise successful page render or route response.
        log("kv_cache_set_failed", error);
      }
    },
    async revalidateTag(tags, durations) {
      const label = Array.isArray(tags) ? tags.join(",") : tags;
      await runInvalidation("kv_cache_revalidate", { tags: label.slice(0, 200) }, () =>
        base.revalidateTag(tags, durations),
      );
    },
    async revalidateByPathPrefix(pathPrefix) {
      if (!base.revalidateByPathPrefix) return;
      await runInvalidation("kv_cache_revalidate_prefix", { pathPrefix: pathPrefix.slice(0, 120) }, () =>
        base.revalidateByPathPrefix!(pathPrefix),
      );
    },
    resetRequestCache() {
      base.resetRequestCache?.();
    },
  };
}

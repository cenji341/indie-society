import "server-only";
import { headers } from "next/headers";
import { extractClientIp, hashRateLimitKey } from "./rate-limit-keys";

export { extractClientIp, hashRateLimitKey };

export type RateLimitBucket = "events" | "client_errors" | "progress";

function rateLimitSalt(): string {
  return process.env.FEEDBACK_RATE_LIMIT_SALT || process.env.CRON_SECRET || "indie-society-rate-limit";
}

/**
 * Checks and increments a fixed-window limit via the database RPC.
 * Returns true when allowed. Fails open on infrastructure errors so analytics
 * or error reporting never break browsing or watching.
 */
export async function checkRateLimit(
  supabase: {
    rpc: (
      fn: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: unknown }>;
  },
  bucket: RateLimitBucket,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("check_rate_limit", {
      p_bucket: bucket,
      p_key_hash: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) return true;
    return data === true;
  } catch {
    return true;
  }
}

/** Hashed client IP key for route handlers (no raw IP stored). */
export function rateLimitKeyForRequest(headerList: Headers): string {
  return hashRateLimitKey(extractClientIp(headerList), rateLimitSalt());
}

/** Convenience helper for route handlers with a Request object. */
export async function rateLimitRequest(
  supabase: Parameters<typeof checkRateLimit>[0],
  headerList: Headers,
  bucket: RateLimitBucket,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const key = rateLimitKeyForRequest(headerList);
  return checkRateLimit(supabase, bucket, key, limit, windowSeconds);
}

/** Convenience helper for server actions (reads next/headers). */
export async function rateLimitServerAction(
  supabase: Parameters<typeof checkRateLimit>[0],
  bucket: RateLimitBucket,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const headerList = await headers();
  return rateLimitRequest(supabase, headerList, bucket, limit, windowSeconds);
}

/** Rate limit by a server-trusted identifier such as a user id (hashed). */
export async function rateLimitIdentifier(
  supabase: Parameters<typeof checkRateLimit>[0],
  bucket: RateLimitBucket,
  identifier: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  return checkRateLimit(supabase, bucket, hashRateLimitKey(identifier, rateLimitSalt()), limit, windowSeconds);
}

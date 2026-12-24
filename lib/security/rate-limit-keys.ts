import { createHash } from "node:crypto";

/** Hashes a rate-limit key (IP/user id) with the server-only salt; never stores raw values. */
export function hashRateLimitKey(value: string, salt: string): string {
  return createHash("sha256").update(`${value.trim().toLowerCase()}|${salt}`).digest("hex");
}

function firstHeaderValue(headerList: Pick<Headers, "get">, name: string): string {
  const raw = headerList.get(name) ?? "";
  return raw.split(",")[0]?.trim() ?? "";
}

/** Extracts the best available client IP from proxy headers (never logged or stored raw). */
export function extractClientIp(headerList: Pick<Headers, "get">): string {
  const candidates = ["x-nf-client-connection-ip", "cf-connecting-ip", "x-real-ip", "x-forwarded-for"];
  for (const name of candidates) {
    const candidate = firstHeaderValue(headerList, name);
    if (candidate && candidate.length <= 64) return candidate;
  }
  return "unknown";
}

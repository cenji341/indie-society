import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "indie_youtube_oauth_state";

export function youtubeOAuthCookieName(): string {
  return COOKIE_NAME;
}

function stateSecret(): string {
  const secret = (process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY ?? "").trim();
  if (!secret) throw new Error("YOUTUBE_TOKEN_ENCRYPTION_KEY is required");
  return secret;
}

/** Creates a signed, short-lived OAuth state value bound to the staff user id. */
export function createOAuthState(userId: string): string {
  const nonce = randomBytes(16).toString("hex");
  const timestamp = Date.now().toString();
  const payload = `${nonce}.${timestamp}.${userId}`;
  const signature = createHmac("sha256", stateSecret()).update(payload).digest("hex");
  return `${payload}.${signature}`;
}

export function verifyOAuthState(state: string, expectedUserId: string): boolean {
  const parts = state.split(".");
  if (parts.length !== 4) return false;
  const [nonce, timestamp, userId, signature] = parts;
  if (userId !== expectedUserId) return false;
  const created = Number(timestamp);
  if (!Number.isFinite(created) || Date.now() - created > 10 * 60 * 1000) return false;
  if (!/^[0-9a-f]{64}$/.test(signature)) return false;
  const expected = createHmac("sha256", stateSecret()).update(`${nonce}.${timestamp}.${userId}`).digest("hex");
  const a = Buffer.from(signature, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

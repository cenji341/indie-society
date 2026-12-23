import "server-only";

type LogLevel = "info" | "warn" | "error";
type LogFields = Record<string, unknown>;

const SENSITIVE_KEY =
  /(authorization|cookie|password|secret|token|api[_-]?key|service[_-]?role|private[_-]?notes?|notes|body|email|recipient|sql|stack|env)/i;

const MAX_STRING = 300;

export function sanitizeLogString(value: string, maxLength = MAX_STRING): string {
  return value
    .replace(/sb_secret_[A-Za-z0-9_-]+/g, "[redacted-key]")
    .replace(/sb_publishable_[A-Za-z0-9_-]+/g, "[redacted-key]")
    .replace(/sbp_[A-Za-z0-9_-]+/g, "[redacted-token]")
    .replace(/eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted-jwt]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[redacted-email]")
    .slice(0, maxLength);
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return sanitizeLogString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeLogString(value.message),
      ...(value.name === "Error" ? {} : {}),
    };
  }
  if (depth >= 3) return "[truncated]";
  if (Array.isArray(value)) return value.slice(0, 20).map((entry) => sanitizeValue(entry, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>).slice(0, 30)) {
      out[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : sanitizeValue(entry, depth + 1);
    }
    return out;
  }
  return "[unserializable]";
}

/**
 * Minimal privacy-conscious structured server log. Never log credentials,
 * recipient emails, notification bodies, private moderation notes or tokens —
 * sensitive keys are replaced and free-form strings are scrubbed.
 */
export function logServerEvent(level: LogLevel, event: string, fields: LogFields = {}): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event: event.slice(0, 100),
    ...(sanitizeValue(fields) as Record<string, unknown>),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const PREFIX = "v1";

/**
 * AES-256-GCM encryption for server-only YouTube OAuth tokens. The key is a
 * 64-hex-character value stored only in server environment configuration.
 * Format: v1.<iv-b64url>.<tag-b64url>.<ciphertext-b64url>
 */
export function encryptToken(plaintext: string, keyHex: string): string {
  const key = parseKey(keyHex);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptToken(encoded: string, keyHex: string): string {
  const key = parseKey(keyHex);
  const parts = encoded.split(".");
  if (parts.length !== 4 || parts[0] !== PREFIX) throw new Error("Invalid encrypted token format");
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const ciphertext = Buffer.from(parts[3], "base64url");
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Invalid encrypted token parameters");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

function parseKey(keyHex: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(keyHex)) throw new Error("Token encryption key must be 64 hex characters");
  return Buffer.from(keyHex, "hex");
}

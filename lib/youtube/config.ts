import "server-only";
import { getSiteUrl } from "@/lib/supabase/env";

export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube",
  "https://www.googleapis.com/auth/youtube.upload",
] as const;

export interface YoutubeConfig {
  clientId: string;
  clientSecret: string;
  encryptionKeyHex: string;
  redirectUri: string;
}

export function getYoutubeRedirectUri(): string {
  return `${getSiteUrl().replace(/\/$/, "")}/admin/youtube/oauth/callback`;
}

/** Returns config only when all required OAuth/encryption values are present. */
export function getYoutubeConfig(): YoutubeConfig | null {
  const clientId = (process.env.YOUTUBE_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.YOUTUBE_CLIENT_SECRET ?? "").trim();
  const encryptionKeyHex = (process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY ?? "").trim();
  if (!clientId || !clientSecret || !/^[0-9a-fA-F]{64}$/.test(encryptionKeyHex)) return null;
  return { clientId, clientSecret, encryptionKeyHex, redirectUri: getYoutubeRedirectUri() };
}

export function youtubeConfigMissing(): string[] {
  const missing: string[] = [];
  if (!(process.env.YOUTUBE_CLIENT_ID ?? "").trim()) missing.push("YOUTUBE_CLIENT_ID");
  if (!(process.env.YOUTUBE_CLIENT_SECRET ?? "").trim()) missing.push("YOUTUBE_CLIENT_SECRET");
  if (!/^[0-9a-fA-F]{64}$/.test((process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY ?? "").trim())) {
    missing.push("YOUTUBE_TOKEN_ENCRYPTION_KEY");
  }
  return missing;
}

/**
 * Server-side feature flag for automated YouTube uploads. Manual uploads via
 * YouTube Studio are the production launch default. Automatic uploads remain
 * fully implemented but disabled unless this flag is explicitly "true".
 */
export function automaticYoutubeUploadsEnabled(): boolean {
  const raw = (process.env.YOUTUBE_AUTOMATIC_UPLOADS_ENABLED ?? "").trim().toLowerCase();
  return raw === "true" || raw === "1";
}

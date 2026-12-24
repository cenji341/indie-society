export interface ConfiguredYoutubeChannel {
  channelId: string;
  channelTitle: string | null;
  channelHandle: string | null;
  channelUrl: string;
  status: string | null;
  connectedAt: string | null;
}

const YOUTUBE_CHANNEL_ID = /^UC[A-Za-z0-9_-]{10,}$/;
const YOUTUBE_HANDLE = /^@[A-Za-z0-9._-]{2,100}$/;

export function normalizeYoutubeHandle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  const withAt = raw.startsWith("@") ? raw : `@${raw}`;
  return YOUTUBE_HANDLE.test(withAt) ? withAt : null;
}

export function youtubeHandleUrl(handle: string): string {
  return `https://www.youtube.com/${handle}`;
}

function normalizeYoutubeChannelUrl(value: unknown, channelId: string, handle: string | null): string {
  if (typeof value === "string" && value.trim()) {
    try {
      const url = new URL(value.trim());
      if (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        ["www.youtube.com", "youtube.com", "m.youtube.com"].includes(url.hostname.toLowerCase()) &&
        /^\/(?:@[A-Za-z0-9._-]{2,100}|channel\/UC[A-Za-z0-9_-]{10,})\/?$/.test(url.pathname)
      ) {
        return `${url.origin}${url.pathname.replace(/\/$/, "")}`;
      }
    } catch {
      // Fall back to handle/channel-id URL below.
    }
  }
  if (handle) return youtubeHandleUrl(handle);
  return `https://www.youtube.com/channel/${channelId}`;
}

/**
 * Parses the existing site_settings.youtube_channel JSON structure used by
 * OAuth connection and the database ownership checks. It supports optional
 * channel_handle / channel_url metadata while preserving the legacy
 * channel_id / channel_title / status / connected_at fields.
 */
export function parseConfiguredYoutubeChannel(value: unknown): ConfiguredYoutubeChannel | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const channelId = typeof record.channel_id === "string" ? record.channel_id.trim() : "";
  if (!YOUTUBE_CHANNEL_ID.test(channelId)) return null;
  const channelTitle =
    typeof record.channel_title === "string" && record.channel_title.trim()
      ? record.channel_title.trim().slice(0, 300)
      : null;
  const channelHandle = normalizeYoutubeHandle(record.channel_handle);
  return {
    channelId,
    channelTitle,
    channelHandle,
    channelUrl: normalizeYoutubeChannelUrl(record.channel_url, channelId, channelHandle),
    status: typeof record.status === "string" ? record.status : null,
    connectedAt: typeof record.connected_at === "string" ? record.connected_at : null,
  };
}

const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{6,40}$/;

const ALLOWED_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);

/**
 * Validates a staff-supplied official YouTube video URL and extracts its video
 * ID. Only standard https YouTube watch/share/embed/live/shorts URLs are
 * accepted; arbitrary hosts, credentials and non-https links are rejected.
 */
export function parseYoutubeVideoUrl(input: string): { videoId: string; canonicalUrl: string } | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) return null;

  let videoId: string | null = null;
  if (host === "youtu.be") {
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length === 1) videoId = segments[0];
  } else if (url.pathname === "/watch" || url.pathname === "/watch/") {
    videoId = url.searchParams.get("v");
  } else {
    const match = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)\/?$/);
    if (match) videoId = match[1];
  }
  if (!videoId || !YOUTUBE_VIDEO_ID.test(videoId)) return null;
  return {
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

export function isValidYoutubeVideoId(value: string): boolean {
  return YOUTUBE_VIDEO_ID.test(value.trim());
}

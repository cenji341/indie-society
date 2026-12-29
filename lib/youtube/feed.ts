export interface YoutubeFeedVideo {
  videoId: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl: string | null;
  thumbnailWidth: number | null;
  thumbnailHeight: number | null;
}

export interface YoutubeAtomFeedInput {
  channelId: string;
  channelTitle: string;
  channelUrl: string;
  selfUrl: string;
  videos: YoutubeFeedVideo[];
}

/** Escapes text for XML element content and attributes. */
export function escapeXml(value: string | null | undefined): string {
  return String(value ?? "")
    // Strip control characters that are invalid in XML 1.0.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isoDate(value: string | null | undefined): string {
  if (!value) return new Date().toISOString();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

/**
 * Builds a YouTube-compatible Atom feed from the official channel's public
 * uploads. Used as a reliable fallback when YouTube's own RSS endpoint returns
 * 503s, so Discord notifications (MonitoRSS) keep working automatically.
 */
export function buildYoutubeAtomFeed(input: YoutubeAtomFeedInput): string {
  const channelTitle = input.channelTitle.trim() || "Indie Society";
  const videos = [...input.videos].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );
  const newest = videos[0]?.publishedAt ? isoDate(videos[0].publishedAt) : new Date().toISOString();
  const entries = videos
    .map((video) => {
      const published = isoDate(video.publishedAt);
      const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`;
      const mediaParts: string[] = [
        `      <media:title>${escapeXml(video.title)}</media:title>`,
        `      <media:content url="https://www.youtube.com/v/${encodeURIComponent(video.videoId)}?version=3" type="application/x-shockwave-flash" width="640" height="390"/>`,
      ];
      if (video.thumbnailUrl) {
        const width = video.thumbnailWidth ? ` width="${video.thumbnailWidth}"` : "";
        const height = video.thumbnailHeight ? ` height="${video.thumbnailHeight}"` : "";
        mediaParts.push(`      <media:thumbnail url="${escapeXml(video.thumbnailUrl)}"${width}${height}/>`);
      }
      mediaParts.push(`      <media:description>${escapeXml(video.description)}</media:description>`);
      return [
        "  <entry>",
        `    <id>yt:video:${escapeXml(video.videoId)}</id>`,
        `    <yt:videoId>${escapeXml(video.videoId)}</yt:videoId>`,
        `    <yt:channelId>${escapeXml(input.channelId)}</yt:channelId>`,
        `    <title>${escapeXml(video.title)}</title>`,
        `    <link rel="alternate" href="${escapeXml(watchUrl)}"/>`,
        "    <author>",
        `      <name>${escapeXml(channelTitle)}</name>`,
        `      <uri>${escapeXml(input.channelUrl)}</uri>`,
        "    </author>",
        `    <published>${published}</published>`,
        `    <updated>${published}</updated>`,
        "    <media:group>",
        ...mediaParts,
        "    </media:group>",
        "  </entry>",
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">',
    `  <link rel="self" href="${escapeXml(input.selfUrl)}"/>`,
    `  <id>yt:channel:${escapeXml(input.channelId)}</id>`,
    `  <yt:channelId>${escapeXml(input.channelId)}</yt:channelId>`,
    `  <title>${escapeXml(channelTitle)}</title>`,
    `  <link rel="alternate" href="${escapeXml(input.channelUrl)}"/>`,
    "  <author>",
    `    <name>${escapeXml(channelTitle)}</name>`,
    `    <uri>${escapeXml(input.channelUrl)}</uri>`,
    "  </author>",
    `  <published>${isoDate(videos[videos.length - 1]?.publishedAt)}</published>`,
    `  <updated>${newest}</updated>`,
    entries,
    "</feed>",
    "",
  ].join("\n");
}

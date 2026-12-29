import { describe, expect, it } from "vitest";
import { buildYoutubeAtomFeed, escapeXml } from "@/lib/youtube/feed";

describe("YouTube public Atom feed", () => {
  it("escapes XML special characters and control characters", () => {
    expect(escapeXml(`A & B <tag> "quote" 'apos' \u0000`)).toBe(
      "A &amp; B &lt;tag&gt; &quot;quote&quot; &apos;apos&apos; ",
    );
  });

  it("builds a YouTube-compatible Atom feed with newest entries first", () => {
    const xml = buildYoutubeAtomFeed({
      channelId: "UCDovh7dCqLqONZmWyWbOLsw",
      channelTitle: "Indie Society",
      channelUrl: "https://www.youtube.com/@indiesocietyonline",
      selfUrl: "https://indiesociety.online/api/youtube-feed",
      videos: [
        {
          videoId: "olderVideo1",
          title: "Older Film",
          description: "Older description",
          publishedAt: "2026-12-26T18:07:25Z",
          thumbnailUrl: "https://i.ytimg.com/vi/olderVideo1/hqdefault.jpg",
          thumbnailWidth: 480,
          thumbnailHeight: 360,
        },
        {
          videoId: "newerVideo2",
          title: "Newer & Better Film",
          description: "Line 1\nLine 2",
          publishedAt: "2026-12-29T06:27:15Z",
          thumbnailUrl: "https://i.ytimg.com/vi/newerVideo2/maxresdefault.jpg",
          thumbnailWidth: 1280,
          thumbnailHeight: 720,
        },
      ],
    });
    expect(xml).toContain('xmlns:yt="http://www.youtube.com/xml/schemas/2015"');
    expect(xml).toContain("<yt:channelId>UCDovh7dCqLqONZmWyWbOLsw</yt:channelId>");
    expect(xml).toContain("<title>Indie Society</title>");
    expect(xml).toContain("<id>yt:video:newerVideo2</id>");
    expect(xml).toContain("<yt:videoId>newerVideo2</yt:videoId>");
    expect(xml).toContain("<title>Newer &amp; Better Film</title>");
    expect(xml).toContain('href="https://www.youtube.com/watch?v=newerVideo2"');
    expect(xml).toContain('<media:thumbnail url="https://i.ytimg.com/vi/newerVideo2/maxresdefault.jpg" width="1280" height="720"/>');
    expect(xml).toContain("<media:description>Line 1\nLine 2</media:description>");
    expect(xml.indexOf("newerVideo2")).toBeLessThan(xml.indexOf("olderVideo1"));
    expect(xml).toContain("<updated>2026-12-29T06:27:15.000Z</updated>");
  });
});

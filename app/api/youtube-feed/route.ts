import { NextResponse } from "next/server";
import {
  getConfiguredYoutubeChannel,
  getYoutubeAccessToken,
  recordYoutubeApiError,
  recordYoutubeApiSuccess,
} from "@/lib/youtube/credentials";
import { buildYoutubeAtomFeed, type YoutubeFeedVideo } from "@/lib/youtube/feed";
import { logServerEvent } from "@/lib/observability/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PlaylistItem {
  contentDetails?: {
    videoId?: string;
  };
}

interface VideoItem {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    publishedAt?: string;
    thumbnails?: Record<string, { url?: string; width?: number; height?: number } | undefined>;
  };
  status?: {
    privacyStatus?: string;
    uploadStatus?: string;
  };
}

type ThumbnailMap = Record<string, { url?: string; width?: number; height?: number } | undefined>;

function pickThumbnail(thumbnails: ThumbnailMap | undefined) {
  if (!thumbnails) return null;
  for (const key of ["maxres", "standard", "high", "medium", "default"]) {
    const thumb = thumbnails[key];
    if (thumb?.url) {
      return {
        url: thumb.url,
        width: typeof thumb.width === "number" ? thumb.width : null,
        height: typeof thumb.height === "number" ? thumb.height : null,
      };
    }
  }
  return null;
}

/**
 * Public Atom feed of the official Indie Society YouTube channel uploads.
 *
 * YouTube's own RSS endpoint occasionally returns HTTP 503 for this channel,
 * which breaks automatic Discord notifications. This endpoint uses the
 * existing connected official channel OAuth token to read the uploads
 * playlist, filters to public processed videos only (never exposes private or
 * unlisted uploads), and emits a YouTube-compatible Atom feed for MonitoRSS.
 */
export async function GET() {
  try {
    const configured = await getConfiguredYoutubeChannel();
    const { channelId, accessToken } = await getYoutubeAccessToken();
    const officialChannelId = configured?.channelId ?? channelId;
    if (channelId !== officialChannelId) {
      throw new Error("Connected YouTube channel does not match the configured official channel");
    }
    if (!officialChannelId.startsWith("UC")) {
      throw new Error("Official YouTube channel id is invalid");
    }
    const uploadsPlaylistId = `UU${officialChannelId.slice(2)}`;
    const playlistRes = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=25&playlistId=${encodeURIComponent(uploadsPlaylistId)}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      },
    );
    if (!playlistRes.ok) {
      const body = await playlistRes.text();
      throw new Error(`YouTube playlistItems failed (${playlistRes.status}): ${body.slice(0, 200)}`);
    }
    const playlistData = (await playlistRes.json()) as { items?: PlaylistItem[] };
    const ids = (playlistData.items ?? [])
      .map((item) => item.contentDetails?.videoId ?? "")
      .filter((id) => /^[A-Za-z0-9_-]{6,40}$/.test(id));
    if (ids.length === 0) {
      throw new Error("YouTube uploads playlist returned no videos");
    }
    const videosRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=${ids.slice(0, 25).map(encodeURIComponent).join(",")}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      },
    );
    if (!videosRes.ok) {
      const body = await videosRes.text();
      throw new Error(`YouTube videos.list failed (${videosRes.status}): ${body.slice(0, 200)}`);
    }
    const videosData = (await videosRes.json()) as { items?: VideoItem[] };
    const videos: YoutubeFeedVideo[] = (videosData.items ?? [])
      .filter((video) => video.status?.privacyStatus === "public" && video.status?.uploadStatus === "processed")
      .map((video) => {
        const snippet = video.snippet ?? {};
        const thumbnail = pickThumbnail(snippet.thumbnails);
        return {
          videoId: video.id ?? "",
          title: snippet.title ?? "",
          description: snippet.description ?? "",
          publishedAt: snippet.publishedAt ?? "",
          thumbnailUrl: thumbnail?.url ?? null,
          thumbnailWidth: thumbnail?.width ?? null,
          thumbnailHeight: thumbnail?.height ?? null,
        };
      })
      .filter((video) => /^[A-Za-z0-9_-]{6,40}$/.test(video.videoId))
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, 15);
    if (videos.length === 0) {
      throw new Error("YouTube uploads playlist returned no public processed videos");
    }
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://indiesociety.online").replace(/\/$/, "");
    const xml = buildYoutubeAtomFeed({
      channelId: officialChannelId,
      channelTitle: configured?.channelTitle ?? "Indie Society",
      channelUrl: configured?.channelUrl ?? `https://www.youtube.com/channel/${officialChannelId}`,
      selfUrl: `${siteUrl}/api/youtube-feed`,
      videos,
    });
    await recordYoutubeApiSuccess("playlistItems.list_public_feed");
    return new NextResponse(xml, {
      status: 200,
      headers: {
        "Content-Type": "application/atom+xml; charset=utf-8",
        "Cache-Control": "public, max-age=300, s-maxage=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    await recordYoutubeApiError("playlistItems.list_public_feed", message);
    logServerEvent("error", "youtube_public_feed_failed", { error: message.slice(0, 300) });
    return new NextResponse("YouTube feed temporarily unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}

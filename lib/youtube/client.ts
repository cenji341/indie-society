import "server-only";
import { isHttpsUrl } from "@/lib/validation/urls";

export interface GoogleTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
  token_type: string;
}

export interface YouTubeChannelInfo {
  id: string;
  title: string;
  customUrl?: string | null;
}

export class YoutubeApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = "youtube_error") {
    super(message);
    this.name = "YoutubeApiError";
    this.status = status;
    this.code = code;
  }
}

async function safeJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const data = (await res.json()) as unknown;
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function apiErrorMessage(data: Record<string, unknown>, fallback: string): string {
  const nested = data.error && typeof data.error === "object" ? (data.error as Record<string, unknown>) : null;
  const message = nested && typeof nested.message === "string" ? nested.message : typeof data.error_description === "string" ? data.error_description : null;
  return message ? message.slice(0, 500) : fallback;
}

export async function exchangeGoogleCode(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await safeJson(res);
  if (!res.ok || typeof data.access_token !== "string") {
    throw new YoutubeApiError(apiErrorMessage(data, "Google OAuth code exchange failed"), res.status, "oauth_exchange_failed");
  }
  return data as unknown as GoogleTokenResponse;
}

export async function refreshGoogleAccessToken(params: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    refresh_token: params.refreshToken,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await safeJson(res);
  if (!res.ok || typeof data.access_token !== "string") {
    const error = typeof data.error === "string" ? data.error : "refresh_failed";
    throw new YoutubeApiError(apiErrorMessage(data, `Google token refresh failed (${error})`), res.status, error);
  }
  return data as unknown as GoogleTokenResponse;
}

export async function fetchAuthorizedChannels(accessToken: string): Promise<YouTubeChannelInfo[]> {
  const res = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true&maxResults=50",
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const data = await safeJson(res);
  if (!res.ok) throw new YoutubeApiError(apiErrorMessage(data, "Unable to list YouTube channels"), res.status);
  const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
  return items.map((item) => {
    const snippet = (item.snippet as Record<string, unknown> | undefined) ?? {};
    return {
      id: String(item.id ?? ""),
      title: String(snippet.title ?? "YouTube channel"),
      customUrl: typeof snippet.customUrl === "string" ? snippet.customUrl : null,
    };
  });
}

export interface AuthorizedYoutubeVideo {
  id: string;
  channelId: string;
  channelTitle: string;
  title: string;
  description: string;
  privacyStatus: "private" | "unlisted" | "public";
}

/**
 * Looks up a YouTube video using the connected official channel's OAuth token
 * so staff-side manual uploads can be verified as belonging to the official
 * Indie Society channel before they are linked for public playback.
 */
export async function fetchYoutubeVideoMetadata(params: {
  accessToken: string;
  videoId: string;
  fetchImpl?: typeof fetch;
}): Promise<AuthorizedYoutubeVideo | null> {
  const fetchFn = params.fetchImpl ?? fetch;
  const res = await fetchFn(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=${encodeURIComponent(params.videoId)}`,
    { headers: { Authorization: `Bearer ${params.accessToken}` } },
  );
  const data = await safeJson(res);
  if (!res.ok) {
    throw new YoutubeApiError(apiErrorMessage(data, "Unable to verify YouTube video ownership"), res.status, "video_lookup_failed");
  }
  const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
  if (items.length === 0) return null;
  const item = items[0];
  const snippet = (item.snippet as Record<string, unknown> | undefined) ?? {};
  const status = (item.status as Record<string, unknown> | undefined) ?? {};
  const privacy = status.privacyStatus;
  if (privacy !== "private" && privacy !== "unlisted" && privacy !== "public") return null;
  return {
    id: String(item.id ?? params.videoId),
    channelId: String(snippet.channelId ?? ""),
    channelTitle: String(snippet.channelTitle ?? ""),
    title: String(snippet.title ?? ""),
    description: String(snippet.description ?? ""),
    privacyStatus: privacy,
  };
}

export interface VideoMetadata {
  title: string;
  description: string;
  tags?: string[];
  categoryId?: string;
  privacyStatus: "private" | "unlisted" | "public";
  madeForKids?: boolean;
}

export interface UploadResult {
  videoId: string;
  url: string;
}

/**
 * Creates a resumable YouTube upload session and uploads the video bytes from
 * an approved creator viewing URL. Returns a video id only after YouTube
 * confirms the upload; errors are surfaced for safe retry handling.
 */
export async function uploadVideoResumable(params: {
  accessToken: string;
  metadata: VideoMetadata;
  sourceUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<UploadResult> {
  const fetchFn = params.fetchImpl ?? fetch;
  if (!isHttpsUrl(params.sourceUrl)) throw new YoutubeApiError("Invalid video source URL", 400, "invalid_source");
  const sourceRes = await fetchFn(params.sourceUrl, { redirect: "follow" });
  if (!sourceRes.ok || !sourceRes.body) {
    throw new YoutubeApiError(`Video source could not be fetched (${sourceRes.status})`, 400, "source_fetch_failed");
  }
  const lengthHeader = sourceRes.headers.get("content-length");
  const contentType = sourceRes.headers.get("content-type") ?? "video/mp4";
  if (!contentType.toLowerCase().startsWith("video/") && !/\.(mp4|webm|mov)(\?|$)/i.test(params.sourceUrl)) {
    throw new YoutubeApiError("Video source must be a direct video file", 400, "invalid_source_type");
  }
  const metadataBody = {
    snippet: {
      title: params.metadata.title,
      description: params.metadata.description,
      tags: params.metadata.tags ?? [],
      categoryId: params.metadata.categoryId ?? "22",
    },
    status: {
      privacyStatus: params.metadata.privacyStatus,
      selfDeclaredMadeForKids: params.metadata.madeForKids ?? false,
    },
  };
  const initRes = await fetchFn(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": contentType,
        ...(lengthHeader ? { "X-Upload-Content-Length": lengthHeader } : {}),
      },
      body: JSON.stringify(metadataBody),
    },
  );
  if (!initRes.ok) {
    const initError = await safeJson(initRes);
    throw new YoutubeApiError(apiErrorMessage(initError, "YouTube upload session creation failed"), initRes.status, "upload_init_failed");
  }
  const uploadUrl = initRes.headers.get("location");
  if (!uploadUrl || !isHttpsUrl(uploadUrl)) {
    throw new YoutubeApiError("YouTube did not return a resumable upload URL", 502, "missing_upload_location");
  }
  const uploadRes = await fetchFn(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": contentType,
      ...(lengthHeader ? { "Content-Length": lengthHeader } : {}),
    },
    body: sourceRes.body,
    // Node/undici requires duplex for streaming request bodies.
    ...(typeof ReadableStream !== "undefined" && sourceRes.body instanceof ReadableStream ? { duplex: "half" } : {}),
  } as RequestInit);
  const uploaded = await safeJson(uploadRes);
  if (!uploadRes.ok || typeof uploaded.id !== "string") {
    throw new YoutubeApiError(apiErrorMessage(uploaded, "YouTube upload failed"), uploadRes.status, "upload_failed");
  }
  return { videoId: uploaded.id, url: `https://www.youtube.com/watch?v=${uploaded.id}` };
}

export async function updateYoutubeVideo(params: {
  accessToken: string;
  videoId: string;
  title: string;
  description: string;
  privacyStatus?: "private" | "unlisted" | "public";
  categoryId?: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const fetchFn = params.fetchImpl ?? fetch;
  const body: Record<string, unknown> = {
    id: params.videoId,
    snippet: {
      title: params.title,
      description: params.description,
      categoryId: params.categoryId ?? "22",
    },
  };
  if (params.privacyStatus) body.status = { privacyStatus: params.privacyStatus };
  const res = await fetchFn("https://www.googleapis.com/youtube/v3/videos?part=snippet,status", {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await safeJson(res);
    throw new YoutubeApiError(apiErrorMessage(data, "YouTube video update failed"), res.status, "video_update_failed");
  }
}

/** Permanently deletes a video owned by the authorized official channel. */
export async function deleteYoutubeVideo(params: {
  accessToken: string;
  videoId: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const fetchFn = params.fetchImpl ?? fetch;
  const res = await fetchFn(`https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(params.videoId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${params.accessToken}` },
  });
  if (res.status === 404) return; // Already removed from YouTube.
  if (!res.ok) {
    const data = await safeJson(res);
    throw new YoutubeApiError(apiErrorMessage(data, "YouTube video deletion failed"), res.status, "video_delete_failed");
  }
}

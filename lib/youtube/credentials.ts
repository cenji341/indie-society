import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getYoutubeConfig } from "./config";
import { decryptToken, encryptToken } from "./crypto";
import { refreshGoogleAccessToken, YoutubeApiError, type GoogleTokenResponse } from "./client";
import {
  normalizeYoutubeHandle,
  parseConfiguredYoutubeChannel,
  youtubeHandleUrl,
  type ConfiguredYoutubeChannel,
} from "./channel";

export interface YoutubeConnectionSummary {
  connected: boolean;
  configured: boolean;
  officialChannelConfigured: boolean;
  channelId: string | null;
  channelTitle: string | null;
  channelHandle: string | null;
  channelUrl: string | null;
  status: "active" | "revoked" | null;
  connectedAt: string | null;
  scopes: string[];
  lastError: string | null;
  lastTokenRefreshAt: string | null;
  tokenRefreshCount: number;
  lastApiSuccessAt: string | null;
  lastApiOperation: string | null;
  lastApiError: string | null;
  lastApiErrorAt: string | null;
}

interface CredentialRow {
  channel_id: string;
  channel_title: string;
  encrypted_access_token: string;
  encrypted_refresh_token: string;
  token_expires_at: string;
  scopes: string[];
  status: "active" | "revoked";
  connected_at: string;
  last_error: string | null;
  last_token_refresh_at: string | null;
  token_refresh_count: number;
  last_api_success_at: string | null;
  last_api_operation: string | null;
  last_api_error: string | null;
  last_api_error_at: string | null;
}

export async function getConfiguredYoutubeChannel(): Promise<ConfiguredYoutubeChannel | null> {
  try {
    const admin = createAdminClient();
    const { data } = await admin.from("site_settings").select("value").eq("key", "youtube_channel").maybeSingle();
    return parseConfiguredYoutubeChannel((data as { value?: unknown } | null)?.value);
  } catch {
    return null;
  }
}

function summaryFromRow(
  row: Partial<CredentialRow> | null,
  configured: boolean,
  configuredChannel: ConfiguredYoutubeChannel | null,
): YoutubeConnectionSummary {
  const channelId = row?.channel_id ?? configuredChannel?.channelId ?? null;
  const channelTitle = row?.channel_title ?? configuredChannel?.channelTitle ?? null;
  const channelHandle = configuredChannel?.channelHandle ?? null;
  const channelUrl =
    configuredChannel?.channelUrl ??
    (channelId ? `https://www.youtube.com/channel/${channelId}` : null);
  return {
    connected: row?.status === "active",
    configured,
    officialChannelConfigured: Boolean(configuredChannel?.channelId),
    channelId,
    channelTitle,
    channelHandle,
    channelUrl,
    status: row?.status ?? null,
    connectedAt: row?.connected_at ?? null,
    scopes: row?.scopes ?? [],
    lastError: row?.last_error ?? null,
    lastTokenRefreshAt: row?.last_token_refresh_at ?? null,
    tokenRefreshCount: row?.token_refresh_count ?? 0,
    lastApiSuccessAt: row?.last_api_success_at ?? null,
    lastApiOperation: row?.last_api_operation ?? null,
    lastApiError: row?.last_api_error ?? null,
    lastApiErrorAt: row?.last_api_error_at ?? null,
  };
}

export async function getYoutubeConnectionSummary(): Promise<YoutubeConnectionSummary> {
  const configured = getYoutubeConfig() !== null;
  try {
    const admin = createAdminClient();
    const selectFields =
      "channel_id, channel_title, scopes, status, connected_at, last_error, last_token_refresh_at, token_refresh_count, last_api_success_at, last_api_operation, last_api_error, last_api_error_at";
    const [{ data: active }, { data: setting }] = await Promise.all([
      admin
        .from("youtube_oauth_credentials")
        .select(selectFields)
        .eq("status", "active")
        .order("connected_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin.from("site_settings").select("value").eq("key", "youtube_channel").maybeSingle(),
    ]);
    const configuredChannel = parseConfiguredYoutubeChannel((setting as { value?: unknown } | null)?.value);
    if (active) return summaryFromRow(active as unknown as Partial<CredentialRow>, configured, configuredChannel);
    const { data: last } = await admin
      .from("youtube_oauth_credentials")
      .select(selectFields)
      .order("connected_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return summaryFromRow((last ?? null) as unknown as Partial<CredentialRow> | null, configured, configuredChannel);
  } catch {
    // Configuration/DB errors are reported as disconnected rather than leaking details.
  }
  return summaryFromRow(null, configured, null);
}

export async function saveYoutubeConnection(params: {
  channelId: string;
  channelTitle: string;
  channelHandle?: string | null;
  tokens: GoogleTokenResponse;
  scopes: string[];
  connectedBy: string;
}): Promise<void> {
  const config = getYoutubeConfig();
  if (!config) throw new YoutubeApiError("YouTube OAuth is not configured", 503, "youtube_not_configured");
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("youtube_oauth_credentials")
    .select("encrypted_refresh_token, connected_at")
    .eq("channel_id", params.channelId)
    .maybeSingle();
  const existingRow = existing as { encrypted_refresh_token: string | null; connected_at: string } | null;
  let refreshPlain: string;
  if (params.tokens.refresh_token) {
    refreshPlain = params.tokens.refresh_token;
  } else if (existingRow?.encrypted_refresh_token) {
    refreshPlain = decryptToken(existingRow.encrypted_refresh_token, config.encryptionKeyHex);
  } else {
    throw new YoutubeApiError("Google did not return a refresh token; revoke access and reconnect", 400, "missing_refresh_token");
  }
  const expiresAt = new Date(Date.now() + Math.max(60, params.tokens.expires_in) * 1000).toISOString();
  const { error } = await admin.from("youtube_oauth_credentials").upsert(
    {
      channel_id: params.channelId,
      channel_title: params.channelTitle.slice(0, 300),
      encrypted_access_token: encryptToken(params.tokens.access_token, config.encryptionKeyHex),
      encrypted_refresh_token: encryptToken(refreshPlain, config.encryptionKeyHex),
      token_expires_at: expiresAt,
      scopes: params.scopes,
      connected_by: params.connectedBy,
      connected_at: existingRow?.connected_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
      status: "active",
      last_error: null,
      last_api_success_at: new Date().toISOString(),
      last_api_operation: "oauth_connected",
      last_api_error: null,
      last_api_error_at: null,
    },
    { onConflict: "channel_id" },
  );
  if (error) throw new YoutubeApiError("Unable to store YouTube credentials", 500, "credential_store_failed");
  const handle = normalizeYoutubeHandle(params.channelHandle);
  const configuredAt = existingRow?.connected_at ?? new Date().toISOString();
  await admin.from("site_settings").upsert(
    {
      key: "youtube_channel",
      value: {
        channel_id: params.channelId,
        channel_title: params.channelTitle,
        channel_handle: handle,
        channel_url: handle ? youtubeHandleUrl(handle) : `https://www.youtube.com/channel/${params.channelId}`,
        status: "active",
        connected_at: configuredAt,
      },
      updated_by: params.connectedBy,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
}

export async function getYoutubeAccessToken(): Promise<{ channelId: string; accessToken: string }> {
  const config = getYoutubeConfig();
  if (!config) throw new YoutubeApiError("YouTube OAuth is not configured", 503, "youtube_not_configured");
  const admin = createAdminClient();
  const { data } = await admin
    .from("youtube_oauth_credentials")
    .select("*")
    .eq("status", "active")
    .order("connected_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = data as unknown as CredentialRow | null;
  if (!row) throw new YoutubeApiError("No official YouTube channel is connected", 409, "youtube_not_connected");

  const expiresAt = new Date(row.token_expires_at).getTime();
  if (expiresAt > Date.now() + 60_000) {
    try {
      return { channelId: row.channel_id, accessToken: decryptToken(row.encrypted_access_token, config.encryptionKeyHex) };
    } catch {
      // Fall through to refresh if stored access token cannot be decrypted.
    }
  }

  let refreshToken: string;
  try {
    refreshToken = decryptToken(row.encrypted_refresh_token, config.encryptionKeyHex);
  } catch {
    await markConnectionRevoked(row.channel_id, "Stored refresh token could not be decrypted");
    throw new YoutubeApiError("Stored YouTube authorization is invalid; reconnect the channel", 409, "youtube_reconnect_required");
  }

  try {
    const refreshed = await refreshGoogleAccessToken({
      refreshToken,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
    });
    const expires = new Date(Date.now() + Math.max(60, refreshed.expires_in) * 1000).toISOString();
    const update: Record<string, unknown> = {
      encrypted_access_token: encryptToken(refreshed.access_token, config.encryptionKeyHex),
      token_expires_at: expires,
      updated_at: new Date().toISOString(),
      last_token_refresh_at: new Date().toISOString(),
      token_refresh_count: (row.token_refresh_count ?? 0) + 1,
      last_api_error: null,
      last_api_error_at: null,
    };
    // Support token rotation when Google issues a replacement refresh token,
    // otherwise preserve the existing encrypted refresh token.
    if (refreshed.refresh_token) {
      update.encrypted_refresh_token = encryptToken(refreshed.refresh_token, config.encryptionKeyHex);
    }
    await admin.from("youtube_oauth_credentials").update(update).eq("channel_id", row.channel_id);
    return { channelId: row.channel_id, accessToken: refreshed.access_token };
  } catch (error) {
    const isApiError = error instanceof YoutubeApiError;
    const code = isApiError ? error.code : "network_error";
    const status = isApiError ? error.status : 503;
    const permanent =
      code === "invalid_grant" ||
      code === "unauthorized_client" ||
      code === "invalid_client" ||
      code === "access_denied" ||
      (isApiError && (status === 400 || status === 401) && code !== "temporarily_unavailable");
    const message = error instanceof Error ? error.message : "Token refresh failed";
    if (permanent) {
      await markConnectionRevoked(row.channel_id, `Google rejected stored authorization: ${message}`);
      throw new YoutubeApiError("YouTube authorization expired or was revoked; reconnect the official channel", 409, "youtube_reconnect_required");
    }
    // Temporary network/provider failure: retain credentials and connection so
    // the next invocation can retry automatically without disconnecting.
    await admin
      .from("youtube_oauth_credentials")
      .update({
        last_api_error: `Temporary token refresh failure: ${message}`.slice(0, 1000),
        last_api_error_at: new Date().toISOString(),
        last_api_operation: "token_refresh",
        updated_at: new Date().toISOString(),
      })
      .eq("channel_id", row.channel_id);
    throw new YoutubeApiError("Temporary YouTube authorization refresh failure; the channel remains connected and will retry automatically", 503, "youtube_temporary_refresh_error");
  }
}

export async function recordYoutubeApiSuccess(operation: string): Promise<void> {
  try {
    const admin = createAdminClient();
    await admin
      .from("youtube_oauth_credentials")
      .update({
        last_api_success_at: new Date().toISOString(),
        last_api_operation: operation.slice(0, 100),
        last_api_error: null,
        last_api_error_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("status", "active");
  } catch {
    // Monitoring metadata failures must never fail an otherwise valid operation.
  }
}

export async function recordYoutubeApiError(operation: string, message: string): Promise<void> {
  try {
    const admin = createAdminClient();
    await admin
      .from("youtube_oauth_credentials")
      .update({
        last_api_operation: operation.slice(0, 100),
        last_api_error: message.slice(0, 1000),
        last_api_error_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("status", "active");
  } catch {
    // Best-effort monitoring only.
  }
}

export async function markConnectionRevoked(channelId: string, reason: string): Promise<void> {
  const admin = createAdminClient();
  await admin
    .from("youtube_oauth_credentials")
    .update({
      status: "revoked",
      last_error: reason.slice(0, 1000),
      last_api_error: reason.slice(0, 1000),
      last_api_error_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("channel_id", channelId);
  const { data: existing } = await admin.from("site_settings").select("value").eq("key", "youtube_channel").maybeSingle();
  const value = (existing?.value && typeof existing.value === "object" ? existing.value : {}) as Record<string, unknown>;
  await admin.from("site_settings").upsert(
    {
      key: "youtube_channel",
      value: { ...value, status: "revoked", last_error: reason.slice(0, 300) },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
}

export async function disconnectYoutubeChannel(): Promise<void> {
  const admin = createAdminClient();
  const { data } = await admin.from("youtube_oauth_credentials").select("channel_id").eq("status", "active");
  for (const row of (data ?? []) as Array<{ channel_id: string }>) {
    await admin
      .from("youtube_oauth_credentials")
      .update({
        status: "revoked",
        encrypted_access_token: "",
        encrypted_refresh_token: "",
        last_error: "Disconnected by staff",
        last_api_error: "Disconnected by staff",
        last_api_error_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("channel_id", row.channel_id);
  }
  const { data: existing } = await admin.from("site_settings").select("value").eq("key", "youtube_channel").maybeSingle();
  const value = (existing?.value && typeof existing.value === "object" ? existing.value : {}) as Record<string, unknown>;
  await admin.from("site_settings").upsert(
    {
      key: "youtube_channel",
      value: { ...value, status: "revoked" },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
}

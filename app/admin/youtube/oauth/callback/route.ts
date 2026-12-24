import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/session";
import { canAdminister } from "@/lib/permissions/roles";
import { getYoutubeConfig, YOUTUBE_SCOPES } from "@/lib/youtube/config";
import { verifyOAuthState, youtubeOAuthCookieName } from "@/lib/youtube/oauth-state";
import { exchangeGoogleCode, fetchAuthorizedChannels } from "@/lib/youtube/client";
import { getConfiguredYoutubeChannel, saveYoutubeConnection } from "@/lib/youtube/credentials";

export const dynamic = "force-dynamic";

function redirectAdmin(request: NextRequest, query: string) {
  const url = new URL(`/admin/youtube?${query}`, request.nextUrl.origin);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx || !canAdminister(ctx.profile.role)) {
    return NextResponse.redirect(new URL("/login?next=%2Fadmin%2Fyoutube", request.nextUrl.origin));
  }
  const config = getYoutubeConfig();
  if (!config) return redirectAdmin(request, "error=youtube_not_configured");
  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) return redirectAdmin(request, `error=${encodeURIComponent(oauthError.slice(0, 80))}`);
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state") ?? "";
  const expectedState = request.cookies.get(youtubeOAuthCookieName())?.value ?? "";
  if (!code || !state || expectedState !== state || !verifyOAuthState(state, ctx.user.id)) {
    const res = redirectAdmin(request, "error=invalid_oauth_state");
    res.cookies.set(youtubeOAuthCookieName(), "", { maxAge: 0, path: "/admin/youtube" });
    return res;
  }
  try {
    const tokens = await exchangeGoogleCode({
      code,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      redirectUri: config.redirectUri,
    });
    const channels = await fetchAuthorizedChannels(tokens.access_token);
    if (channels.length === 0) {
      return redirectAdmin(request, "error=no_youtube_channel");
    }
    if (channels.length > 1) {
      return redirectAdmin(request, "error=multiple_youtube_channels");
    }
    const channel = channels[0];
    const configuredChannel = await getConfiguredYoutubeChannel();
    if (configuredChannel && configuredChannel.channelId !== channel.id) {
      return redirectAdmin(request, "error=channel_mismatch");
    }
    await saveYoutubeConnection({
      channelId: channel.id,
      channelTitle: channel.title,
      channelHandle: channel.customUrl ?? null,
      tokens,
      scopes: (tokens.scope ? tokens.scope.split(/\s+/).filter(Boolean) : [...YOUTUBE_SCOPES]),
      connectedBy: ctx.user.id,
    });
    const res = redirectAdmin(request, "connected=1");
    res.cookies.set(youtubeOAuthCookieName(), "", { maxAge: 0, path: "/admin/youtube" });
    return res;
  } catch (error) {
    const message = error instanceof Error ? error.message : "oauth_failed";
    return redirectAdmin(request, `error=${encodeURIComponent(message.slice(0, 100))}`);
  }
}

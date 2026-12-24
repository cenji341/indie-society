import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/session";
import { canAdminister } from "@/lib/permissions/roles";
import { getYoutubeConfig, YOUTUBE_SCOPES } from "@/lib/youtube/config";
import { createOAuthState, youtubeOAuthCookieName } from "@/lib/youtube/oauth-state";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getAuthContext();
  const base = new URL("/admin/youtube", process.env.NEXT_PUBLIC_SITE_URL || "https://indiesociety.online");
  if (!ctx || !canAdminister(ctx.profile.role)) {
    return NextResponse.redirect(new URL("/login?next=%2Fadmin%2Fyoutube", base));
  }
  const config = getYoutubeConfig();
  if (!config) {
    return NextResponse.redirect(new URL("/admin/youtube?error=youtube_not_configured", base));
  }
  const state = createOAuthState(ctx.user.id);
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", config.clientId);
  authUrl.searchParams.set("redirect_uri", config.redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", YOUTUBE_SCOPES.join(" "));
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("include_granted_scopes", "true");
  authUrl.searchParams.set("state", state);
  const res = NextResponse.redirect(authUrl);
  res.cookies.set(youtubeOAuthCookieName(), state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 600,
    path: "/admin/youtube",
  });
  return res;
}

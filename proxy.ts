import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { hasSupabaseAuthCookie, supabaseSessionNeedsRefresh } from "@/lib/supabase/auth-cookie";
import { buildCsp, SECURITY_HEADERS } from "@/lib/security/csp";
import { resolveAppEnvironment } from "@/lib/config/environment";

function applySecurityHeaders(response: NextResponse, csp: string, isHttps: boolean, noindex: boolean): NextResponse {
  response.headers.set("Content-Security-Policy", csp);
  for (const header of SECURITY_HEADERS) response.headers.set(header.key, header.value);
  if (noindex) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (isHttps) {
    response.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  }
  return response;
}

/**
 * Adds a fresh CSP nonce + security headers, refreshes Supabase auth cookies
 * only when an auth cookie is actually present, and performs optimistic
 * redirects for protected areas. Authoritative authorization always happens
 * server-side in layouts, pages, actions and the database (RLS + RPCs).
 */
export async function proxy(request: NextRequest) {
  const isDev = process.env.NODE_ENV === "development";
  let noindex = false;
  try {
    noindex = resolveAppEnvironment() === "staging";
  } catch {
    noindex = false;
  }
  const isHttps =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
  // Web-standard base64 keeps the proxy portable across Node and edge runtimes.
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp({ nonce, isDev, isHttps, supabaseUrl: SUPABASE_URL });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const nextResponse = () => NextResponse.next({ request: { headers: requestHeaders } });
  let response = nextResponse();

  const finish = (res: NextResponse) => applySecurityHeaders(res, csp, isHttps, noindex);

  const { pathname, search } = request.nextUrl;
  const isProtected =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/submit") ||
    pathname.startsWith("/admin");

  const hasAuthCookie = hasSupabaseAuthCookie(request.cookies.getAll());
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !hasAuthCookie) {
    if (isProtected) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return finish(NextResponse.redirect(url));
    }
    return finish(response);
  }

  // Avoid a duplicate Supabase Auth network request on every authenticated
  // navigation/prefetch/action. If the access token is still valid, protected
  // pages and layouts enforce authorization via getAuthContext(); the proxy
  // only contacts Supabase Auth to refresh an expiring session or to redirect
  // signed-in visitors away from the login/signup pages.
  const isAuthPage = pathname === "/login" || pathname === "/signup";
  if (!isAuthPage && !supabaseSessionNeedsRefresh(request.cookies.getAll())) {
    return finish(response);
  }

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = nextResponse();
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Validate the session with Supabase Auth only for signed-in requests.
  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }

  if (isProtected && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return finish(NextResponse.redirect(url));
  }

  if ((pathname === "/login" || pathname === "/signup") && user) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return finish(NextResponse.redirect(url));
  }

  return finish(response);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|api/cron|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|woff2?)$).*)",
  ],
};

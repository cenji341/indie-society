/**
 * Google Tag Manager configuration for public pages.
 *
 * The container ID is a GTM-* web container (not a G-* Analytics measurement
 * ID or AW-* Google Ads conversion ID). The tag is disabled in staging/test
 * builds and never loads on local preview hosts, so it only runs on the
 * production site.
 */
export const GOOGLE_TAG_MANAGER_ID = "GTM-NBWGGMDW";

const GTM_ID_PATTERN = /^GTM-[A-Z0-9]{4,}$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const PRIVATE_PATH_PATTERN = /^\/(?:admin|dashboard|submit)(?:\/|$)/;

export function normalizeGoogleTagManagerId(raw: string | undefined): string | null {
  const candidate = (raw ?? "").trim();
  return GTM_ID_PATTERN.test(candidate) ? candidate : null;
}

export function getGoogleTagManagerId(
  env: { analyticsDisabled?: string; siteUrl?: string } = {
    analyticsDisabled: process.env.NEXT_PUBLIC_ANALYTICS_DISABLED,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
  },
): string | null {
  if ((env.analyticsDisabled ?? "").trim().toLowerCase() === "true") return null;
  const siteUrl = (env.siteUrl ?? "").trim();
  if (siteUrl) {
    try {
      const host = new URL(siteUrl).hostname.toLowerCase();
      if (LOCAL_HOSTS.has(host) || host.endsWith(".local")) return null;
    } catch {
      return null;
    }
  }
  return normalizeGoogleTagManagerId(GOOGLE_TAG_MANAGER_ID);
}

export function isGoogleTagManagerPath(pathname: string | null | undefined): boolean {
  if (!pathname || !pathname.startsWith("/") || pathname.startsWith("//")) return false;
  return !PRIVATE_PATH_PATTERN.test(pathname);
}

/**
 * Official Google Tag Manager bootstrap. The supplied Google Ads snippet used
 * gtag() initialization, which is for gtag.js (AW-/G-) rather than a GTM-*
 * container; GTM requires pushing gtm.start + the gtm.js event to dataLayer
 * before loading gtm.js?id=GTM-... . We intentionally do not push custom
 * page_view events here: the GTM container owns its page-view/history triggers,
 * avoiding duplicate page views.
 */
export function buildGoogleTagManagerBootstrap(gtmId: string): string {
  const safeId = normalizeGoogleTagManagerId(gtmId);
  if (!safeId) throw new Error("Invalid Google Tag Manager container ID.");
  return `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!=='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${safeId}');`;
}

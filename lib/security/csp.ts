const PRODUCTION_MEDIA_ORIGIN = "https://media.indiesociety.online";
const STAGING_MEDIA_ORIGIN = "https://media-staging.indiesociety.online";

const YOUTUBE_FRAME = "https://www.youtube-nocookie.com";
const VIMEO_FRAME = "https://player.vimeo.com";
const GTM_ORIGIN = "https://www.googletagmanager.com";
// Google Tag Manager / Google Ads conversion and Google Analytics endpoints.
// Keep this list explicit (no broad https: or wildcard script/frame sources).
const GOOGLE_TAG_ORIGINS = [
  GTM_ORIGIN,
  "https://www.google-analytics.com",
  "https://region1.google-analytics.com",
  "https://region1.analytics.google.com",
  "https://analytics.google.com",
  "https://googleads.g.doubleclick.net",
  "https://ad.doubleclick.net",
  "https://www.googleadservices.com",
  "https://www.google.com",
  "https://pagead2.googlesyndication.com",
];

/**
 * Builds the per-request Content-Security-Policy.
 *
 * - Scripts are nonce-based with 'strict-dynamic' (Next.js reads the CSP
 *   request header and attaches the nonce to its framework scripts).
 * - 'unsafe-eval' is only allowed in development (React dev tooling).
 * - Inline styles are permitted because React sets style attributes (progress
 *   bars) and Next.js injects font/style tags; no inline scripts are allowed.
 * - Frames are limited to the privacy-enhanced YouTube nocookie and Vimeo
 *   players; media is limited to self/blob/HTTPS direct film files.
 */
export function buildCsp({
  nonce,
  isDev,
  isHttps,
  supabaseUrl,
}: {
  nonce: string;
  isDev: boolean;
  isHttps: boolean;
  supabaseUrl: string;
}): string {
  let supabaseOrigin = "";
  let supabaseSocketOrigin = "";
  if (supabaseUrl) {
    try {
      const parsed = new URL(supabaseUrl);
      supabaseOrigin = parsed.origin;
      supabaseSocketOrigin = `${parsed.protocol === "https:" ? "wss:" : "ws:"}//${parsed.host}`;
    } catch {
      supabaseOrigin = "";
    }
  }

  const imgSources = ["'self'", "data:", "blob:", "https://*.supabase.co", supabaseOrigin, PRODUCTION_MEDIA_ORIGIN, STAGING_MEDIA_ORIGIN, ...GOOGLE_TAG_ORIGINS].filter(Boolean);
  const connectSources = [
    "'self'",
    "https://*.supabase.co",
    "wss://*.supabase.co",
    supabaseOrigin,
    supabaseSocketOrigin,
    ...GOOGLE_TAG_ORIGINS,
    ...(isDev ? ["ws:", "wss:"] : []),
  ].filter(Boolean);

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""} ${GTM_ORIGIN}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${[...new Set(imgSources)].join(" ")}`,
    "font-src 'self' data:",
    `connect-src ${[...new Set(connectSources)].join(" ")}`,
    "media-src 'self' blob: https:",
    `frame-src ${YOUTUBE_FRAME} ${VIMEO_FRAME} ${GTM_ORIGIN}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    ...(isHttps ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export const SECURITY_HEADERS: Array<{ key: string; value: string }> = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

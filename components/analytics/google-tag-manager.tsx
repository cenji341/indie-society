"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import {
  buildGoogleTagManagerBootstrap,
  getGoogleTagManagerId,
  isGoogleTagManagerPath,
} from "@/lib/config/tracking";

/**
 * Loads Google Tag Manager once in the root layout on public and auth pages.
 * Private member/staff areas (admin, dashboard, submit) are excluded so the
 * container does not receive private account or moderation data.
 */
export function GoogleTagManager() {
  const pathname = usePathname();
  const gtmId = getGoogleTagManagerId();
  if (!gtmId || !isGoogleTagManagerPath(pathname)) return null;

  return (
    <>
      <Script id="google-tag-manager" strategy="afterInteractive">
        {buildGoogleTagManagerBootstrap(gtmId)}
      </Script>
      <noscript>
        <iframe
          src={`https://www.googletagmanager.com/ns.html?id=${gtmId}`}
          height="0"
          width="0"
          style={{ display: "none", visibility: "hidden" }}
          title="Google Tag Manager"
        />
      </noscript>
    </>
  );
}

import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./lib/security/csp";
import { assertEnvironmentSafety } from "./lib/config/environment";

// Fail fast on contradictory or dangerous deployment configuration (for
// example production Supabase credentials in development/test/staging).
const appEnvironment = assertEnvironmentSafety();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      { protocol: "https", hostname: "media.indiesociety.online", pathname: "/**" },
      { protocol: "https", hostname: "media-staging.indiesociety.online", pathname: "/**" },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          ...SECURITY_HEADERS,
          ...(appEnvironment === "staging" ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

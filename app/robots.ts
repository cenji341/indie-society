import type { MetadataRoute } from "next";
import { resolveAppEnvironment } from "@/lib/config/environment";
import { getSiteUrl } from "@/lib/supabase/env";

export default function robots(): MetadataRoute.Robots {
  const site = getSiteUrl();
  let environment = "production";
  try {
    environment = resolveAppEnvironment();
  } catch {
    environment = "production";
  }
  if (environment === "staging") {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/admin/",
          "/dashboard",
          "/dashboard/",
          "/submit",
          "/submit/",
          "/auth/",
          "/login",
          "/signup",
          "/forgot-password",
          "/reset-password",
          "/verify-email",
          "/feedback?",
          "/api/",
        ],
      },
    ],
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}

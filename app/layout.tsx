import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { SiteAnalytics } from "@/components/analytics/analytics";
import { GoogleTagManager } from "@/components/analytics/google-tag-manager";
import { getSiteUrl } from "@/lib/supabase/env";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
  style: ["normal", "italic"],
});

const defaultDescription =
  "Discover original films, meet independent filmmakers, and find stories worth sharing. Indie Society is a community-driven home for independent cinema.";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: "Indie Society — Independent cinema deserves to be seen",
    template: "%s — Indie Society",
  },
  description: defaultDescription,
  applicationName: "Indie Society",
  openGraph: {
    type: "website",
    siteName: "Indie Society",
    title: "Indie Society — Independent cinema deserves to be seen",
    description: defaultDescription,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "Indie Society — Independent cinema deserves to be seen",
    description: defaultDescription,
  },
};

export const viewport: Viewport = {
  themeColor: "#0E0E0D",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`}>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <GoogleTagManager />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-sm focus:bg-elevated focus:px-4 focus:py-2 focus:text-sm focus:text-foreground"
        >
          Skip to content
        </a>
        {children}
        <SiteAnalytics />
      </body>
    </html>
  );
}

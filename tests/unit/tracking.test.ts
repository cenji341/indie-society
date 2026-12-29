import { describe, expect, it } from "vitest";
import {
  buildGoogleTagManagerBootstrap,
  getGoogleTagManagerId,
  GOOGLE_TAG_MANAGER_ID,
  isGoogleTagManagerPath,
  normalizeGoogleTagManagerId,
} from "@/lib/config/tracking";

describe("Google Tag Manager configuration", () => {
  it("loads the GTM container on the production site only", () => {
    expect(GOOGLE_TAG_MANAGER_ID).toBe("GTM-NBWGGMDW");
    expect(getGoogleTagManagerId({ siteUrl: "https://indiesociety.online" })).toBe("GTM-NBWGGMDW");
    expect(getGoogleTagManagerId({ siteUrl: "https://indiesociety.online", analyticsDisabled: "false" })).toBe(
      "GTM-NBWGGMDW",
    );
    expect(getGoogleTagManagerId({ siteUrl: "https://indiesociety.online", analyticsDisabled: "true" })).toBeNull();
    expect(getGoogleTagManagerId({ siteUrl: "http://localhost:3000" })).toBeNull();
    expect(getGoogleTagManagerId({ siteUrl: "https://staging.example.test", analyticsDisabled: "true" })).toBeNull();
  });

  it("validates GTM container IDs only", () => {
    expect(normalizeGoogleTagManagerId(" GTM-NBWGGMDW ")).toBe("GTM-NBWGGMDW");
    expect(normalizeGoogleTagManagerId("G-ABC123")).toBeNull();
    expect(normalizeGoogleTagManagerId("AW-123456")).toBeNull();
    expect(normalizeGoogleTagManagerId("GTM-")).toBeNull();
    expect(normalizeGoogleTagManagerId("GTM-<script>")).toBeNull();
  });

  it("excludes private member, submission and staff routes", () => {
    expect(isGoogleTagManagerPath("/")).toBe(true);
    expect(isGoogleTagManagerPath("/films/example")).toBe(true);
    expect(isGoogleTagManagerPath("/series/example")).toBe(true);
    expect(isGoogleTagManagerPath("/browse")).toBe(true);
    expect(isGoogleTagManagerPath("/filmmakers/example")).toBe(true);
    expect(isGoogleTagManagerPath("/members/example")).toBe(true);
    expect(isGoogleTagManagerPath("/login")).toBe(true);
    expect(isGoogleTagManagerPath("/signup")).toBe(true);
    expect(isGoogleTagManagerPath("/admin")).toBe(false);
    expect(isGoogleTagManagerPath("/admin/submissions/1")).toBe(false);
    expect(isGoogleTagManagerPath("/dashboard")).toBe(false);
    expect(isGoogleTagManagerPath("/dashboard/films")).toBe(false);
    expect(isGoogleTagManagerPath("/submit")).toBe(false);
    expect(isGoogleTagManagerPath("//evil.example")).toBe(false);
    expect(isGoogleTagManagerPath(null)).toBe(false);
  });

  it("uses the official GTM bootstrap rather than gtag.js initialization", () => {
    const snippet = buildGoogleTagManagerBootstrap("GTM-NBWGGMDW");
    expect(snippet).toContain("gtm.start");
    expect(snippet).toContain("event:'gtm.js'");
    expect(snippet).toContain("https://www.googletagmanager.com/gtm.js?id='+i+dl");
    expect(snippet).toContain("'GTM-NBWGGMDW'");
    expect(snippet).not.toContain("gtag(");
    expect(() => buildGoogleTagManagerBootstrap("AW-123456")).toThrow("Invalid Google Tag Manager container ID");
  });
});

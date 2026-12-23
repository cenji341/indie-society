import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatRuntime,
  getInitials,
  hostnameOf,
  pluralize,
  safeRedirectPath,
  sanitizeSearchTerm,
  slugify,
  toIsoDuration,
  truncate,
  usernameFromName,
} from "@/lib/utils/format";

describe("formatRuntime", () => {
  it("formats minutes under an hour", () => {
    expect(formatRuntime(1)).toBe("1m");
    expect(formatRuntime(45)).toBe("45m");
    expect(formatRuntime(59)).toBe("59m");
  });

  it("formats whole hours without a minute suffix", () => {
    expect(formatRuntime(60)).toBe("1h");
    expect(formatRuntime(120)).toBe("2h");
  });

  it("formats hours and minutes", () => {
    expect(formatRuntime(61)).toBe("1h 1m");
    expect(formatRuntime(95)).toBe("1h 35m");
    expect(formatRuntime(183)).toBe("3h 3m");
  });

  it("rounds fractional minutes and handles missing or invalid values", () => {
    expect(formatRuntime(59.6)).toBe("1h");
    expect(formatRuntime(null)).toBe("—");
    expect(formatRuntime(undefined)).toBe("—");
    expect(formatRuntime(0)).toBe("—");
    expect(formatRuntime(-10)).toBe("—");
    expect(formatRuntime(Number.NaN)).toBe("—");
  });
});

describe("slugify", () => {
  it("creates lowercase URL-safe slugs and strips accents", () => {
    expect(slugify("Héllo, World!")).toBe("hello-world");
    expect(slugify("  A Film: Part II  ")).toBe("a-film-part-ii");
    expect(slugify("Café / Noir")).toBe("cafe-noir");
  });

  it("returns an empty string when nothing usable remains", () => {
    expect(slugify("!!!")).toBe("");
    expect(slugify("   ")).toBe("");
  });

  it("respects the maximum length without trailing separators", () => {
    const slug = slugify("a".repeat(40) + " " + "b".repeat(40), 30);
    expect(slug.length).toBeLessThanOrEqual(30);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("usernameFromName", () => {
  it("normalises names to lowercase underscore usernames", () => {
    expect(usernameFromName("Jane Doe")).toBe("jane_doe");
    expect(usernameFromName("Élodie  Martin!")).toBe("elodie_martin");
  });

  it("uses a member fallback for short or empty names", () => {
    expect(usernameFromName("Al")).toBe("member");
    expect(usernameFromName("Al", "ab12")).toBe("member_ab12");
    expect(usernameFromName("!!!", "cd34")).toBe("member_cd34");
  });

  it("keeps usernames within 30 characters when a suffix is applied", () => {
    const username = usernameFromName("A very long filmmaker display name indeed", "abcd");
    expect(username.length).toBeLessThanOrEqual(30);
    expect(username.endsWith("_abcd")).toBe(true);
    expect(username).toMatch(/^[a-z0-9_]+$/);
  });
});

describe("safeRedirectPath", () => {
  it("accepts same-origin relative paths", () => {
    expect(safeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(safeRedirectPath("/films?genre=drama")).toBe("/films?genre=drama");
    expect(safeRedirectPath("/films/some-slug")).toBe("/films/some-slug");
  });

  it("rejects open-redirect and malformed targets", () => {
    expect(safeRedirectPath("https://evil.example")).toBe("/dashboard");
    expect(safeRedirectPath("//evil.example")).toBe("/dashboard");
    expect(safeRedirectPath("/\\evil.example")).toBe("/dashboard");
    expect(safeRedirectPath("/dashboard\nLocation: https://evil.example")).toBe("/dashboard");
    expect(safeRedirectPath("javascript:alert(1)")).toBe("/dashboard");
    expect(safeRedirectPath("dashboard")).toBe("/dashboard");
    expect(safeRedirectPath(null)).toBe("/dashboard");
    expect(safeRedirectPath("", "/login")).toBe("/login");
  });

  it("supports a custom fallback", () => {
    expect(safeRedirectPath("https://evil.example", "/")).toBe("/");
  });
});

describe("sanitizeSearchTerm", () => {
  it("removes PostgREST filter metacharacters", () => {
    expect(sanitizeSearchTerm("100% (real)_film, a.b")).toBe("100 real film a b");
    expect(sanitizeSearchTerm("a,b.c(d)e:f;g\"h\\i")).toBe("a b c d e f g h i");
    expect(sanitizeSearchTerm("star*")).toBe("star");
  });

  it("collapses whitespace, trims and caps length", () => {
    expect(sanitizeSearchTerm("  night   owl  ")).toBe("night owl");
    expect(sanitizeSearchTerm("a".repeat(200)).length).toBe(80);
    expect(sanitizeSearchTerm("abc", 2)).toBe("ab");
  });
});

describe("misc formatting helpers", () => {
  it("truncate adds an ellipsis only when needed", () => {
    expect(truncate("hello", 10)).toBe("hello");
    expect(truncate("hello world", 8)).toBe("hello w…");
    expect(truncate("hello world", 8).length).toBe(8);
  });

  it("getInitials builds up to two initials", () => {
    expect(getInitials("Jane Doe")).toBe("JD");
    expect(getInitials("Ava")).toBe("AV");
    expect(getInitials("  ")).toBe("IS");
    expect(getInitials(null)).toBe("IS");
  });

  it("pluralize handles singular and plural", () => {
    expect(pluralize(1, "film")).toBe("1 film");
    expect(pluralize(2, "film")).toBe("2 films");
    expect(pluralize(0, "entry", "entries")).toBe("0 entries");
  });

  it("hostnameOf returns the host without www or an empty string", () => {
    expect(hostnameOf("https://www.vimeo.com/123")).toBe("vimeo.com");
    expect(hostnameOf("not a url")).toBe("");
    expect(hostnameOf(null)).toBe("");
  });

  it("formatDate and formatDateTime handle invalid input", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not-a-date")).toBe("—");
    expect(formatDate("2025-06-15T12:00:00Z")).toContain("2025");
    expect(formatDateTime("2025-06-15T12:00:00Z")).toContain("2025");
  });

  it("toIsoDuration produces a schema.org duration", () => {
    expect(toIsoDuration(14)).toBe("PT14M");
    expect(toIsoDuration(0)).toBe("PT1M");
  });
});

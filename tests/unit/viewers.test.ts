import { describe, expect, it } from "vitest";
import {
  VIEWER_DIRECTORY_PAGE_SIZE,
  VIEWER_SEARCH_MAX_LENGTH,
  isViewerAccountStatus,
  isViewerStatusFilter,
  parseViewerDirectoryParams,
  viewerDirectoryHref,
} from "@/lib/validation/viewers";

describe("viewer directory validation", () => {
  it("uses safe defaults for missing or invalid query parameters", () => {
    expect(parseViewerDirectoryParams({})).toEqual({
      search: "",
      status: "all",
      sort: "newest",
      page: 1,
    });

    expect(
      parseViewerDirectoryParams({
        q: ["first", "second"],
        status: "bogus",
        sort: "alphabetical",
        page: "0",
      }),
    ).toEqual({
      search: "first",
      status: "all",
      sort: "newest",
      page: 1,
    });

    expect(parseViewerDirectoryParams({ page: "999999" }).page).toBe(1);
    expect(parseViewerDirectoryParams({ page: "2.5" }).page).toBe(1);
    expect(parseViewerDirectoryParams({ page: "3" }).page).toBe(3);
  });

  it("keeps email punctuation while trimming and bounding search input", () => {
    expect(
      parseViewerDirectoryParams({
        q: "  alice+films@example.com  ",
        status: "active",
        sort: "oldest",
        page: "2",
      }),
    ).toEqual({
      search: "alice+films@example.com",
      status: "active",
      sort: "oldest",
      page: 2,
    });

    const long = parseViewerDirectoryParams({ q: "a".repeat(400) });
    expect(long.search).toHaveLength(VIEWER_SEARCH_MAX_LENGTH);

    const controlChars = parseViewerDirectoryParams({ q: "alice\u0000@example.com\n" });
    expect(controlChars.search).toBe("alice @example.com");
  });

  it("narrows account status and status filter types", () => {
    expect(isViewerAccountStatus("active")).toBe(true);
    expect(isViewerAccountStatus("unverified")).toBe(true);
    expect(isViewerAccountStatus("suspended")).toBe(true);
    expect(isViewerAccountStatus("all")).toBe(false);
    expect(isViewerAccountStatus(null)).toBe(false);

    expect(isViewerStatusFilter("all")).toBe(true);
    expect(isViewerStatusFilter("suspended")).toBe(true);
    expect(isViewerStatusFilter("deleted")).toBe(false);
  });

  it("builds directory links that preserve active filters", () => {
    const defaults = parseViewerDirectoryParams({});
    expect(viewerDirectoryHref(defaults, 1)).toBe("/admin/viewers");

    const filtered = parseViewerDirectoryParams({
      q: "alice@example.com",
      status: "suspended",
      sort: "oldest",
      page: "3",
    });
    const href = viewerDirectoryHref(filtered, 4);
    expect(href).toContain("q=alice%40example.com");
    expect(href).toContain("status=suspended");
    expect(href).toContain("sort=oldest");
    expect(href).toContain("page=4");
    expect(VIEWER_DIRECTORY_PAGE_SIZE).toBeGreaterThan(0);
  });
});

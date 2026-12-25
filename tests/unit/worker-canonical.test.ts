import { describe, expect, it } from "vitest";
import { canonicalProductionRedirect } from "../../worker/canonical";

describe("canonical production host redirects", () => {
  it("redirects www to HTTPS apex preserving path and query", () => {
    expect(canonicalProductionRedirect("https://www.indiesociety.online/support?x=1&y=2")).toBe(
      "https://indiesociety.online/support?x=1&y=2",
    );
  });

  it("upgrades plain HTTP apex to HTTPS", () => {
    expect(canonicalProductionRedirect("http://indiesociety.online/films")).toBe(
      "https://indiesociety.online/films",
    );
  });

  it("leaves canonical, staging, workers.dev and local hosts alone", () => {
    expect(canonicalProductionRedirect("https://indiesociety.online/")).toBeNull();
    expect(canonicalProductionRedirect("https://indie-society-staging.crazzycarter341.workers.dev/")).toBeNull();
    expect(canonicalProductionRedirect("https://indie-society.crazzycarter341.workers.dev/api/health")).toBeNull();
    expect(canonicalProductionRedirect("http://localhost:3000/")).toBeNull();
    expect(canonicalProductionRedirect("not a url")).toBeNull();
  });
});

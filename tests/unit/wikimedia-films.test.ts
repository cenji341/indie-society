import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface WikimediaFilm {
  key: string;
  title: string;
  slug: string;
  synopsis: string;
  release_year: number;
  runtime_minutes: number;
  runtime_seconds: number;
  viewing_url: string;
  video_source_url: string;
  original_source_url: string;
  license_name: string;
  license_url: string;
  required_attribution: string;
  credits: Array<{ person_name: string; credit_type: string }>;
  poster_source_url: string;
  evidence_notes: string;
  no_ai_evidence: string;
  ai_visual_use: string | null;
  still_sources: unknown[];
}

const dataFile = path.resolve(process.cwd(), "scripts", "data", "curated-films.json");
const wikimediaKeys = new Set(["hands", "travelling-light", "the-day-i-helped-save-the-world", "breakfast-at-the-bodega"]);
const wikimediaOrder = ["hands", "travelling-light", "the-day-i-helped-save-the-world", "breakfast-at-the-bodega"];
const allFilms = JSON.parse(fs.readFileSync(dataFile, "utf8")) as WikimediaFilm[];
const films = allFilms
  .filter((film) => wikimediaKeys.has(film.key))
  .sort((a, b) => wikimediaOrder.indexOf(a.key) - wikimediaOrder.indexOf(b.key));

describe("Wikimedia Commons film import records", () => {
  it("contains the four requested Wikimedia Commons films with unique slugs", () => {
    expect(films.map((film) => film.slug)).toEqual([
      "hands",
      "travelling-light",
      "the-day-i-helped-save-the-world",
      "breakfast-at-the-bodega",
    ]);
    expect(new Set(films.map((film) => film.slug)).size).toBe(films.length);
  });

  it("uses Wikimedia Commons WebM files for playback and records CC BY 3.0", () => {
    for (const film of films) {
      expect(film.original_source_url).toContain("commons.wikimedia.org/wiki/File:");
      expect(film.viewing_url).toBe(film.video_source_url);
      expect(film.viewing_url).toMatch(
        /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(transcoded\/)?[^\s]+\.webm$/,
      );
      expect(film.license_name).toBe("Creative Commons Attribution 3.0 Unported (CC BY 3.0)");
      expect(film.license_url).toBe("https://creativecommons.org/licenses/by/3.0/");
      expect(film.required_attribution.length).toBeGreaterThan(20);
    }
  });

  it("records accurate runtime, director credit, poster provenance and non-empty evidence", () => {
    for (const film of films) {
      expect(Math.abs(film.runtime_minutes * 60 - film.runtime_seconds)).toBeLessThanOrEqual(60);
      expect(film.credits.some((credit) => credit.credit_type === "director")).toBe(true);
      expect(film.synopsis.length).toBeGreaterThanOrEqual(20);
      expect(film.poster_source_url).toContain("commons.wikimedia.org/wiki/File:");
      expect(film.still_sources.length).toBeGreaterThan(0);
      expect(film.evidence_notes.length).toBeGreaterThan(100);
      expect(film.no_ai_evidence.length).toBeGreaterThan(100);
    }
  });

  it("verified films all record available human-created visual evidence", () => {
    const hands = films.find((film) => film.slug === "hands")!;
    expect(hands.ai_visual_use).toBeNull();
    expect(hands.no_ai_evidence).toContain("NOT VERIFIED");
    expect(hands.evidence_notes).toContain("UNRESOLVED");

    const verified = films.filter((film) => film.slug !== "hands");
    for (const film of verified) {
      expect(film.ai_visual_use).toBe("none");
      expect(film.no_ai_evidence.length).toBeGreaterThan(100);
    }
    const bodega = films.find((film) => film.slug === "breakfast-at-the-bodega")!;
    expect(bodega.no_ai_evidence).toContain("live-action");
    expect(bodega.evidence_notes).toContain("King of Hearts");
  });
});

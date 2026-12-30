import { describe, expect, it } from "vitest";
import { buildInventory, validPublicPath } from "../../scripts/media-inventory.mjs";

describe("public media inventory", () => {
  it("deduplicates public objects while retaining every database reference", () => {
    const result = buildInventory({
      films: [{ id: "film", poster_public_path: "film/poster.jpg" }],
      stills: [{ id: "still", film_id: "film", public_path: "film/still.png" }, { id: "draft-still", film_id: "draft", public_path: "draft/private.png" }],
      series: [{ id: "series", poster_public_path: "series/cover.webp", backdrop_public_path: "series/cover.webp" }],
      episodes: [{ id: "episode", series_id: "series", thumbnail_public_path: "series/cover.webp" }, { id: "draft", series_id: "draft", thumbnail_public_path: "draft/thumbnail.png" }],
      profiles: [{ id: "member", avatar_path: "member/avatar.jpg" }],
    });
    expect(result.objects).toHaveLength(4);
    expect(result.objects.find((object) => object.key === "series-media/series/cover.webp")?.references).toHaveLength(3);
    expect(result.objects.every((object) => !object.key.includes("draft/"))).toBe(true);
    expect(result.rejected).toHaveLength(0);
  });

  it("rejects unsafe paths, foreign avatar directories and non-images", () => {
    expect(validPublicPath("../submission-media/private.png")).toBe(false);
    expect(validPublicPath("https://example.org/image.jpg")).toBe(false);
    expect(validPublicPath("id/file.jpg?token=secret")).toBe(false);
    expect(validPublicPath("id/video.mp4")).toBe(false);
    expect(validPublicPath("id/avatar.webp")).toBe(true);
    const result = buildInventory({ films: [], stills: [], series: [], episodes: [], profiles: [{ id: "member", avatar_path: "someone/avatar.jpg" }] });
    expect(result.objects).toHaveLength(0);
    expect(result.rejected).toHaveLength(1);
  });
});

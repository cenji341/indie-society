import { describe, expect, it } from "vitest";
import {
  aspectRatiosMatch,
  findDuplicateUpload,
  formatResolution,
  minimumExpectedPlaybackHeight,
  orientationOf,
  parseResolutionHeight,
  selectHighestQualityStreams,
  selectHighestQualityVideoFormat,
  validateDownloadedVideo,
  validateProcessedYouTubeVideo,
  validateQualityRecordForPublish,
  validateYouTubePlaybackQuality,
  type SourceFormatCandidate,
  type VideoTechnicalSummary,
} from "@/lib/youtube/quality";

const source1080: VideoTechnicalSummary = {
  width: 1920,
  height: 1080,
  fps: 30,
  durationSeconds: 2025,
  hasVideo: true,
  hasAudio: true,
  videoCodec: "vp9",
  audioCodec: "aac",
  audioSampleRate: 44100,
  audioChannels: 2,
  sizeBytes: 562909257,
};

const source4k: VideoTechnicalSummary = {
  ...source1080,
  width: 3840,
  height: 2160,
  fps: 24,
  durationSeconds: 521,
};

const sourceVertical: VideoTechnicalSummary = {
  ...source1080,
  width: 480,
  height: 842,
  fps: 29.15,
  durationSeconds: 185,
};

describe("YouTube source quality selection", () => {
  it("selects the highest resolution/fps/bitrate stream instead of a low default", () => {
    const formats: SourceFormatCandidate[] = [
      { formatId: "134", width: 640, height: 360, fps: 30, tbr: 400, vcodec: "avc1", acodec: "none" },
      { formatId: "137", width: 1920, height: 1080, fps: 30, tbr: 2577, vcodec: "avc1", acodec: "none" },
      { formatId: "313", width: 3840, height: 2160, fps: 24, tbr: 6024, vcodec: "vp9", acodec: "none" },
      { formatId: "614", width: 1920, height: 1080, fps: 30, tbr: 7975, vcodec: "vp09", acodec: "none" },
      { formatId: "140", width: 0, height: 0, tbr: 129, vcodec: "none", acodec: "mp4a" },
    ];
    const best = selectHighestQualityVideoFormat(formats);
    expect(best?.formatId).toBe("313");
    const streams = selectHighestQualityStreams(formats);
    expect(streams.video?.formatId).toBe("313");
    expect(streams.audio?.formatId).toBe("140");
    expect(streams.maxWidth).toBe(3840);
    expect(streams.maxHeight).toBe(2160);
    expect(streams.maxFps).toBe(24);
  });

  it("prefers higher fps when resolution is equal and keeps vertical dimensions", () => {
    const formats: SourceFormatCandidate[] = [
      { formatId: "a", width: 480, height: 842, fps: 29, tbr: 700, vcodec: "vp9", acodec: "none" },
      { formatId: "b", width: 480, height: 842, fps: 60, tbr: 900, vcodec: "vp9", acodec: "none" },
    ];
    expect(selectHighestQualityVideoFormat(formats)?.formatId).toBe("b");
    expect(orientationOf(480, 842)).toBe("portrait");
    expect(orientationOf(1920, 1080)).toBe("landscape");
  });
});

describe("YouTube downloaded file verification", () => {
  it("accepts a matching high-quality download with audio", () => {
    expect(
      validateDownloadedVideo({
        source: source1080,
        downloaded: { ...source1080, sizeBytes: 562909257 },
        integrityOk: true,
        expectedOrientation: "landscape",
      }),
    ).toEqual([]);
  });

  it("rejects an unexpected resolution downgrade (the 360p regression)", () => {
    const errors = validateDownloadedVideo({
      source: source1080,
      downloaded: { ...source1080, width: 640, height: 360 },
      integrityOk: true,
      expectedOrientation: "landscape",
    });
    expect(errors.join(" ")).toMatch(/lower than the highest available source/i);
  });

  it("rejects 4K sources downloaded at 1080p", () => {
    const errors = validateDownloadedVideo({
      source: source4k,
      downloaded: { ...source4k, width: 1920, height: 1080 },
      integrityOk: true,
      expectedOrientation: "landscape",
    });
    expect(errors.join(" ")).toMatch(/3840x2160/);
  });

  it("rejects missing audio, corrupt/truncated files, wrong aspect ratio, duration and orientation", () => {
    const errors = validateDownloadedVideo({
      source: sourceVertical,
      downloaded: {
        ...sourceVertical,
        width: 1920,
        height: 1080,
        durationSeconds: 120,
        hasAudio: false,
      },
      integrityOk: false,
      expectedOrientation: "portrait",
    });
    const text = errors.join(" ");
    expect(text).toMatch(/integrity\/decode/i);
    expect(text).toMatch(/missing an audio stream/i);
    expect(text).toMatch(/aspect ratio/i);
    expect(text).toMatch(/duration/i);
    expect(text).toMatch(/orientation/i);
  });

  it("accepts vertical 480x842 source without stretching or cropping", () => {
    expect(
      validateDownloadedVideo({
        source: sourceVertical,
        downloaded: { ...sourceVertical },
        integrityOk: true,
        expectedOrientation: "portrait",
      }),
    ).toEqual([]);
    expect(aspectRatiosMatch(480, 842, 480, 842)).toBe(true);
    expect(aspectRatiosMatch(480, 842, 1920, 1080)).toBe(false);
  });
});

describe("YouTube processed metadata and playback verification", () => {
  const processedBase = {
    title: "CAECUS",
    description: "Description\nwith lines",
    privacyStatus: "private",
    uploadStatus: "processed",
    processingStatus: "succeeded",
    width: 3840,
    height: 2160,
    fps: 24,
    hasAudio: true,
    durationSeconds: 521,
    embeddable: true,
    madeForKids: false,
    license: "youtube",
  };

  it("accepts processed 4K video with matching metadata and audio", () => {
    expect(
      validateProcessedYouTubeVideo({
        expected: {
          title: "CAECUS",
          description: "Description\r\nwith lines",
          source: source4k,
          requirePrivate: true,
          madeForKids: false,
          license: "youtube",
        },
        processed: processedBase,
      }),
    ).toEqual([]);
  });

  it("rejects processing failures, missing audio, wrong resolution/fps/duration and made-for-kids errors", () => {
    const errors = validateProcessedYouTubeVideo({
      expected: {
        title: "CAECUS",
        description: "Description\nwith lines",
        source: source4k,
        requirePrivate: true,
        madeForKids: false,
        license: "youtube",
      },
      processed: {
        ...processedBase,
        processingStatus: "processing",
        uploadStatus: "uploaded",
        width: 1920,
        height: 1080,
        fps: 30,
        hasAudio: false,
        durationSeconds: 100,
        embeddable: false,
        madeForKids: true,
        rejectionReason: "copyright",
      },
    });
    const text = errors.join(" ");
    expect(text).toMatch(/rejection\/failure/i);
    expect(text).toMatch(/processing is not complete/i);
    expect(text).toMatch(/resolution/i);
    expect(text).toMatch(/frame rate/i);
    expect(text).toMatch(/no audio stream/i);
    expect(text).toMatch(/duration/i);
    expect(text).toMatch(/not embeddable/i);
    expect(text).toMatch(/made for children/i);
  });

  it("blocks publishing until YouTube offers the expected playback resolution", () => {
    expect(minimumExpectedPlaybackHeight(1080)).toBe(1078);
    expect(minimumExpectedPlaybackHeight(2160)).toBe(2158);
    expect(minimumExpectedPlaybackHeight(842)).toBe(840);
    expect(
      validateYouTubePlaybackQuality({ sourceHeight: 1080, sourceFps: 30, availableMaxHeight: 1080, availableMaxFps: 30 }),
    ).toEqual([]);
    expect(
      validateYouTubePlaybackQuality({ sourceHeight: 2160, sourceFps: 24, availableMaxHeight: 1080, availableMaxFps: 24 }).join(" "),
    ).toMatch(/refusing to publish/i);
    expect(
      validateYouTubePlaybackQuality({ sourceHeight: 1080, sourceFps: 30, availableMaxHeight: 360, availableMaxFps: 30 }).join(" "),
    ).toMatch(/360p/);
    expect(
      validateYouTubePlaybackQuality({ sourceHeight: 1080, sourceFps: 30, availableMaxHeight: 0 }).join(" "),
    ).toMatch(/did not return any playable/i);
  });

  it("validates recorded quality before publication", () => {
    expect(
      validateQualityRecordForPublish({
        sourceResolution: "1920x1080 @ 30fps",
        uploadedResolution: "1920x1080 @ 30fps",
        verifiedPlaybackResolution: "1920x1080 @ 30fps",
      }),
    ).toEqual([]);
    expect(parseResolutionHeight("1080p")).toBe(1080);
    expect(
      validateQualityRecordForPublish({
        sourceResolution: "1920x1080 @ 30fps",
        uploadedResolution: "1920x1080 @ 30fps",
        verifiedPlaybackResolution: "640x360 @ 30fps",
      }).join(" "),
    ).toMatch(/lower than required/i);
    expect(
      validateQualityRecordForPublish({
        sourceResolution: "3840x2160 @ 24fps",
        uploadedResolution: "1920x1080 @ 24fps",
        verifiedPlaybackResolution: "1920x1080 @ 24fps",
      }).join(" "),
    ).toMatch(/lower than source resolution/i);
    expect(
      validateQualityRecordForPublish({
        sourceResolution: null,
        uploadedResolution: null,
        verifiedPlaybackResolution: null,
      }).length,
    ).toBe(3);
  });
});

describe("YouTube duplicate upload prevention", () => {
  it("blocks a duplicate title on the official channel", () => {
    expect(
      findDuplicateUpload({
        candidateTitle: "CAECUS",
        channelVideos: [{ id: "existing123", title: "caecus", privacyStatus: "private" }],
        uploadRecords: [],
      }),
    ).toMatch(/already has a video with this title/i);
  });

  it("allows reusing the same verified video id", () => {
    expect(
      findDuplicateUpload({
        candidateTitle: "CAECUS",
        candidateVideoId: "existing123",
        channelVideos: [{ id: "existing123", title: "CAECUS", privacyStatus: "public" }],
        uploadRecords: [{ id: "upload-1", videoId: "existing123", status: "published", title: "CAECUS" }],
      }),
    ).toBeNull();
  });

  it("blocks a duplicate active upload record", () => {
    expect(
      findDuplicateUpload({
        candidateTitle: "TIME",
        channelVideos: [],
        uploadRecords: [{ id: "upload-2", videoId: null, status: "queued", title: "TIME" }],
      }),
    ).toMatch(/active Indie Society upload record/i);
  });

  it("formats resolutions consistently", () => {
    expect(formatResolution(1920, 1080, 30)).toBe("1920x1080 @ 30fps");
    expect(formatResolution(480, 842, 29.1519)).toBe("480x842 @ 29.15fps");
  });
});

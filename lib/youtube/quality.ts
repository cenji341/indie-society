/**
 * Reusable YouTube upload quality checks.
 *
 * These pure helpers back both the staff upload workflow and the local
 * pre-upload/playback verification scripts so future uploads cannot silently
 * regress to 360p/480p, drop audio, upload truncated files or publish before
 * YouTube has processed the expected resolution.
 */

export type VideoOrientation = "landscape" | "portrait" | "square";

export interface VideoTechnicalSummary {
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec?: string | null;
  audioCodec?: string | null;
  audioSampleRate?: number | null;
  audioChannels?: number | null;
  sizeBytes?: number | null;
}

export interface SourceFormatCandidate {
  formatId?: string | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  tbr?: number | null;
  vcodec?: string | null;
  acodec?: string | null;
  protocol?: string | null;
}

export interface SelectedSourceStreams {
  video: SourceFormatCandidate | null;
  audio: SourceFormatCandidate | null;
  maxWidth: number;
  maxHeight: number;
  maxFps: number;
}

export interface ProcessedYouTubeVideo {
  title: string;
  description: string;
  privacyStatus: string;
  uploadStatus: string;
  processingStatus?: string | null;
  rejectionReason?: string | null;
  failureReason?: string | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  hasAudio: boolean;
  durationSeconds?: number | null;
  embeddable?: boolean | null;
  madeForKids?: boolean | null;
  license?: string | null;
}

export interface DownloadVerificationInput {
  source: VideoTechnicalSummary;
  downloaded: VideoTechnicalSummary;
  integrityOk: boolean;
  expectedOrientation?: VideoOrientation;
}

export interface ProcessedVerificationInput {
  expected: {
    title: string;
    description: string;
    source: VideoTechnicalSummary;
    requirePrivate?: boolean;
    madeForKids?: boolean;
    license?: string | null;
  };
  processed: ProcessedYouTubeVideo;
}

export interface PlaybackVerificationInput {
  sourceHeight: number;
  sourceFps?: number | null;
  availableMaxHeight: number;
  availableMaxFps?: number | null;
}

export interface QualityRecordInput {
  sourceResolution: string | null | undefined;
  uploadedResolution: string | null | undefined;
  verifiedPlaybackResolution: string | null | undefined;
  sourceHeight?: number | null;
}

const VIDEO_BUCKET_HEIGHTS = [2160, 1440, 1080, 720, 480, 360, 240, 144] as const;

function positiveNumber(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

export function normalizeVideoText(value: string | null | undefined): string {
  return String(value ?? "").replace(/\r\n/g, "\n").trim();
}

export function isUsableVideoFormat(format: SourceFormatCandidate): boolean {
  return Boolean(
    format.vcodec &&
      format.vcodec !== "none" &&
      positiveNumber(format.width) > 0 &&
      positiveNumber(format.height) > 0,
  );
}

export function isUsableAudioFormat(format: SourceFormatCandidate): boolean {
  return Boolean(format.acodec && format.acodec !== "none");
}

function compareVideoFormats(a: SourceFormatCandidate, b: SourceFormatCandidate): number {
  const aPixels = positiveNumber(a.width) * positiveNumber(a.height);
  const bPixels = positiveNumber(b.width) * positiveNumber(b.height);
  if (aPixels !== bPixels) return bPixels - aPixels;
  const aFps = positiveNumber(a.fps);
  const bFps = positiveNumber(b.fps);
  if (aFps !== bFps) return bFps - aFps;
  return positiveNumber(b.tbr) - positiveNumber(a.tbr);
}

function compareAudioFormats(a: SourceFormatCandidate, b: SourceFormatCandidate): number {
  return positiveNumber(b.tbr) - positiveNumber(a.tbr);
}

/**
 * Picks the highest-resolution, highest-frame-rate, highest-bitrate available
 * source video stream. Never accepts a downloader default before comparing all
 * formats returned by the source extractor.
 */
export function selectHighestQualityVideoFormat(
  formats: SourceFormatCandidate[],
): SourceFormatCandidate | null {
  const videos = formats.filter(isUsableVideoFormat).sort(compareVideoFormats);
  return videos[0] ?? null;
}

/**
 * Selects the best video stream and best audio-only stream (when separate
 * audio is available) so callers can stream-copy merge without downscaling.
 */
export function selectHighestQualityStreams(formats: SourceFormatCandidate[]): SelectedSourceStreams {
  const video = selectHighestQualityVideoFormat(formats);
  const audioOnly = formats
    .filter((format) => isUsableAudioFormat(format) && (!format.vcodec || format.vcodec === "none"))
    .sort(compareAudioFormats);
  const muxedWithAudio = video && isUsableAudioFormat(video) ? video : null;
  const audio = audioOnly[0] ?? muxedWithAudio;
  return {
    video,
    audio,
    maxWidth: positiveNumber(video?.width),
    maxHeight: positiveNumber(video?.height),
    maxFps: positiveNumber(video?.fps),
  };
}

export function orientationOf(width: number, height: number): VideoOrientation {
  if (!positiveNumber(width) || !positiveNumber(height)) return "landscape";
  if (height > width) return "portrait";
  if (width > height) return "landscape";
  return "square";
}

export function aspectRatio(width: number, height: number): number {
  if (!positiveNumber(width) || !positiveNumber(height)) return 0;
  return width / height;
}

export function aspectRatiosMatch(
  aWidth: number,
  aHeight: number,
  bWidth: number,
  bHeight: number,
  tolerance = 0.02,
): boolean {
  const a = aspectRatio(aWidth, aHeight);
  const b = aspectRatio(bWidth, bHeight);
  if (!a || !b) return false;
  return Math.abs(a - b) <= tolerance;
}

export function formatResolution(width: number, height: number, fps?: number | null): string {
  const w = Math.round(positiveNumber(width));
  const h = Math.round(positiveNumber(height));
  const fpsValue = positiveNumber(fps);
  const fpsPart = fpsValue ? ` @ ${Math.round(fpsValue * 100) / 100}fps` : "";
  return `${w}x${h}${fpsPart}`;
}

export function formatStandardResolution(height: number): string {
  const h = Math.round(positiveNumber(height));
  if (!h) return "unknown";
  const exact = VIDEO_BUCKET_HEIGHTS.find((bucket) => h === bucket);
  return exact ? `${exact}p` : `${h}p`;
}

export function parseResolution(value: string | null | undefined): { width: number; height: number } | null {
  if (!value) return null;
  const match = /(\d{2,5})\s*[x×]\s*(\d{2,5})/i.exec(value);
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!positiveNumber(width) || !positiveNumber(height)) return null;
  return { width, height };
}

export function parseResolutionHeight(value: string | null | undefined): number | null {
  const parsed = parseResolution(value);
  if (parsed) return parsed.height;
  if (!value) return null;
  const label = /(?:^|\s)(\d{3,4})p(?:$|\s)/i.exec(value);
  if (label) {
    const height = Number(label[1]);
    return positiveNumber(height) || null;
  }
  return null;
}

/**
 * Minimum YouTube playback height required for a source resolution. HD/4K
 * sources require the matching YouTube rendition; unusual dimensions (such as
 * vertical 480x842) require at least the source height (within 2px rounding).
 */
export function minimumExpectedPlaybackHeight(sourceHeight: number): number {
  const source = Math.round(positiveNumber(sourceHeight));
  if (!source) return 0;
  // Allow at most 2px rounding while still rejecting any real downgrade
  // (for example 1080p -> 720p/480p/360p or 4K -> 1080p).
  return Math.max(1, source - 2);
}

export function durationsMatch(
  sourceSeconds: number,
  actualSeconds: number,
  toleranceSeconds?: number,
): boolean {
  const source = positiveNumber(sourceSeconds);
  const actual = positiveNumber(actualSeconds);
  if (!source || !actual) return false;
  const tolerance = toleranceSeconds ?? Math.max(2, source * 0.005);
  return Math.abs(source - actual) <= tolerance;
}

export function fpsMatch(expectedFps: number, actualFps: number, tolerance = 0.6): boolean {
  const expected = positiveNumber(expectedFps);
  const actual = positiveNumber(actualFps);
  if (!expected) return true;
  if (!actual) return false;
  return Math.abs(expected - actual) <= tolerance;
}

/**
 * Validates the local downloaded/merged file against the highest-quality
 * source metadata before any upload is allowed.
 */
export function validateDownloadedVideo(input: DownloadVerificationInput): string[] {
  const errors: string[] = [];
  const { source, downloaded } = input;
  if (!input.integrityOk) {
    errors.push("Downloaded file failed FFmpeg integrity/decode check (possible truncation or corrupt frames).");
  }
  if (!downloaded.hasVideo || positiveNumber(downloaded.width) <= 0 || positiveNumber(downloaded.height) <= 0) {
    errors.push("Downloaded file has no valid video stream.");
  }
  if (!downloaded.hasAudio) {
    errors.push("Downloaded file is missing an audio stream.");
  } else {
    if (downloaded.audioCodec === "none") errors.push("Downloaded file audio codec is missing.");
    if (downloaded.audioSampleRate !== null && downloaded.audioSampleRate !== undefined && downloaded.audioSampleRate <= 0) {
      errors.push("Downloaded file audio sample rate is invalid.");
    }
  }
  if (positiveNumber(downloaded.width) > 0 && positiveNumber(downloaded.height) > 0 && positiveNumber(source.width) > 0 && positiveNumber(source.height) > 0) {
    const isDowngrade = downloaded.width < source.width || downloaded.height < source.height;
    if (isDowngrade) {
      errors.push(
        `Downloaded resolution ${formatResolution(downloaded.width, downloaded.height)} is lower than the highest available source ${formatResolution(source.width, source.height)}.`,
      );
    } else if (downloaded.width !== source.width || downloaded.height !== source.height) {
      errors.push(
        `Downloaded resolution ${formatResolution(downloaded.width, downloaded.height)} does not match source ${formatResolution(source.width, source.height)}.`,
      );
    }
  }
  if (positiveNumber(source.fps) > 0 && !fpsMatch(source.fps, downloaded.fps)) {
    errors.push(`Downloaded frame rate ${downloaded.fps} does not match source ${source.fps}.`);
  }
  if (
    positiveNumber(source.width) > 0 &&
    positiveNumber(source.height) > 0 &&
    positiveNumber(downloaded.width) > 0 &&
    positiveNumber(downloaded.height) > 0 &&
    !aspectRatiosMatch(source.width, source.height, downloaded.width, downloaded.height)
  ) {
    errors.push(
      `Downloaded aspect ratio ${aspectRatio(downloaded.width, downloaded.height).toFixed(4)} does not match source ${aspectRatio(source.width, source.height).toFixed(4)}.`,
    );
  }
  if (input.expectedOrientation && orientationOf(downloaded.width, downloaded.height) !== input.expectedOrientation) {
    errors.push(
      `Downloaded orientation ${orientationOf(downloaded.width, downloaded.height)} does not match expected ${input.expectedOrientation}.`,
    );
  }
  if (positiveNumber(source.durationSeconds) > 0 && !durationsMatch(source.durationSeconds, downloaded.durationSeconds)) {
    errors.push(
      `Downloaded duration ${downloaded.durationSeconds}s does not match source ${source.durationSeconds}s (possible truncation).`,
    );
  }
  if (typeof downloaded.sizeBytes === "number" && downloaded.sizeBytes <= 0) {
    errors.push("Downloaded file is empty.");
  }
  return errors;
}

export function validateProcessedYouTubeVideo(input: ProcessedVerificationInput): string[] {
  const errors: string[] = [];
  const { expected, processed } = input;
  if (processed.rejectionReason || processed.failureReason) {
    errors.push(
      `YouTube reported a rejection/failure reason: ${processed.rejectionReason ?? processed.failureReason}.`,
    );
  }
  if (processed.processingStatus !== "succeeded") {
    errors.push(`YouTube processing is not complete (processingStatus=${processed.processingStatus ?? "unknown"}).`);
  }
  if (processed.uploadStatus !== "processed") {
    errors.push(`YouTube upload status is not processed (uploadStatus=${processed.uploadStatus}).`);
  }
  if (normalizeVideoText(processed.title) !== normalizeVideoText(expected.title)) {
    errors.push("Uploaded YouTube title does not match the verified metadata title.");
  }
  if (normalizeVideoText(processed.description) !== normalizeVideoText(expected.description)) {
    errors.push("Uploaded YouTube description does not match the verified metadata description.");
  }
  if (expected.requirePrivate && !["private", "unlisted"].includes(processed.privacyStatus)) {
    errors.push(`Uploaded video must remain private/unlisted before verification (currently ${processed.privacyStatus}).`);
  }
  if (
    processed.width !== expected.source.width ||
    processed.height !== expected.source.height
  ) {
    errors.push(
      `YouTube fileDetails resolution ${processed.width ?? "?"}x${processed.height ?? "?"} does not match source ${expected.source.width}x${expected.source.height}.`,
    );
  }
  if (
    positiveNumber(expected.source.fps) > 0 &&
    (processed.fps === null || processed.fps === undefined || !fpsMatch(expected.source.fps, processed.fps, 0.75))
  ) {
    errors.push(`YouTube fileDetails frame rate ${processed.fps ?? "unknown"} does not match source ${expected.source.fps}.`);
  }
  if (!processed.hasAudio) {
    errors.push("YouTube processed file has no audio stream.");
  }
  if (
    positiveNumber(expected.source.durationSeconds) > 0 &&
    !durationsMatch(expected.source.durationSeconds, processed.durationSeconds ?? 0, 2.5)
  ) {
    errors.push(
      `YouTube video duration ${processed.durationSeconds ?? "unknown"}s does not match source ${expected.source.durationSeconds}s.`,
    );
  }
  if (processed.embeddable === false) {
    errors.push("YouTube video is not embeddable (required for Indie Society playback).");
  }
  if (expected.madeForKids === false && processed.madeForKids === true) {
    errors.push("YouTube video was incorrectly marked as made for children.");
  }
  if (expected.license && processed.license && processed.license !== expected.license) {
    errors.push(`YouTube license "${processed.license}" does not match expected "${expected.license}".`);
  }
  return errors;
}

export function validateYouTubePlaybackQuality(input: PlaybackVerificationInput): string[] {
  const errors: string[] = [];
  const requiredHeight = minimumExpectedPlaybackHeight(input.sourceHeight);
  if (!positiveNumber(input.availableMaxHeight)) {
    errors.push("YouTube did not return any playable video formats yet.");
    return errors;
  }
  if (input.availableMaxHeight < requiredHeight) {
    errors.push(
      `YouTube playback maximum resolution is ${input.availableMaxHeight}p but source ${input.sourceHeight}p requires at least ${requiredHeight}p; refusing to publish.`,
    );
  }
  const sourceFps = positiveNumber(input.sourceFps);
  const availableMaxFps = positiveNumber(input.availableMaxFps);
  if (sourceFps > 0 && availableMaxFps > 0 && !fpsMatch(sourceFps, availableMaxFps, 1.5)) {
    errors.push(
      `YouTube playback frame rate ${input.availableMaxFps} does not match source ${input.sourceFps}.`,
    );
  }
  return errors;
}

/**
 * Publishing is blocked until the quality record contains source/uploaded
 * resolutions and a verified YouTube playback resolution that is not lower
 * than the source.
 */
export function validateQualityRecordForPublish(input: QualityRecordInput): string[] {
  const errors: string[] = [];
  const source = parseResolution(input.sourceResolution) ?? (positiveNumber(input.sourceHeight) ? { width: 0, height: input.sourceHeight as number } : null);
  const uploaded = parseResolution(input.uploadedResolution);
  const playbackHeight = parseResolutionHeight(input.verifiedPlaybackResolution);
  if (!input.sourceResolution || !source) errors.push("Source resolution is required before publishing.");
  if (!input.uploadedResolution || !uploaded) errors.push("Uploaded resolution is required before publishing.");
  if (!input.verifiedPlaybackResolution || !playbackHeight) {
    errors.push("Verified YouTube playback resolution is required before publishing.");
  }
  if (source && uploaded) {
    if (uploaded.height < source.height || (source.width > 0 && uploaded.width < source.width)) {
      errors.push(
        `Uploaded resolution ${input.uploadedResolution} is lower than source resolution ${input.sourceResolution}.`,
      );
    }
  }
  if (source && playbackHeight) {
    const required = minimumExpectedPlaybackHeight(source.height);
    if (playbackHeight < required) {
      errors.push(
        `Verified YouTube playback resolution ${input.verifiedPlaybackResolution} is lower than required ${required}p for source ${input.sourceResolution}.`,
      );
    }
  }
  return errors;
}

export function normalizeDuplicateTitle(title: string | null | undefined): string {
  return normalizeVideoText(title).replace(/\s+/g, " ").toLowerCase();
}

export interface DuplicateCandidateVideo {
  id: string;
  title: string | null | undefined;
  privacyStatus?: string | null;
}

export interface DuplicateUploadRecord {
  id: string;
  videoId?: string | null;
  title?: string | null;
  status?: string | null;
}

/**
 * Prevents duplicate uploads by matching the official channel and existing
 * Indie Society upload records. Returns a blocking message or null.
 */
export function findDuplicateUpload(input: {
  candidateTitle: string;
  candidateVideoId?: string | null;
  channelVideos: DuplicateCandidateVideo[];
  uploadRecords: DuplicateUploadRecord[];
}): string | null {
  const titleKey = normalizeDuplicateTitle(input.candidateTitle);
  const activeStatuses = new Set([
    "queued",
    "uploading",
    "private_uploaded",
    "ready_for_publication",
    "publishing",
    "published",
  ]);
  const channelMatch = input.channelVideos.find(
    (video) =>
      normalizeDuplicateTitle(video.title) === titleKey &&
      (!input.candidateVideoId || video.id !== input.candidateVideoId),
  );
  if (channelMatch) {
    return `Official channel already has a video with this title (video ${channelMatch.id}); review and reuse it instead of uploading a duplicate.`;
  }
  const recordMatch = input.uploadRecords.find(
    (record) =>
      record.status &&
      activeStatuses.has(record.status) &&
      (!input.candidateVideoId || record.videoId !== input.candidateVideoId),
  );
  if (recordMatch) {
    return `An active Indie Society upload record already exists (upload ${recordMatch.id}); reuse or resolve it instead of uploading a duplicate.`;
  }
  return null;
}

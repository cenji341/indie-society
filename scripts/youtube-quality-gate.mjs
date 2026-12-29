#!/usr/bin/env node
/**
 * Reusable YouTube upload quality gate.
 *
 * Checks the highest available source stream (via yt-dlp), verifies the local
 * downloaded/merged file with FFmpeg (resolution, frame rate, aspect ratio,
 * duration, audio stream, full decode integrity), and optionally verifies the
 * processed YouTube playback resolution before publication.
 *
 * Usage:
 *   node scripts/youtube-quality-gate.mjs \
 *     --file "C:\path\film.mp4" \
 *     --source-url "https://youtu.be/VIDEO_ID" \
 *     --playback-video-id "OFFICIAL_VIDEO_ID"
 *
 * Optional flags:
 *   --source-width 1920 --source-height 1080 --source-fps 30 --source-duration 2025
 *   --orientation landscape|portrait|square
 *   --ffmpeg <path> --yt-dlp <path> --json-out <path>
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";

function flag(args, name, fallback = null) {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  const value = args[index + 1];
  return value && !value.startsWith("--") ? value : fallback;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: options.timeout ?? 30 * 60 * 1000,
    ...options,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error ? String(result.error.message ?? result.error) : null,
  };
}

function resolveFfmpeg(explicit) {
  if (explicit) return explicit;
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  const probe = run("ffmpeg", ["-version"], { timeout: 10000 });
  if (probe.status === 0) return "ffmpeg";
  const py = run("python", ["-c", "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"], { timeout: 15000 });
  if (py.status === 0 && py.stdout.trim()) return py.stdout.trim();
  throw new Error("FFmpeg not found. Install FFmpeg or pass --ffmpeg <path> / set FFMPEG_PATH.");
}

function resolveYtDlp(explicit) {
  if (explicit) return { command: explicit, prefix: [] };
  if (process.env.YTDLP_PATH) return { command: process.env.YTDLP_PATH, prefix: [] };
  const direct = run("yt-dlp", ["--version"], { timeout: 10000 });
  if (direct.status === 0) return { command: "yt-dlp", prefix: [] };
  const py = run("python", ["-m", "yt_dlp", "--version"], { timeout: 15000 });
  if (py.status === 0) return { command: "python", prefix: ["-m", "yt_dlp"] };
  throw new Error("yt-dlp not found. Install yt-dlp or pass --yt-dlp <path> / set YTDLP_PATH.");
}

function extractInfo(ytdlp, url) {
  const result = run(ytdlp.command, [...ytdlp.prefix, "-J", "--skip-download", "--no-playlist", "--no-warnings", url]);
  if (result.status !== 0) throw new Error(`yt-dlp extraction failed: ${(result.stderr || result.stdout).slice(0, 800)}`);
  return JSON.parse(result.stdout);
}

function positive(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

function selectBestSource(info) {
  const formats = Array.isArray(info.formats) ? info.formats : [];
  const videos = formats
    .filter((f) => f.vcodec && f.vcodec !== "none" && positive(f.width) > 0 && positive(f.height) > 0)
    .sort((a, b) => {
      const pixels = positive(b.width) * positive(b.height) - positive(a.width) * positive(a.height);
      if (pixels !== 0) return pixels;
      const fps = positive(b.fps) - positive(a.fps);
      if (fps !== 0) return fps;
      return positive(b.tbr) - positive(a.tbr);
    });
  const audios = formats
    .filter((f) => f.acodec && f.acodec !== "none" && (!f.vcodec || f.vcodec === "none"))
    .sort((a, b) => positive(b.abr ?? b.tbr) - positive(a.abr ?? a.tbr));
  const video = videos[0] ?? null;
  const audio = audios[0] ?? (video && video.acodec && video.acodec !== "none" ? video : null);
  return { video, audio };
}

function parseFfmpegInfo(text) {
  const info = {};
  const duration = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?),\s*start:\s*([\d.-]+),\s*bitrate:\s*(\d+)\s*kb\/s/.exec(text);
  if (duration) {
    info.durationSeconds = Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]);
    info.startSeconds = Number(duration[4]);
    info.containerBitrateKbps = Number(duration[5]);
  }
  const videoLine = text.split(/\r?\n/).find((line) => line.includes("Stream #") && line.includes("Video:"));
  const audioLine = text.split(/\r?\n/).find((line) => line.includes("Stream #") && line.includes("Audio:"));
  if (videoLine) {
    const codec = /Video:\s*([A-Za-z0-9_.-]+)/.exec(videoLine);
    const res = /(\d{2,5})x(\d{2,5})/.exec(videoLine);
    const fps = /([\d.]+)\s*fps/.exec(videoLine);
    const bitrate = /(\d+)\s*kb\/s/.exec(videoLine);
    info.videoCodec = codec?.[1] ?? null;
    info.width = res ? Number(res[1]) : 0;
    info.height = res ? Number(res[2]) : 0;
    info.fps = fps ? Number(fps[1]) : 0;
    info.videoBitrateKbps = bitrate ? Number(bitrate[1]) : null;
  }
  if (audioLine) {
    const codec = /Audio:\s*([A-Za-z0-9_.-]+)/.exec(audioLine);
    const sampleRate = /(\d+)\s*Hz/.exec(audioLine);
    const channels = /(mono|stereo|[\d.]+\s*channels)/.exec(audioLine);
    const bitrate = /(\d+)\s*kb\/s/.exec(audioLine);
    info.audioCodec = codec?.[1] ?? null;
    info.audioSampleRate = sampleRate ? Number(sampleRate[1]) : null;
    info.audioChannels = channels ? (channels[1] === "mono" ? 1 : channels[1] === "stereo" ? 2 : Number.parseFloat(channels[1])) : null;
    info.audioBitrateKbps = bitrate ? Number(bitrate[1]) : null;
  }
  return info;
}

function main() {
  const args = process.argv.slice(2);
  const file = flag(args, "--file");
  if (!file) throw new Error("--file <path> is required");
  if (!fs.existsSync(file)) throw new Error(`File not found: ${file}`);
  const fileSize = fs.statSync(file).size;
  if (fileSize <= 0) throw new Error("File is empty");
  const ffmpeg = resolveFfmpeg(flag(args, "--ffmpeg"));
  const errors = [];
  const warnings = [];
  const result = { file, fileSizeBytes: fileSize, checks: {} };

  let sourceWidth = Number(flag(args, "--source-width", "0"));
  let sourceHeight = Number(flag(args, "--source-height", "0"));
  let sourceFps = Number(flag(args, "--source-fps", "0"));
  let sourceDuration = Number(flag(args, "--source-duration", "0"));
  const sourceUrl = flag(args, "--source-url");
  if (sourceUrl) {
    const ytdlp = resolveYtDlp(flag(args, "--yt-dlp"));
    const info = extractInfo(ytdlp, sourceUrl);
    const best = selectBestSource(info);
    if (!best.video) throw new Error("No usable video formats found for source URL");
    sourceWidth = positive(best.video.width);
    sourceHeight = positive(best.video.height);
    sourceFps = positive(best.video.fps);
    sourceDuration = positive(info.duration);
    result.source = {
      url: sourceUrl,
      title: info.title ?? null,
      uploader: info.uploader ?? null,
      durationSeconds: sourceDuration,
      highestResolution: `${sourceWidth}x${sourceHeight}`,
      fps: sourceFps,
      videoFormatId: best.video.format_id ?? null,
      videoCodec: best.video.vcodec ?? null,
      videoBitrateKbps: best.video.tbr ?? null,
      audioFormatId: best.audio?.format_id ?? null,
      audioCodec: best.audio?.acodec ?? null,
      audioBitrateKbps: best.audio?.abr ?? best.audio?.tbr ?? null,
      availableHeights: [...new Set((info.formats ?? []).filter((f) => f.vcodec && f.vcodec !== "none" && positive(f.height)).map((f) => f.height))].sort((a, b) => b - a),
    };
    if (Number(flag(args, "--source-width", "0")) && Number(flag(args, "--source-width")) !== sourceWidth) {
      errors.push(`Expected source width ${flag(args, "--source-width")} does not match highest available source ${sourceWidth}`);
    }
    if (Number(flag(args, "--source-height", "0")) && Number(flag(args, "--source-height")) !== sourceHeight) {
      errors.push(`Expected source height ${flag(args, "--source-height")} does not match highest available source ${sourceHeight}`);
    }
  }
  if (!sourceWidth || !sourceHeight) throw new Error("Provide --source-url or --source-width/--source-height");

  const probe = run(ffmpeg, ["-hide_banner", "-nostats", "-i", file], { timeout: 120000 });
  const parsed = parseFfmpegInfo(probe.stdout + "\n" + probe.stderr);
  result.local = parsed;
  if (!parsed.width || !parsed.height) errors.push("Could not detect local video resolution");
  if (!parsed.audioCodec) errors.push("Local file is missing an audio stream");
  if (parsed.width < sourceWidth || parsed.height < sourceHeight) {
    errors.push(`Local resolution ${parsed.width}x${parsed.height} is lower than highest available source ${sourceWidth}x${sourceHeight}`);
  } else if (parsed.width !== sourceWidth || parsed.height !== sourceHeight) {
    errors.push(`Local resolution ${parsed.width}x${parsed.height} does not match source ${sourceWidth}x${sourceHeight}`);
  }
  if (sourceFps && Math.abs((parsed.fps || 0) - sourceFps) > 0.6) {
    errors.push(`Local frame rate ${parsed.fps} does not match source ${sourceFps}`);
  }
  const localAspect = parsed.width && parsed.height ? parsed.width / parsed.height : 0;
  const sourceAspect = sourceWidth / sourceHeight;
  if (!localAspect || Math.abs(localAspect - sourceAspect) > 0.02) {
    errors.push(`Local aspect ratio ${localAspect.toFixed(4)} does not match source ${sourceAspect.toFixed(4)}`);
  }
  if (sourceDuration && Math.abs((parsed.durationSeconds || 0) - sourceDuration) > Math.max(2, sourceDuration * 0.005)) {
    errors.push(`Local duration ${parsed.durationSeconds}s does not match source ${sourceDuration}s (possible truncation)`);
  }
  const orientation = flag(args, "--orientation");
  if (orientation) {
    const actual = parsed.height > parsed.width ? "portrait" : parsed.width > parsed.height ? "landscape" : "square";
    const expected = orientation === "vertical" ? "portrait" : orientation;
    if (actual !== expected) errors.push(`Local orientation ${actual} does not match expected ${expected}`);
  }

  // Full decode integrity (raw outputs avoid null-muxer timestamp warnings on VFR sources).
  const videoDecode = run(ffmpeg, ["-v", "error", "-xerror", "-nostats", "-i", file, "-map", "0:v:0", "-f", "rawvideo", "-pix_fmt", "gray", "-y", process.platform === "win32" ? "NUL" : "/dev/null"]);
  const audioDecode = run(ffmpeg, ["-v", "error", "-xerror", "-nostats", "-i", file, "-map", "0:a:0", "-f", "s16le", "-y", process.platform === "win32" ? "NUL" : "/dev/null"]);
  result.checks.integrity = {
    videoDecodeExit: videoDecode.status,
    audioDecodeExit: audioDecode.status,
    stderr: (videoDecode.stderr + audioDecode.stderr).trim().slice(0, 1000),
  };
  if (videoDecode.status !== 0 || audioDecode.status !== 0 || (videoDecode.stderr + audioDecode.stderr).trim()) {
    errors.push("Full FFmpeg decode reported corrupt frames, missing audio or truncated data");
  }

  const playbackVideoId = flag(args, "--playback-video-id");
  if (playbackVideoId) {
    const ytdlp = resolveYtDlp(flag(args, "--yt-dlp"));
    const info = extractInfo(ytdlp, `https://www.youtube.com/watch?v=${playbackVideoId}`);
    const formats = Array.isArray(info.formats) ? info.formats : [];
    const videoFormats = formats.filter((f) => f.vcodec && f.vcodec !== "none" && positive(f.height) > 0);
    const maxHeight = Math.max(0, ...videoFormats.map((f) => positive(f.height)));
    const top = videoFormats.filter((f) => positive(f.height) === maxHeight);
    const maxFps = Math.max(0, ...top.map((f) => positive(f.fps)));
    result.playback = {
      videoId: playbackVideoId,
      title: info.title ?? null,
      maxHeight,
      maxFps,
      heights: [...new Set(videoFormats.map((f) => positive(f.height)).filter(Boolean))].sort((a, b) => b - a),
    };
    const requiredHeight = Math.max(1, sourceHeight - 2);
    if (maxHeight < requiredHeight) {
      errors.push(`YouTube playback maximum resolution ${maxHeight}p is lower than required ${requiredHeight}p (source ${sourceHeight}p)`);
    }
    if (sourceFps && maxFps && Math.abs(maxFps - sourceFps) > 1.5) {
      errors.push(`YouTube playback frame rate ${maxFps} does not match source ${sourceFps}`);
    }
  }

  result.errors = errors;
  result.warnings = warnings;
  result.status = errors.length === 0 ? "pass" : "fail";
  const jsonOut = flag(args, "--json-out");
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(result, null, 2), "utf8");
  console.log(JSON.stringify(result, null, 2));
  process.exit(errors.length === 0 ? 0 : 1);
}

try {
  main();
} catch (error) {
  console.error(`youtube-quality-gate: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

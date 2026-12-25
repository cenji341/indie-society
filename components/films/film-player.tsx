"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { toOptimizedImageSrc } from "@/lib/utils/images";
import { AlertTriangle, ExternalLink, Loader2, Play, RotateCcw } from "lucide-react";
import type { ViewingVideoEmbed } from "@/lib/validation/urls";
import { shouldResumeFrom } from "@/lib/validation/engagement";

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function trackEvent(
  payload: Record<string, unknown>,
  options: { beacon?: boolean } = {},
): void {
  if (typeof window === "undefined") return;
  if (["localhost", "127.0.0.1", "::1"].includes(window.location.hostname)) return;
  try {
    const body = JSON.stringify({ events: [payload] });
    if (options.beacon && typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/events", body)) {
      return;
    }
    void fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Analytics is best-effort and must never interrupt playback.
  }
}

type ProgressTarget = { filmId: string } | { episodeId: string };

function saveProgressBeacon(
  target: ProgressTarget,
  positionSeconds: number,
  durationSeconds: number,
  completed: boolean,
): void {
  if (typeof window === "undefined") return;
  try {
    const body = JSON.stringify({ ...target, positionSeconds, durationSeconds, completed });
    if (typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/progress", blob)) return;
    }
    void fetch("/api/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Best-effort only.
  }
}

/**
 * In-page film player.
 *  - YouTube / Vimeo: privacy-enhanced click-to-load iframe (nothing is
 *    requested from the provider until the viewer chooses to play).
 *  - Direct MP4 / WebM / OGV URL: native HTML5 <video> streaming straight from
 *    the filmmaker's chosen host, with loading/error handling, playback speed,
 *    keyboard shortcuts, duration display and resumable progress for signed-in
 *    viewers (progress is never stored for anonymous viewers).
 */
export function FilmPlayer({
  video,
  title,
  posterUrl,
  filmId,
  episodeId,
  nextHref,
  nextLabel,
  isAuthenticated = false,
  initialPositionSeconds = 0,
  initialCompleted = false,
}: {
  video: ViewingVideoEmbed;
  title: string;
  posterUrl: string | null;
  filmId?: string;
  episodeId?: string;
  nextHref?: string;
  nextLabel?: string;
  isAuthenticated?: boolean;
  initialPositionSeconds?: number;
  initialCompleted?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const [frameLoaded, setFrameLoaded] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const lastSavedRef = useRef<{ position: number; completed: boolean }>({ position: 0, completed: initialCompleted });
  const completedRef = useRef(initialCompleted);
  const startedRef = useRef(false);
  const errorTrackedRef = useRef(false);
  const initialPositionRef = useRef(initialPositionSeconds);

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rate, setRate] = useState(1);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [resume, setResume] = useState<number | null>(null);
  const [completedNotice, setCompletedNotice] = useState(false);

  const progressTarget: ProgressTarget | null = filmId
    ? { filmId }
    : episodeId
      ? { episodeId }
      : null;
  const progressKey = filmId ? `film:${filmId}` : episodeId ? `episode:${episodeId}` : null;

  const persist = useCallback(
    (positionSeconds: number, durationSeconds: number, completed: boolean, beacon = false) => {
      if (!isAuthenticated || !progressTarget) return;
      const roundedPosition = Math.max(0, Math.floor(positionSeconds));
      const roundedDuration = Math.max(0, Math.floor(durationSeconds));
      if (
        !beacon &&
        !completed &&
        Math.abs(roundedPosition - lastSavedRef.current.position) < 10 &&
        lastSavedRef.current.completed === completed
      ) {
        return;
      }
      lastSavedRef.current = { position: roundedPosition, completed };
      completedRef.current = completed;
      if (beacon) {
        saveProgressBeacon(progressTarget, roundedPosition, roundedDuration, completed);
      } else {
        void fetch("/api/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...progressTarget,
            positionSeconds: roundedPosition,
            durationSeconds: roundedDuration,
            completed,
          }),
          keepalive: true,
        }).catch(() => undefined);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAuthenticated, progressKey],
  );

  // Keep native playback rate in sync when React state changes.
  useEffect(() => {
    const el = videoRef.current;
    if (el) el.playbackRate = rate;
  }, [rate]);

  // Save progress when the tab is hidden/closed (beacon survives unload).
  useEffect(() => {
    if (!isAuthenticated || !progressKey) return;
    const flush = () => {
      const el = videoRef.current;
      if (!el || el.readyState < 1) return;
      const currentDuration = Number.isFinite(el.duration) ? el.duration : 0;
      persist(el.currentTime, currentDuration, completedRef.current, true);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [progressKey, isAuthenticated, persist]);

  if (video.kind === "file") {
    const handleLoadedMetadata = () => {
      const el = videoRef.current;
      if (!el) return;
      const d = Number.isFinite(el.duration) ? el.duration : 0;
      setDuration(d);
      setLoading(false);
      const resumeFrom = initialPositionRef.current;
      if (shouldResumeFrom(resumeFrom, d, initialCompleted)) {
        const safeTarget = Math.min(resumeFrom, Math.max(0, d - 2));
        el.currentTime = safeTarget;
        setPosition(safeTarget);
        setResume(Math.floor(safeTarget));
        lastSavedRef.current = { position: Math.floor(safeTarget), completed: false };
      }
    };

    const handlePlay = () => {
      setErrorMessage(null);
      setCompletedNotice(false);
      if (!startedRef.current) {
        startedRef.current = true;
        trackEvent({
          type: "playback_start",
          filmId: filmId ?? null,
          metadata: { provider: video.label },
        });
      }
      if (completedRef.current) {
        completedRef.current = false;
      }
      const el = videoRef.current;
      if (el && resume !== null && el.currentTime < 5) setResume(null);
    };

    const handlePause = () => {
      const el = videoRef.current;
      if (!el) return;
      const d = Number.isFinite(el.duration) ? el.duration : 0;
      if (completedRef.current) return;
      persist(el.currentTime, d, false, false);
    };

    const handleEnded = () => {
      if (completedRef.current) return;
      const el = videoRef.current;
      const d = el && Number.isFinite(el.duration) ? el.duration : 0;
      completedRef.current = true;
      setCompletedNotice(true);
      setResume(null);
      persist(d, d, true, false);
      trackEvent({
        type: "playback_complete",
        filmId: filmId ?? null,
        metadata: { provider: video.label, seconds: Math.floor(d) },
      });
    };

    const handleTimeUpdate = () => {
      const el = videoRef.current;
      if (!el) return;
      const t = el.currentTime;
      setPosition((prev) => (Math.floor(prev) === Math.floor(t) ? prev : t));
      const d = Number.isFinite(el.duration) ? el.duration : 0;
      if (d > 0 && t >= d - 1 && !completedRef.current) {
        // Some browsers do not fire `ended` reliably on network streams; treat
        // the final second as completion.
        handleEnded();
        return;
      }
      if (!el.paused && !completedRef.current) {
        persist(t, d, false, false);
      }
    };

    const handleError = () => {
      const el = videoRef.current;
      setLoading(false);
      const code = el?.error?.code;
      const message =
        code === 4
          ? "This video format or source is not supported by your browser. You can open the source file directly."
          : code === 3
            ? "The video could not be decoded. Try again or open the source file directly."
            : "The film could not be loaded from its source. Check your connection, then try again.";
      setErrorMessage(message);
      if (!errorTrackedRef.current) {
        errorTrackedRef.current = true;
        trackEvent({
          type: "playback_error",
          filmId: filmId ?? null,
          metadata: { provider: video.label, reason: `media_error_${code ?? "unknown"}` },
        });
      }
    };

    const retry = () => {
      const el = videoRef.current;
      if (!el) return;
      setErrorMessage(null);
      setLoading(true);
      errorTrackedRef.current = false;
      el.load();
      void el.play().catch(() => undefined);
    };

    const startOver = () => {
      const el = videoRef.current;
      if (!el) return;
      el.currentTime = 0;
      setPosition(0);
      setResume(null);
      completedRef.current = false;
      lastSavedRef.current = { position: 0, completed: false };
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement;
      if (target.tagName === "SELECT" || target.tagName === "INPUT" || target.tagName === "BUTTON" || target.tagName === "A") {
        return;
      }
      const el = videoRef.current;
      if (!el) return;
      const key = event.key.toLowerCase();
      if (key === "k" || key === " ") {
        event.preventDefault();
        if (el.paused) void el.play().catch(() => undefined);
        else el.pause();
      } else if (key === "arrowright") {
        event.preventDefault();
        el.currentTime = Math.min((el.duration || 0) - 0.5, el.currentTime + 5);
      } else if (key === "arrowleft") {
        event.preventDefault();
        el.currentTime = Math.max(0, el.currentTime - 5);
      } else if (key === "m") {
        event.preventDefault();
        el.muted = !el.muted;
      } else if (key === "f") {
        event.preventDefault();
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
        else if (el.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
      }
    };

    return (
      <div
        className="overflow-hidden rounded-md border border-border-subtle bg-black shadow-2xl"
        data-testid="film-player-file"
      >
        <div className="relative aspect-video w-full bg-black" onKeyDown={handleKeyDown}>
          <video
            ref={videoRef}
            controls
            preload="metadata"
            playsInline
            poster={posterUrl ?? undefined}
            className="h-full w-full bg-black"
            aria-label={`${title} — watch film`}
            onLoadedMetadata={handleLoadedMetadata}
            onCanPlay={() => setLoading(false)}
            onWaiting={() => setLoading(true)}
            onPlaying={() => {
              setLoading(false);
              setErrorMessage(null);
            }}
            onPlay={handlePlay}
            onPause={handlePause}
            onEnded={handleEnded}
            onTimeUpdate={handleTimeUpdate}
            onError={handleError}
            onSeeking={() => setLoading(true)}
            onSeeked={() => setLoading(false)}
          >
            <source src={video.url} />
            <p className="p-4 text-sm text-secondary">
              Your browser can&apos;t play this video here.{" "}
              <a href={video.url} target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-2">
                Open the video file
              </a>
              .
            </p>
          </video>

          {loading && !errorMessage ? (
            <div
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30"
              role="status"
              aria-live="polite"
            >
              <span className="flex items-center gap-2 rounded-full border border-white/15 bg-black/70 px-4 py-2 text-xs text-foreground shadow-xl">
                <Loader2 className="h-4 w-4 animate-spin text-accent-hover" aria-hidden="true" />
                Loading film…
              </span>
            </div>
          ) : null}

          {errorMessage ? (
            <div
              className="absolute inset-0 flex items-center justify-center bg-black/85 p-5 text-center"
              role="alert"
            >
              <div className="max-w-md space-y-3">
                <AlertTriangle className="mx-auto h-8 w-8 text-accent-hover" aria-hidden="true" />
                <p className="font-display text-xl text-foreground">Playback interrupted</p>
                <p className="text-sm leading-relaxed text-secondary">{errorMessage}</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={retry}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-accent-strong px-3.5 py-2 text-xs font-medium text-accent-ink transition-opacity hover:opacity-90"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Try again
                  </button>
                  <a
                    href={video.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1.5 rounded-sm border border-border px-3.5 py-2 text-xs text-foreground transition-colors hover:border-accent/50"
                  >
                    Open source file <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          ) : null}

          {resume !== null && !errorMessage ? (
            <div className="absolute bottom-16 left-3 right-3 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-accent/30 bg-background/95 px-3 py-2 text-xs text-foreground shadow-xl sm:left-4 sm:right-auto">
              <span>Resumed at {formatClock(resume)}</span>
              <button
                type="button"
                onClick={startOver}
                className="inline-flex items-center gap-1 rounded-xs border border-border px-2 py-1 text-[11px] text-secondary transition-colors hover:border-accent/50 hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" /> Start over
              </button>
            </div>
          ) : null}

          {completedNotice ? (
            <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2 rounded-sm border border-accent/30 bg-background/95 px-3 py-1.5 text-xs text-accent-hover shadow-xl">
              <span>Watched to the end</span>
              {nextHref ? (
                <Link href={nextHref} className="font-medium text-foreground underline underline-offset-2">
                  {nextLabel ?? "Next episode"}
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-card px-3 py-2.5 text-[11px] text-muted sm:px-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="tabular-nums text-secondary">
              {formatClock(position)} / {duration > 0 ? formatClock(duration) : "—"}
            </span>
            <label className="inline-flex items-center gap-1.5">
              <span className="sr-only sm:not-sr-only">Speed</span>
              <select
                aria-label="Playback speed"
                value={rate}
                onChange={(event) => setRate(Number(event.target.value))}
                className="h-7 rounded-xs border border-border bg-surface px-1.5 text-[11px] text-foreground outline-none focus-visible:ring-1 focus-visible:ring-accent/60"
              >
                {PLAYBACK_RATES.map((value) => (
                  <option key={value} value={value}>
                    {value}×
                  </option>
                ))}
              </select>
            </label>
            <span className="hidden sm:inline text-muted">
              Keys: K/space play · ←/→ seek · M mute · F fullscreen
            </span>
          </div>
          <a
            href={video.sourceUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex items-center gap-1 text-secondary underline-offset-4 hover:text-foreground hover:underline"
          >
            Open source file <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  const autoplayParams = video.provider === "vimeo" ? "autoplay=1&dnt=1" : "autoplay=1&rel=0";
  const playSrc = `${video.embedUrl}?${autoplayParams}`;

  const handleEmbedPlay = () => {
    trackEvent({
      type: "playback_start",
      filmId: filmId ?? null,
      metadata: { provider: video.label },
    });
    setFrameLoaded(false);
    setPlaying(true);
  };

  return (
    <div className="overflow-hidden rounded-md border border-border-subtle bg-black shadow-2xl" data-testid="film-player-embed">
      <div className="relative aspect-video w-full">
        {playing ? (
          <>
            {!frameLoaded ? (
              <div
                className="absolute inset-0 flex items-center justify-center bg-black"
                role="status"
                aria-live="polite"
              >
                <span className="flex items-center gap-2 text-xs text-secondary">
                  <Loader2 className="h-4 w-4 animate-spin text-accent-hover" aria-hidden="true" />
                  Loading {video.label} player…
                </span>
              </div>
            ) : null}
            <iframe
              src={playSrc}
              title={`${title} — watch film`}
              allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              onLoad={() => setFrameLoaded(true)}
              onError={() => {
                setFrameLoaded(true);
                trackEvent({
                  type: "playback_error",
                  filmId: filmId ?? null,
                  metadata: { provider: video.label, reason: "embed_load_error" },
                });
              }}
              className="absolute inset-0 h-full w-full border-0"
            />
          </>
        ) : (
          <button
            type="button"
            onClick={handleEmbedPlay}
            aria-label={`Play ${title} on this page`}
            className="group absolute inset-0 flex h-full w-full flex-col items-center justify-center gap-4 overflow-hidden text-center"
          >
            {posterUrl ? (
              <ResponsiveImage
                src={toOptimizedImageSrc(posterUrl) ?? posterUrl}
                alt=""
                fill
                sizes="(min-width: 1024px) 900px, 100vw"
                className="object-cover opacity-60 transition duration-500 group-hover:scale-[1.02] group-hover:opacity-70"
              />
            ) : (
              <span className="darkroom-grid absolute inset-0 opacity-30" aria-hidden="true" />
            )}
            <span
              className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/25"
              aria-hidden="true"
            />
            <span className="relative flex h-16 w-16 items-center justify-center rounded-full border border-accent/50 bg-accent-strong text-accent-ink shadow-2xl transition-transform duration-200 group-hover:scale-105 group-focus-visible:scale-105 sm:h-20 sm:w-20">
              <Play className="ml-0.5 h-7 w-7 fill-current sm:h-8 sm:w-8" aria-hidden="true" />
            </span>
            <span className="relative max-w-[90%]">
              <span className="block font-display text-xl leading-tight text-accent-ink sm:text-2xl">
                Watch the film
              </span>
              <span className="mt-1 block text-xs text-accent-ink/80">
                Plays here on Indie Society via {video.provider === "vimeo" ? "Vimeo" : "YouTube"}
              </span>
            </span>
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-card px-4 py-2.5 text-[11px] text-muted">
        <span>
          Embedded player · {video.label}
          {isAuthenticated ? " · Progress tracking is available for on-page direct video streams." : ""}
        </span>
        <a
          href={video.sourceUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex items-center gap-1 text-secondary underline-offset-4 hover:text-foreground hover:underline"
        >
          Open on {video.label} <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

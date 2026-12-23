"use client";

import { useState } from "react";
import Image from "next/image";
import { ExternalLink, Play } from "lucide-react";
import type { ViewingVideoEmbed } from "@/lib/validation/urls";

/**
 * In-page film player.
 *  - YouTube / Vimeo: privacy-enhanced click-to-load iframe (nothing is
 *    requested from the provider until the viewer chooses to play).
 *  - Direct MP4 / WebM / OGV URL: native HTML5 <video> streaming straight from
 *    the filmmaker's chosen host — no redirect to another site required.
 */
export function FilmPlayer({
  video,
  title,
  posterUrl,
}: {
  video: ViewingVideoEmbed;
  title: string;
  posterUrl: string | null;
}) {
  const [playing, setPlaying] = useState(false);

  if (video.kind === "file") {
    return (
      <div className="overflow-hidden rounded-md border border-border-subtle bg-black shadow-2xl">
        <video
          controls
          preload="metadata"
          playsInline
          poster={posterUrl ?? undefined}
          className="aspect-video w-full bg-black"
          aria-label={`${title} — watch film`}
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-card px-4 py-2.5 text-[11px] text-muted">
          <span>Plays here on Indie Society · {video.label}</span>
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

  return (
    <div className="overflow-hidden rounded-md border border-border-subtle bg-black shadow-2xl">
      <div className="relative aspect-video w-full">
        {playing ? (
          <iframe
            src={playSrc}
            title={`${title} — watch film`}
            allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            aria-label={`Play ${title} on this page`}
            className="group absolute inset-0 flex h-full w-full flex-col items-center justify-center gap-4 overflow-hidden text-center"
          >
            {posterUrl ? (
              <Image
                src={posterUrl}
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
        <span>Embedded player · {video.label}</span>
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

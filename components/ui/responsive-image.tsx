import type { CSSProperties } from "react";
import {
  MEDIA_DEFAULT_QUALITY,
  MEDIA_DEFAULT_WIDTH,
  buildMediaSrcSet,
  buildMediaVariantUrl,
  toOptimizedImageSrc,
} from "@/lib/utils/images";

export interface ResponsiveImageProps {
  src: string;
  alt: string;
  fill?: boolean;
  width?: number;
  height?: number;
  sizes?: string;
  priority?: boolean;
  loading?: "eager" | "lazy";
  draggable?: boolean;
  fetchPriority?: "high" | "low" | "auto";
  className?: string;
  style?: CSSProperties;
  onLoad?: () => void;
  onError?: () => void;
}

/**
 * Responsive `<img>` for public Supabase Storage images. Points at the
 * same-origin `/media/...` handler with a responsive srcset, width/quality
 * params, lazy loading and async decoding. Falls back to a plain `<img>` for
 * any non-Supabase source.
 */
export function ResponsiveImage({
  src,
  alt,
  fill = false,
  width,
  height,
  sizes,
  priority = false,
  loading,
  draggable,
  fetchPriority,
  className,
  style,
  onLoad,
  onError,
}: ResponsiveImageProps) {
  const base = toOptimizedImageSrc(src);
  if (!base) return null;
  const isMedia = base.startsWith("/media/");
  const finalSrc = isMedia
    ? buildMediaVariantUrl(base, Math.min(MEDIA_DEFAULT_WIDTH, MEDIA_DEFAULT_WIDTH), MEDIA_DEFAULT_QUALITY)
    : base;
  const srcSet = isMedia ? buildMediaSrcSet(base, MEDIA_DEFAULT_QUALITY) : undefined;
  const fillStyle: CSSProperties | undefined = fill
    ? { position: "absolute", inset: 0, width: "100%", height: "100%", ...style }
    : style;

  return (
    // eslint-disable-next-line @next/next/no-img-element -- responsive srcset served by the Cloudflare Images handler at /media
    <img
      src={finalSrc}
      srcSet={srcSet}
      sizes={srcSet ? (sizes ?? (fill ? "100vw" : undefined)) : undefined}
      alt={alt}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      loading={priority ? "eager" : (loading ?? "lazy")}
      fetchPriority={priority ? "high" : fetchPriority}
      decoding="async"
      draggable={draggable}
      className={className}
      style={fillStyle}
      onLoad={onLoad}
      onError={onError}
    />
  );
}

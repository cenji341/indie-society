import { ResponsiveImage } from "@/components/ui/responsive-image";
import { toOptimizedImageSrc } from "@/lib/utils/images";
import { cn } from "@/lib/utils/cn";

function initialsFor(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  if (words.length === 0) return "IS";
  return words.map((word) => word[0]?.toUpperCase() ?? "").join("");
}

/** Original typographic stand-in used when a film has no approved artwork yet. */
export function PosterPlaceholder({ title, className }: { title: string; className?: string }) {
  return (
    <div
      className={cn(
        "absolute inset-0 flex flex-col justify-between overflow-hidden bg-[#181816] p-3.5",
        className,
      )}
      aria-hidden="true"
    >
      <div className="darkroom-grid pointer-events-none absolute inset-0 opacity-50" />
      <div className="relative flex items-center justify-between text-[8px] uppercase tracking-[0.22em] text-muted">
        <span>Indie Society</span>
        <span className="accent-dot" />
      </div>
      <div className="relative">
        <div className="mb-2 h-px w-8 bg-accent/70" />
        <span className="font-display text-4xl italic leading-none text-secondary/60">
          {initialsFor(title)}
        </span>
      </div>
      <div className="relative">
        <p className="line-clamp-2 font-display text-[15px] leading-tight text-secondary">{title}</p>
        <p className="mt-1 text-[8px] uppercase tracking-[0.2em] text-muted">Artwork pending</p>
      </div>
    </div>
  );
}

export function FilmPoster({
  src,
  alt,
  title,
  priority = false,
  sizes = "(min-width: 1024px) 280px, (min-width: 640px) 30vw, 45vw",
  className,
  imageClassName,
}: {
  src: string | null;
  alt: string;
  title: string;
  priority?: boolean;
  sizes?: string;
  className?: string;
  imageClassName?: string;
}) {
  return (
    <div className={cn("poster-frame rounded-xs transition-colors duration-200 group-hover:border-accent/45", className)}>
      {src ? (
        <ResponsiveImage
          src={toOptimizedImageSrc(src) ?? src}
          alt={alt || `${title} poster`}
          fill
          sizes={sizes}
          priority={priority}
          className={cn("object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.035]", imageClassName)}
        />
      ) : (
        <PosterPlaceholder title={title} />
      )}
    </div>
  );
}

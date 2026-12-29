import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * Shared 404 content. Route groups that already wrap their pages in SiteShell
 * render this directly so the shell (and first-visit signup modal) mounts once.
 */
export function NotFoundContent() {
  return (
    <div className="container-page flex flex-1 flex-col items-center justify-center py-24 text-center">
      <p className="font-mono text-sm tracking-[0.3em] text-accent-hover">404</p>
      <h1 className="display-title mt-5 max-w-2xl text-[clamp(2.4rem,6vw,4.2rem)] text-foreground">
        This reel isn&apos;t in the archive.
      </h1>
      <p className="mt-4 max-w-md text-[15px] leading-relaxed text-secondary">
        The page you were looking for may have been moved, unpublished, or never existed. Private
        submissions and drafts are never publicly accessible.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button asChild size="lg">
          <Link href="/films">Browse the catalogue</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/">Return home</Link>
        </Button>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { FilmGrid } from "@/components/films/film-card";
import { SeriesGrid } from "@/components/series/series-card";
import { listPublishedFilms } from "@/lib/queries/films";
import { listPublishedSeries } from "@/lib/queries/series";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = {
  title: "Discover films and series",
  description: "Browse and search every published film and episodic series on Indie Society.",
  alternates: { canonical: "/browse" },
};

type BrowseType = "all" | "films" | "series";

export default async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80).trim() : "";
  const rawType = typeof sp.type === "string" ? sp.type : "all";
  const type: BrowseType = rawType === "films" || rawType === "series" ? rawType : "all";
  const [filmsResult, seriesResult] = await Promise.all([
    type === "series" ? Promise.resolve({ films: [], total: 0, page: 1, pageCount: 1 }) : listPublishedFilms({ q: q || undefined, perPage: 24 }),
    type === "films" ? Promise.resolve({ series: [], total: 0, page: 1, pageCount: 1 }) : listPublishedSeries({ q: q || undefined, perPage: 24 }),
  ]);
  const tabs: Array<{ key: BrowseType; label: string; href: string }> = [
    { key: "all", label: "All", href: `/browse?${new URLSearchParams({ ...(q ? { q } : {}), type: "all" }).toString()}` },
    { key: "films", label: "Films", href: `/browse?${new URLSearchParams({ ...(q ? { q } : {}), type: "films" }).toString()}` },
    { key: "series", label: "Series", href: `/browse?${new URLSearchParams({ ...(q ? { q } : {}), type: "series" }).toString()}` },
  ];
  const total = filmsResult.total + seriesResult.total;
  return (
    <div className="mx-auto w-full max-w-[1800px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-5">
        <p className="eyebrow">Full catalogue</p>
        <h1 className="mt-1 font-display text-[28px] leading-tight text-foreground sm:text-[34px]">Discover films &amp; series</h1>
        <p className="mt-1 text-sm text-secondary">
          {q ? `${total} ${total === 1 ? "result" : "results"} for “${q}” across published films, series and episodes.` : "Search and browse every published film and episodic series."}
        </p>
      </div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Catalogue type" className="flex gap-1">
          {tabs.map((tab) => (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={type === tab.key ? "page" : undefined}
              className={cn(
                "rounded-full border px-4 py-1.5 text-[13px] transition-colors",
                type === tab.key ? "border-accent/60 bg-accent/10 text-foreground" : "border-border text-secondary hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        <form action="/browse" method="get" role="search" className="flex w-full max-w-md gap-2">
          <label htmlFor="browse-search" className="sr-only">Search films, series and episodes</label>
          <input
            id="browse-search"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={80}
            placeholder="Search films, series, episodes, people..."
            className="h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground outline-none placeholder:text-muted focus-visible:border-accent/60"
          />
          {type !== "all" ? <input type="hidden" name="type" value={type} /> : null}
          <Button type="submit" size="sm">Search</Button>
        </form>
      </div>

      {total === 0 ? (
        <EmptyState
          className="py-12"
          title={q ? "No published titles match your search" : "No published titles yet"}
          description={q ? "Try a different title, episode, creator or genre, or clear the search." : "Published films and series appear here after human review and staff publication."}
          action={<Button asChild variant="secondary"><Link href="/browse">Clear search</Link></Button>}
        />
      ) : (
        <div className="space-y-10">
          {type !== "series" && filmsResult.films.length > 0 ? (
            <section aria-labelledby="browse-films-heading">
              <div className="mb-3 flex items-end justify-between gap-3">
                <h2 id="browse-films-heading" className="font-display text-2xl text-foreground">Films <span className="text-sm font-normal text-muted">({filmsResult.total})</span></h2>
                <Link href={`/films${q ? `?q=${encodeURIComponent(q)}` : ""}`} className="text-xs text-secondary hover:text-foreground">Film catalogue filters</Link>
              </div>
              <FilmGrid films={filmsResult.films} priorityCount={6} />
            </section>
          ) : null}
          {type !== "films" && seriesResult.series.length > 0 ? (
            <section aria-labelledby="browse-series-heading">
              <div className="mb-3 flex items-end justify-between gap-3">
                <h2 id="browse-series-heading" className="font-display text-2xl text-foreground">Series <span className="text-sm font-normal text-muted">({seriesResult.total})</span></h2>
                <Link href={`/series${q ? `?q=${encodeURIComponent(q)}` : ""}`} className="text-xs text-secondary hover:text-foreground">Series catalogue</Link>
              </div>
              <SeriesGrid series={seriesResult.series} priorityCount={6} />
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}

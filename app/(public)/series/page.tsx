import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { SeriesGrid } from "@/components/series/series-card";
import { listPublishedSeries, listSeriesGenres } from "@/lib/queries/series";
import { AnalyticsEvent } from "@/components/analytics/analytics";

export const metadata: Metadata = {
  title: "Independent series and shows",
  description: "Discover independent episodic series, seasons and episodes on Indie Society.",
  alternates: { canonical: "/series" },
};

export default async function SeriesCataloguePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80).trim() : "";
  const genre = typeof sp.genre === "string" ? sp.genre.trim() : "";
  const [result, genres] = await Promise.all([
    listPublishedSeries({ q: q || undefined, genre: genre || undefined }),
    listSeriesGenres(),
  ]);

  return (
    <div className="mx-auto w-full max-w-[1800px] px-4 py-6 sm:px-6 lg:px-8">
      {q ? (
        <AnalyticsEvent
          event={{ type: "search", path: "/series", metadata: { query_length: q.length, result_count: Math.min(result.total, 100000) } }}
          onceKey={`series-search:${q}`}
        />
      ) : null}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Episodic work</p>
          <h1 className="mt-1 font-display text-[28px] leading-tight text-foreground sm:text-[34px]">Independent series</h1>
          <p className="mt-1 text-sm text-secondary">
            {result.total === 0 ? "No published series yet" : `${result.total} published ${result.total === 1 ? "series" : "series"}`}
            {q ? ` for “${q}”` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant={genre ? "outline" : "secondary"} size="sm">
            <Link href={q ? `/series?q=${encodeURIComponent(q)}` : "/series"}>All genres</Link>
          </Button>
          {genres.map((item) => (
            <Button key={item.id} asChild variant={genre === item.slug ? "secondary" : "ghost"} size="sm">
              <Link href={`/series?${new URLSearchParams({ ...(q ? { q } : {}), genre: item.slug }).toString()}`}>{item.name}</Link>
            </Button>
          ))}
        </div>
      </div>

      <form action="/series" method="get" role="search" className="mb-6 flex max-w-xl gap-2">
        <label htmlFor="series-search" className="sr-only">Search series and episodes</label>
        <input
          id="series-search"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={80}
          placeholder="Search series, episodes, creators..."
          className="h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground outline-none placeholder:text-muted focus-visible:border-accent/60"
        />
        {genre ? <input type="hidden" name="genre" value={genre} /> : null}
        <Button type="submit">Search</Button>
      </form>

      {result.series.length > 0 ? (
        <SeriesGrid series={result.series} priorityCount={6} />
      ) : (
        <EmptyState
          className="py-12"
          title={q || genre ? "No series match those filters" : "No series have been published yet"}
          description={
            q || genre
              ? "Try a different title, episode, creator or genre."
              : "Creators can submit a film or a full episodic series from the submission wizard. Published series appear here after human moderation and explicit staff publication."
          }
          action={
            <div className="flex flex-col gap-2 sm:flex-row">
              {q || genre ? (
                <Button asChild variant="secondary"><Link href="/series">Clear filters</Link></Button>
              ) : null}
              <Button asChild><Link href="/submit?type=series">Submit a series</Link></Button>
            </div>
          }
        />
      )}
    </div>
  );
}

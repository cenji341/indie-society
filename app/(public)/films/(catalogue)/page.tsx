import { createPublicClient } from "@/lib/supabase/public";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { FilmGrid } from "@/components/films/film-card";
import { FilmFilters } from "@/components/films/film-filters";
import { Pagination } from "@/components/shared/pagination";
import {
  listGenres,
  listPublishedCountries,
  listPublishedFilms,
  listPublishedLanguages,
  listPublishedYears,
} from "@/lib/queries/films";
import { SeriesGrid } from "@/components/series/series-card";
import { listPublishedSeries } from "@/lib/queries/series";
import {
  buildFilmsHref,
  parseFilmSearchParams,
  type RawSearchParams,
} from "@/lib/validation/queries";
import { cn } from "@/lib/utils/cn";
import { pluralize } from "@/lib/utils/format";
import { AnalyticsEvent } from "@/components/analytics/analytics";

export const metadata: Metadata = {
  title: "Discover independent films",
  description:
    "Browse the Indie Society catalogue of independent films. Search by title, director, cast, synopsis, country or language, and filter by genre, release year and runtime.",
  alternates: { canonical: "/films" },
};

export default async function FilmsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const raw = await searchParams;
  const params = parseFilmSearchParams(raw);
  // Catalogue search strips underscores, which are valid in exact handles.
  const handle = typeof raw.q === "string" ? raw.q.trim().toLowerCase().replace(/^@/, "") : "";
  const [result, genres, years, countries, languages, match, seriesMatches] = await Promise.all([
    listPublishedFilms({ ...params }),
    listGenres(),
    listPublishedYears(),
    listPublishedCountries(),
    listPublishedLanguages(),
    handle && /^[a-z0-9_]{3,30}$/.test(handle)
      ? createPublicClient().from("profiles").select("username").eq("username", handle).maybeSingle()
      : null,
    params.q ? listPublishedSeries({ q: params.q, perPage: 6 }) : Promise.resolve({ series: [], total: 0, page: 1, pageCount: 1 }),
  ]);

  const outOfRange = result.total > 0 && result.films.length === 0 && params.page > result.pageCount;

  return (
    <div className="mx-auto w-full max-w-[1800px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      {params.q ? (
        <AnalyticsEvent
          event={{
            type: "search",
            path: "/films",
            metadata: { query_length: params.q.length, result_count: Math.min(result.total, 100000) },
          }}
          onceKey={`search:${params.q}:${params.page}`}
        />
      ) : null}
      {match?.data && (
        <Link href={`/members/${handle}`} className="mb-4 inline-block break-all py-2 text-sm underline underline-offset-4">
          View @{handle}’s profile
        </Link>
      )}
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div>
          <nav aria-label="Catalogue type" className="mb-2 flex gap-1 text-xs">
            <Link href={`/browse${params.q ? `?q=${encodeURIComponent(params.q)}` : ""}`} className="rounded-full border border-border px-3 py-1 text-secondary hover:text-foreground">All titles</Link>
            <Link href="/films" aria-current="page" className={cn("rounded-full border border-accent/60 bg-accent/10 px-3 py-1 text-foreground")}>Films</Link>
            <Link href={`/series${params.q ? `?q=${encodeURIComponent(params.q)}` : ""}`} className="rounded-full border border-border px-3 py-1 text-secondary hover:text-foreground">Series</Link>
          </nav>
          <h1 className="font-display text-[24px] leading-tight text-foreground sm:text-[28px]">
            Discover independent film
          </h1>
        </div>
        <p className="text-xs text-secondary" aria-live="polite">
          {result.total === 0
            ? "No published films found"
            : `Showing ${result.films.length} of ${pluralize(result.total, "film")}`}
          {params.q ? (
            <>
              {" "}
              for <span className="text-foreground">“{params.q}”</span>
            </>
          ) : null}
          {result.pageCount > 1 ? ` · Page ${result.page} of ${result.pageCount}` : null}
        </p>
      </div>

      <div className="space-y-4">
        <FilmFilters
          params={params}
          genres={genres}
          years={years}
          countries={countries}
          languages={languages}
        />

        {result.films.length > 0 ? (
          <>
            <FilmGrid films={result.films} priorityCount={6} />
            <Pagination
              page={result.page}
              pageCount={result.pageCount}
              hrefFor={(page) => buildFilmsHref(params, { page: page > 1 ? page : undefined })}
              className="pt-8"
            />
          </>
        ) : outOfRange ? (
          <EmptyState
            className="py-10"
            title="That page is past the end of the catalogue"
            description={`There ${result.total === 1 ? "is" : "are"} only ${pluralize(result.pageCount, "page")} of results for these filters.`}
            action={
              <Button asChild>
                <Link href={buildFilmsHref(params, { page: undefined })}>Back to the first page</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            className="py-10"
            title="No films match those filters"
            description="Try a different title, director, cast, genre, country or language — or clear the filters to browse the whole catalogue. New films appear as soon as they pass review."
            action={
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button asChild variant="secondary">
                  <Link href="/films">Clear all filters</Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link href="/submit">Submit your film</Link>
                </Button>
              </div>
            }
          />
        )}

        {params.q && seriesMatches.series.length > 0 ? (
          <section aria-labelledby="film-search-series-heading" className="border-t border-border-subtle pt-8">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="film-search-series-heading" className="font-display text-xl text-foreground">Series matching “{params.q}”</h2>
                <p className="mt-0.5 text-xs text-muted">Published series and episodes also match this search.</p>
              </div>
              <Button asChild variant="ghost" size="sm"><Link href={`/browse?q=${encodeURIComponent(params.q)}&type=series`}>Search all series results</Link></Button>
            </div>
            <SeriesGrid series={seriesMatches.series} />
          </section>
        ) : null}
      </div>
    </div>
  );
}

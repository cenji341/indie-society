import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { FilmGrid } from "@/components/films/film-card";
import { FilmFilters } from "@/components/films/film-filters";
import { Pagination } from "@/components/shared/pagination";
import { listGenres, listPublishedFilms, listPublishedYears } from "@/lib/queries/films";
import {
  buildFilmsHref,
  parseFilmSearchParams,
  type RawSearchParams,
} from "@/lib/validation/queries";
import { pluralize } from "@/lib/utils/format";

export const metadata: Metadata = {
  title: "Discover independent films",
  description:
    "Browse the Indie Society catalogue of independent films. Search by title or filmmaker, filter by genre, release year and runtime.",
  alternates: { canonical: "/films" },
};

export default async function FilmsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseFilmSearchParams(await searchParams);
  const [result, genres, years] = await Promise.all([
    listPublishedFilms({ ...params }),
    listGenres(),
    listPublishedYears(),
  ]);

  const outOfRange = result.total > 0 && result.films.length === 0 && params.page > result.pageCount;

  return (
    <div className="mx-auto w-full max-w-[1800px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="font-display text-[24px] leading-tight text-foreground sm:text-[28px]">
          Discover independent film
        </h1>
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
        <FilmFilters params={params} genres={genres} years={years} />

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
            description="Try a different title, filmmaker or genre — or clear the filters to browse the whole catalogue. New films appear as soon as they pass review."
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
      </div>
    </div>
  );
}

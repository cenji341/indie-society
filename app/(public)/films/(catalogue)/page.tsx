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
    <div className="container-page py-12 sm:py-16">
      <header className="max-w-3xl">
        <div className="mb-4 flex items-center gap-3">
          <span className="accent-dot" aria-hidden="true" />
          <span className="eyebrow">The catalogue</span>
        </div>
        <h1 className="display-title text-[clamp(2.4rem,5.5vw,4rem)] text-foreground">
          Discover independent film
        </h1>
        <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-secondary sm:text-base">
          Every film here has been reviewed and published by Indie Society moderators. Search by title or
          filmmaker, follow a genre, or narrow the catalogue by year and runtime.
        </p>
      </header>

      <div className="mt-9 space-y-6">
        <FilmFilters params={params} genres={genres} years={years} />

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm text-secondary" aria-live="polite">
            {result.total === 0
              ? "No published films found"
              : `Showing ${result.films.length} of ${pluralize(result.total, "film")}`}
            {params.q ? (
              <>
                {" "}
                for <span className="text-foreground">“{params.q}”</span>
              </>
            ) : null}
          </p>
          {result.pageCount > 1 ? (
            <p className="text-xs text-muted">
              Page {result.page} of {result.pageCount}
            </p>
          ) : null}
        </div>

        {result.films.length > 0 ? (
          <>
            <FilmGrid films={result.films} priorityCount={4} />
            <Pagination
              page={result.page}
              pageCount={result.pageCount}
              hrefFor={(page) => buildFilmsHref(params, { page: page > 1 ? page : undefined })}
              className="pt-10"
            />
          </>
        ) : outOfRange ? (
          <EmptyState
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
            title="No films match those filters"
            description="Try a different title, filmmaker or genre — or clear the filters to browse the whole catalogue. New films appear as soon as they pass review."
            action={
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button asChild variant="secondary">
                  <Link href="/films">Clear all filters</Link>
                </Button>
                <Button asChild>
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

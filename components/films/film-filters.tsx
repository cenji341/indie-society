import Link from "next/link";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/form-controls";
import type { Genre } from "@/types/domain";
import {
  buildFilmsHref,
  FILM_SORTS,
  FILM_SORT_LABELS,
  RUNTIME_BUCKETS,
  RUNTIME_BUCKET_LABELS,
  type FilmSearchParams,
} from "@/lib/validation/queries";
import { cn } from "@/lib/utils/cn";

export function FilmFilters({
  params,
  genres,
  years,
}: {
  params: FilmSearchParams;
  genres: Genre[];
  years: number[];
}) {
  const activeGenre = genres.find((genre) => genre.slug === params.genre);
  const hasFilters = Boolean(params.q || params.genre || params.year || params.runtime);

  const chips: Array<{ key: string; label: string; href: string }> = [];
  if (params.q) chips.push({ key: "q", label: `“${params.q}”`, href: buildFilmsHref(params, { q: undefined, page: undefined }) });
  if (activeGenre) chips.push({ key: "genre", label: activeGenre.name, href: buildFilmsHref(params, { genre: undefined, page: undefined }) });
  if (params.year) chips.push({ key: "year", label: String(params.year), href: buildFilmsHref(params, { year: undefined, page: undefined }) });
  if (params.runtime) chips.push({ key: "runtime", label: RUNTIME_BUCKET_LABELS[params.runtime], href: buildFilmsHref(params, { runtime: undefined, page: undefined }) });

  return (
    <div className="space-y-4">
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="navigation" aria-label="Filter by genre">
        <Link
          href={buildFilmsHref(params, { genre: undefined, page: undefined })}
          aria-current={!params.genre ? "true" : undefined}
          className={cn(
            "shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] transition-colors",
            !params.genre
              ? "border-accent/60 bg-accent/10 text-foreground"
              : "border-border text-secondary hover:border-secondary/60 hover:text-foreground",
          )}
        >
          All genres
        </Link>
        {genres.map((genre) => (
          <Link
            key={genre.id}
            href={buildFilmsHref(params, { genre: genre.slug, page: undefined })}
            aria-current={params.genre === genre.slug ? "true" : undefined}
            className={cn(
              "shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] transition-colors",
              params.genre === genre.slug
                ? "border-accent/60 bg-accent/10 text-foreground"
                : "border-border text-secondary hover:border-secondary/60 hover:text-foreground",
            )}
          >
            {genre.name}
          </Link>
        ))}
      </div>

      <form
        method="get"
        action="/films"
        role="search"
        className="rounded-md border border-border-subtle bg-card p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="relative min-w-0 lg:min-w-[240px] lg:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input
              type="search"
              name="q"
              defaultValue={params.q}
              placeholder="Search titles or filmmakers"
              aria-label="Search by title or filmmaker"
              className="pl-9"
              maxLength={80}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:flex lg:items-center">
            <NativeSelect name="genre" defaultValue={params.genre ?? ""} aria-label="Genre" className="lg:w-[140px]">
              <option value="">All genres</option>
              {genres.map((genre) => (
                <option key={genre.id} value={genre.slug}>
                  {genre.name}
                </option>
              ))}
            </NativeSelect>

            <NativeSelect name="year" defaultValue={params.year ? String(params.year) : ""} aria-label="Release year" className="lg:w-[118px]">
              <option value="">Any year</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </NativeSelect>

            <NativeSelect name="runtime" defaultValue={params.runtime ?? ""} aria-label="Runtime" className="lg:w-[150px]">
              <option value="">Any runtime</option>
              {RUNTIME_BUCKETS.map((bucket) => (
                <option key={bucket} value={bucket}>
                  {RUNTIME_BUCKET_LABELS[bucket]}
                </option>
              ))}
            </NativeSelect>

            <NativeSelect name="sort" defaultValue={params.sort} aria-label="Sort results" className="lg:w-[180px]">
              {FILM_SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {FILM_SORT_LABELS[sort]}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="flex items-center gap-2">
            <Button type="submit" size="md" className="flex-1 lg:flex-none">
              Apply filters
            </Button>
            {hasFilters ? (
              <Button asChild variant="ghost" size="md">
                <Link href="/films">Clear</Link>
              </Button>
            ) : null}
          </div>
        </div>

        {chips.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-4">
            <span className="text-xs text-muted">Active:</span>
            {chips.map((chip) => (
              <Link
                key={chip.key}
                href={chip.href}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-elevated px-2.5 py-1 text-xs text-foreground transition-colors hover:border-secondary/60"
                aria-label={`Remove filter ${chip.label}`}
              >
                {chip.label}
                <X className="h-3 w-3 text-muted" aria-hidden="true" />
              </Link>
            ))}
          </div>
        ) : null}
      </form>
    </div>
  );
}

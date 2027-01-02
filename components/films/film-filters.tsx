"use client";

import { useRef } from "react";
import Link from "next/link";
import { Search, SlidersHorizontal, X } from "lucide-react";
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

/**
 * Compact, poster-first catalogue controls. Genre chips are URL-driven links;
 * dropdowns auto-submit the GET form so filters persist in the URL. Keeps
 * accessible labels and an explicit Apply button for keyboard/no-JS use.
 */
export function FilmFilters({
  params,
  genres,
  years,
  countries = [],
  languages = [],
}: {
  params: FilmSearchParams;
  genres: Genre[];
  years: number[];
  countries?: string[];
  languages?: string[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const activeGenre = genres.find((genre) => genre.slug === params.genre);
  const hasFilters = Boolean(
    params.q || params.genre || params.country || params.language || params.year || params.runtime,
  );

  const chips: Array<{ key: string; label: string; href: string }> = [];
  if (params.q) chips.push({ key: "q", label: `“${params.q}”`, href: buildFilmsHref(params, { q: undefined, page: undefined }) });
  if (activeGenre) chips.push({ key: "genre", label: activeGenre.name, href: buildFilmsHref(params, { genre: undefined, page: undefined }) });
  if (params.country) chips.push({ key: "country", label: params.country, href: buildFilmsHref(params, { country: undefined, page: undefined }) });
  if (params.language) chips.push({ key: "language", label: params.language, href: buildFilmsHref(params, { language: undefined, page: undefined }) });
  if (params.year) chips.push({ key: "year", label: String(params.year), href: buildFilmsHref(params, { year: undefined, page: undefined }) });
  if (params.runtime) chips.push({ key: "runtime", label: RUNTIME_BUCKET_LABELS[params.runtime], href: buildFilmsHref(params, { runtime: undefined, page: undefined }) });

  const submitOnChange = () => formRef.current?.requestSubmit();

  return (
    <div className="space-y-3">
      <div
        className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:flex-wrap sm:px-0"
        role="navigation"
        aria-label="Filter by genre"
      >
        <Link
          href={buildFilmsHref(params, { genre: undefined, page: undefined })}
          aria-current={!params.genre ? "true" : undefined}
          className={cn(
            "shrink-0 rounded-full border px-3 py-1 text-xs transition-colors",
            !params.genre
              ? "border-accent/60 bg-accent/10 text-foreground"
              : "border-border-subtle text-secondary hover:border-accent/40 hover:text-foreground",
          )}
        >
          All
        </Link>
        {genres.map((genre) => (
          <Link
            key={genre.id}
            href={buildFilmsHref(params, { genre: genre.slug, page: undefined })}
            aria-current={params.genre === genre.slug ? "true" : undefined}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-xs transition-colors",
              params.genre === genre.slug
                ? "border-accent/60 bg-accent/10 text-foreground"
                : "border-border-subtle text-secondary hover:border-accent/40 hover:text-foreground",
            )}
          >
            {genre.name}
          </Link>
        ))}
      </div>

      <form ref={formRef} method="get" action="/films" role="search" className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <div className="relative col-span-2 min-w-0 basis-full sm:basis-[220px] lg:basis-[260px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input
            type="search"
            name="q"
            defaultValue={params.q}
            placeholder="Search titles, people, genres…"
            aria-label="Search films by title, director, cast, synopsis, country or language"
            className="h-11 pl-8 text-[13px] sm:h-9"
            maxLength={80}
          />
        </div>

        <NativeSelect
          name="genre"
          defaultValue={params.genre ?? ""}
          aria-label="Genre"
          onChange={submitOnChange}
          className="h-11 w-full min-w-0 text-[13px] sm:h-9 sm:w-auto sm:min-w-[112px]"
        >
          <option value="">All genres</option>
          {genres.map((genre) => (
            <option key={genre.id} value={genre.slug}>
              {genre.name}
            </option>
          ))}
        </NativeSelect>

        {countries.length > 0 ? (
          <NativeSelect
            name="country"
            defaultValue={params.country ?? ""}
            aria-label="Country"
            onChange={submitOnChange}
            className="h-11 w-full min-w-0 text-[13px] sm:h-9 sm:w-auto sm:min-w-[124px]"
          >
            <option value="">Any country</option>
            {countries.map((country) => (
              <option key={country} value={country}>
                {country}
              </option>
            ))}
          </NativeSelect>
        ) : null}

        {languages.length > 0 ? (
          <NativeSelect
            name="language"
            defaultValue={params.language ?? ""}
            aria-label="Language"
            onChange={submitOnChange}
            className="h-11 w-full min-w-0 text-[13px] sm:h-9 sm:w-auto sm:min-w-[124px]"
          >
            <option value="">Any language</option>
            {languages.map((language) => (
              <option key={language} value={language}>
                {language}
              </option>
            ))}
          </NativeSelect>
        ) : null}

        <NativeSelect
          name="year"
          defaultValue={params.year ? String(params.year) : ""}
          aria-label="Release year"
          onChange={submitOnChange}
          className="h-11 w-full min-w-0 text-[13px] sm:h-9 sm:w-auto sm:min-w-[104px]"
        >
          <option value="">Any year</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          name="runtime"
          defaultValue={params.runtime ?? ""}
          aria-label="Runtime"
          onChange={submitOnChange}
          className="h-11 w-full min-w-0 text-[13px] sm:h-9 sm:w-auto sm:min-w-[122px]"
        >
          <option value="">Any runtime</option>
          {RUNTIME_BUCKETS.map((bucket) => (
            <option key={bucket} value={bucket}>
              {RUNTIME_BUCKET_LABELS[bucket]}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          name="sort"
          defaultValue={params.sort}
          aria-label="Sort results"
          onChange={submitOnChange}
          className="h-11 w-full min-w-0 text-[13px] sm:h-9 sm:w-auto sm:min-w-[144px]"
        >
          {FILM_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {FILM_SORT_LABELS[sort]}
            </option>
          ))}
        </NativeSelect>

        <div className="col-span-2 flex items-center gap-1.5">
          <Button type="submit" size="sm" className="h-11 flex-1 px-3.5 sm:h-9 sm:flex-none">
            <SlidersHorizontal className="h-3.5 w-3.5 sm:hidden" aria-hidden="true" />
            <span>Apply filters</span>
          </Button>
          {hasFilters ? (
            <Button asChild variant="ghost" size="sm" className="h-9 px-2.5">
              <Link href="/films">Clear</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] uppercase tracking-[0.14em] text-muted">Active</span>
          {chips.map((chip) => (
            <Link
              key={chip.key}
              href={chip.href}
              className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-accent/10 px-2.5 py-0.5 text-xs text-foreground transition-colors hover:border-accent/60"
              aria-label={`Remove filter ${chip.label}`}
            >
              {chip.label}
              <X className="h-3 w-3 text-muted" aria-hidden="true" />
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

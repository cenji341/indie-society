import { Follow } from "@/components/shared/follow";
import { followStates } from "@/lib/queries/follows";
import type { Metadata } from "next";
import Link from "next/link";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { toOptimizedImageSrc } from "@/lib/utils/images";
import { ArrowUpRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { Input } from "@/components/ui/form-controls";
import { Pagination } from "@/components/shared/pagination";
import { listFilmmakers } from "@/lib/queries/filmmakers";
import { parseFilmmakerSearchParams, type RawSearchParams } from "@/lib/validation/queries";
import { publicStorageUrl } from "@/lib/utils/storage";
import { getInitials, pluralize, truncate } from "@/lib/utils/format";

export const metadata: Metadata = {
  title: "Filmmakers",
  description:
    "Meet the independent filmmakers of Indie Society — explore their profiles, biographies, films and series.",
  alternates: { canonical: "/filmmakers" },
};

export default async function FilmmakersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseFilmmakerSearchParams(await searchParams);
  const result = await listFilmmakers(params.q, params.page);
  const { viewerId, states, failed } = await followStates(result.filmmakers.map((entry) => entry.user_id));
  const outOfRange = result.total > 0 && result.filmmakers.length === 0 && params.page > result.pageCount;

  const pageHref = (page: number) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (page > 1) sp.set("page", String(page));
    const query = sp.toString();
    return query ? `/filmmakers?${query}` : "/filmmakers";
  };

  return (
    <div className="container-page py-12 sm:py-16">
      <header className="max-w-3xl">
        <div className="mb-4 flex items-center gap-3">
          <span className="accent-dot" aria-hidden="true" />
          <span className="eyebrow">The people behind the frames</span>
        </div>
        <h1 className="display-title text-[clamp(2.4rem,5.5vw,4rem)] text-foreground">Filmmakers</h1>
        <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-secondary sm:text-base">
          Independent directors, writers, producers and small teams who share their work on Indie Society.
          Every profile here belongs to an active filmmaker account.
        </p>
      </header>

      <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <form method="get" action="/filmmakers" role="search" className="flex w-full max-w-md gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input
              type="search"
              name="q"
              defaultValue={params.q}
              placeholder="Search by name or username"
              aria-label="Search filmmakers by name or username"
              className="pl-9"
              maxLength={80}
            />
          </div>
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
        <p className="text-sm text-secondary" aria-live="polite">
          {result.total === 0 ? "No filmmakers found" : pluralize(result.total, "filmmaker")}
          {params.q ? (
            <>
              {" "}
              for <span className="text-foreground">“{params.q}”</span>
            </>
          ) : null}
        </p>
      </div>

      <div className="mt-8">
        {result.filmmakers.length > 0 ? (
          <>
            <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {result.filmmakers.map((filmmaker) => {
                if (!failed && !states.has(filmmaker.user_id)) return null;
                const avatar = publicStorageUrl("avatars", filmmaker.avatar_path);
                return (
                  <li key={filmmaker.user_id} className="min-w-0">
                    <article className="group flex h-full min-w-0 flex-col rounded-md border border-border-subtle bg-card p-5 transition-colors hover:border-accent/40 sm:p-6">
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          {avatar ? (
                            <ResponsiveImage
                              src={toOptimizedImageSrc(avatar) ?? avatar}
                              alt=""
                              width={48}
                              height={48}
                              className="h-12 w-12 shrink-0 rounded-full border border-border object-cover sm:h-14 sm:w-14"
                            />
                          ) : (
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-elevated font-display text-lg text-secondary sm:h-14 sm:w-14">
                              {getInitials(filmmaker.professional_name)}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <h2 className="truncate font-display text-[19px] leading-tight text-foreground transition-colors group-hover:text-accent-hover sm:text-xl">
                              <Link href={`/filmmakers/${filmmaker.username}`} className="focus-visible:outline-offset-4">
                                {filmmaker.professional_name}
                              </Link>
                            </h2>
                            <p className="truncate text-xs text-muted">
                              @{filmmaker.username}
                              {filmmaker.public_location ? ` · ${filmmaker.public_location}` : ""}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 whitespace-nowrap rounded-xs border border-border bg-surface px-2 py-0.5 text-[11px] text-secondary">
                          {filmmaker.publishedCount > 0 || filmmaker.publishedSeriesCount === 0 ? `${filmmaker.publishedCount} ${filmmaker.publishedCount === 1 ? "film" : "films"}` : null}
                          {filmmaker.publishedCount > 0 && filmmaker.publishedSeriesCount > 0 ? " · " : null}
                          {filmmaker.publishedSeriesCount > 0 ? `${filmmaker.publishedSeriesCount} series` : null}
                        </span>
                      </div>
                      <p className="mt-4 line-clamp-3 flex-1 text-sm leading-relaxed text-secondary">
                        {truncate(filmmaker.biography, 220)}
                      </p>
                      <Button asChild variant="ghost" size="sm" className="mt-4 self-start px-0 text-foreground">
                        <Link href={`/filmmakers/${filmmaker.username}`}>
                          View profile <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </Button>
                      <div className="mt-2">
                        <Follow username={filmmaker.username} viewerId={viewerId} state={states.get(filmmaker.user_id)} returnTo={pageHref(params.page)} />
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
            <Pagination page={result.page} pageCount={result.pageCount} hrefFor={pageHref} className="pt-10" />
          </>
        ) : outOfRange ? (
          <EmptyState
            title="That page is past the end of the directory"
            description="There are no more filmmaker profiles on this page."
            action={
              <Button asChild>
                <Link href={pageHref(1)}>Back to the first page</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            title={params.q ? "No filmmakers match that search" : "The director's chair is open"}
            description={
              params.q
                ? "Try a different name or username, or clear the search to browse everyone."
                : "Filmmaker profiles appear here as soon as members activate them. If you make films, you can set up your profile in a couple of minutes."
            }
            action={
              <div className="flex flex-col gap-3 sm:flex-row">
                {params.q ? (
                  <Button asChild variant="secondary">
                    <Link href="/filmmakers">Clear search</Link>
                  </Button>
                ) : null}
                <Button asChild>
                  <Link href="/dashboard/filmmaker">Activate a filmmaker profile</Link>
                </Button>
              </div>
            }
          />
        )}
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/misc";
import { Input, Label, NativeSelect } from "@/components/ui/form-controls";
import { Pagination } from "@/components/shared/pagination";
import { CopyUsernameButton } from "@/components/admin/viewer-actions";
import { ViewerStatusBadge } from "@/components/admin/viewer-status-badge";
import { requireAdmin } from "@/lib/auth/session";
import { listViewers } from "@/lib/queries/viewers";
import {
  VIEWER_SORT_LABELS,
  VIEWER_SORTS,
  VIEWER_STATUS_FILTERS,
  VIEWER_STATUS_LABELS,
  parseViewerDirectoryParams,
  viewerDirectoryHref,
} from "@/lib/validation/viewers";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatDate, formatDateTime, getInitials } from "@/lib/utils/format";
import type { RawSearchParams } from "@/lib/validation/queries";

export const metadata: Metadata = { title: "Viewers" };

export default async function AdminViewersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseViewerDirectoryParams(await searchParams);
  const result = await listViewers(params);
  const pageCount = Math.max(1, Math.ceil(result.total / result.pageSize));
  const rangeStart = result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1;
  const rangeEnd = Math.min(result.total, result.page * result.pageSize);
  const hasFilters = params.search !== "" || params.status !== "all" || params.sort !== "newest";
  const formKey = `${params.search}|${params.status}|${params.sort}|${params.page}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl text-foreground">Viewers</h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-secondary">
            Ordinary registered accounts: role <span className="text-foreground">member</span> with no
            filmmaker profile and no staff access. Filmmakers, moderators, administrators and multi-role
            accounts are excluded automatically. Email addresses and sign-in status come from Supabase Auth
            and are visible to administrators only.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/users">Users &amp; roles</Link>
        </Button>
      </div>

      <Card className="p-4 sm:p-5">
        <form
          key={formKey}
          method="get"
          action="/admin/viewers"
          className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_205px_auto] md:items-end"
        >
          <div className="space-y-1.5">
            <Label htmlFor="viewer-search">Search viewers</Label>
            <Input
              id="viewer-search"
              name="q"
              type="search"
              defaultValue={params.search}
              placeholder="Username, display name or email"
              maxLength={100}
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="viewer-status">Account status</Label>
            <NativeSelect id="viewer-status" name="status" defaultValue={params.status}>
              {VIEWER_STATUS_FILTERS.map((value) => (
                <option key={value} value={value}>
                  {VIEWER_STATUS_LABELS[value]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="viewer-sort">Sort</Label>
            <NativeSelect id="viewer-sort" name="sort" defaultValue={params.sort}>
              {VIEWER_SORTS.map((value) => (
                <option key={value} value={value}>
                  {VIEWER_SORT_LABELS[value]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" size="md" className="h-10 px-4">
              <Search className="h-4 w-4" aria-hidden="true" />
              Search
            </Button>
            {hasFilters ? (
              <Button asChild variant="ghost" size="md" className="h-10 px-3">
                <Link href="/admin/viewers">Clear</Link>
              </Button>
            ) : null}
          </div>
        </form>
      </Card>

      {result.items.length === 0 ? (
        result.total > 0 ? (
          <EmptyState
            title="No viewers on this page"
            description="This page is past the last matching viewer record."
            action={
              <Button asChild size="sm">
                <Link href={viewerDirectoryHref(params, 1)}>Back to page 1</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            title={hasFilters ? "No viewers match those filters" : "No viewers yet"}
            description={
              hasFilters
                ? "Try a different username, display name, email address or account status."
                : "Registered accounts without staff or filmmaker access will appear here automatically."
            }
            action={
              hasFilters ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/viewers">Clear filters</Link>
                </Button>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-secondary">
            <p>
              Showing <span className="text-foreground">{rangeStart}–{rangeEnd}</span> of{" "}
              <span className="text-foreground">{result.total}</span>{" "}
              {result.total === 1 ? "viewer" : "viewers"}
              {hasFilters ? " matching filters" : ""}.
            </p>
            <p className="text-xs text-muted">
              Page {result.page} of {pageCount}
            </p>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1060px] text-left text-sm">
                <thead className="border-b border-border-subtle bg-surface/60 text-[11px] uppercase tracking-[0.14em] text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">Avatar</th>
                    <th scope="col" className="px-4 py-3 font-medium">Display name</th>
                    <th scope="col" className="px-4 py-3 font-medium">Username</th>
                    <th scope="col" className="px-4 py-3 font-medium">Email</th>
                    <th scope="col" className="px-4 py-3 font-medium">Joined</th>
                    <th scope="col" className="px-4 py-3 font-medium">Status</th>
                    <th scope="col" className="px-4 py-3 font-medium">Last sign-in</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {result.items.map((viewer) => {
                    const avatar = publicStorageUrl("avatars", viewer.avatar_path);
                    const detailHref = `/admin/viewers/${viewer.id}`;
                    return (
                      <tr key={viewer.id} className="align-middle">
                        <td className="px-4 py-3.5">
                          {avatar ? (
                            <Image
                              src={avatar}
                              alt=""
                              width={36}
                              height={36}
                              sizes="36px"
                              className="h-9 w-9 rounded-full border border-border object-cover"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-elevated font-display text-xs text-secondary"
                            >
                              {getInitials(viewer.display_name)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <Link
                            href={detailHref}
                            className="font-medium text-foreground underline-offset-4 hover:text-accent-hover hover:underline"
                          >
                            {viewer.display_name}
                          </Link>
                        </td>
                        <td className="px-4 py-3.5 text-secondary">@{viewer.username}</td>
                        <td className="px-4 py-3.5 text-secondary">
                          <span className="break-all">{viewer.email ?? "Unavailable"}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-secondary">
                          {formatDate(viewer.created_at)}
                        </td>
                        <td className="px-4 py-3.5">
                          <ViewerStatusBadge status={viewer.account_status} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-secondary">
                          {viewer.last_sign_in_at ? formatDateTime(viewer.last_sign_in_at) : "Never"}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button asChild size="sm" variant="secondary">
                              <Link href={detailHref}>View</Link>
                            </Button>
                            <CopyUsernameButton username={viewer.username} />
                            <Link
                              href={`/members/${viewer.username}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open public profile for ${viewer.username}`}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-border text-secondary transition-colors hover:border-secondary/60 hover:text-foreground"
                            >
                              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <p className="text-xs leading-relaxed text-muted">
            Last active time is not continuously tracked by the platform; the timestamp shown is Supabase
            Auth&apos;s last successful sign-in (or &ldquo;Never&rdquo;). No watch-history or browsing
            surveillance is derived here.
          </p>

          <Pagination
            page={result.page}
            pageCount={pageCount}
            hrefFor={(page) => viewerDirectoryHref(params, page)}
            className="pt-1"
          />
        </>
      )}
    </div>
  );
}

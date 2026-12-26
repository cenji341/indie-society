import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import { PosterPlaceholder } from "@/components/films/film-poster";
import { FeaturedControls, PublicationControls } from "@/components/moderation/moderation-controls";
import { requireStaff } from "@/lib/auth/session";
import { listAdminApprovedFilms } from "@/lib/queries/admin";
import { canAdminister } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Films & featured" };

export default async function AdminFilmsPage() {
  const { profile } = await requireStaff();
  const isAdmin = canAdminister(profile.role);
  const films = await listAdminApprovedFilms();

  const supabase = await createClient();
  const privatePaths = films.filter((film) => !film.poster_public_path && film.poster_path).map((film) => film.poster_path as string);
  const signedMap: Record<string, string> = {};
  if (privatePaths.length > 0) {
    const { data } = await supabase.storage.from("submission-media").createSignedUrls([...new Set(privatePaths)], 3600);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) signedMap[item.path] = item.signedUrl;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl text-foreground">Approved films</h2>
          <p className="mt-1 text-sm text-secondary">
            Publish approved films to the public catalogue, unpublish them, and — for administrators — manage
            featured selections and their order.
          </p>
        </div>
        <p className="text-xs text-muted">Approval alone never makes a film public.</p>
      </div>

      {films.length === 0 ? (
        <EmptyState
          title="No approved films yet"
          description="Approve a submission in the queue and it will appear here, ready to publish."
          action={
            <Link href="/admin/submissions?status=pending_review" className="text-sm text-foreground underline underline-offset-4">
              Open the moderation queue
            </Link>
          }
        />
      ) : (
        <ul className="space-y-4">
          {films.map((film) => {
            const posterUrl = film.poster_public_path
              ? publicStorageUrl("film-posters", film.poster_public_path)
              : film.poster_path
                ? signedMap[film.poster_path] ?? null
                : null;
            const published = film.publication_status === "published";
            return (
              <li key={film.id}>
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-col gap-5 sm:flex-row">
                    <Link
                      href={`/admin/submissions/${film.id}`}
                      className="relative block h-[120px] w-[80px] shrink-0 overflow-hidden rounded-xs border border-border-subtle"
                      aria-label={`Open ${film.title} in the review view`}
                    >
                      {posterUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={posterUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <PosterPlaceholder title={film.title} />
                      )}
                    </Link>

                    <div className="min-w-0 flex-1 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-display text-xl leading-tight text-foreground">
                            <Link href={`/admin/submissions/${film.id}`} className="underline-offset-4 hover:text-accent-hover hover:underline">
                              {film.title}
                            </Link>
                          </h3>
                          <p className="mt-1 text-xs text-muted">
                            @{film.owner_username || "unknown"} · Approved film · Updated {formatDateTime(film.updated_at)}
                            {published && film.published_at ? ` · Published ${formatDateTime(film.published_at)}` : ""}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <ModerationBadge status={film.moderation_status} />
                            <PublicationBadge status={film.publication_status} />
                            {film.is_featured ? (
                              <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">
                                Featured{film.featured_order !== null ? ` · order ${film.featured_order}` : ""}
                              </span>
                            ) : null}
                            {film.website_only ? (
                              <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">
                                Website only (staff)
                              </span>
                            ) : null}
                          </div>
                          {film.website_only ? (
                            <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                              Internal note: {film.website_only_note}
                            </p>
                          ) : null}
                        </div>
                        {published && film.slug ? (
                          <Link href={`/films/${film.slug}`} target="_blank" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-sm border border-border px-3.5 text-[13px] text-foreground transition-colors hover:bg-elevated">
                            Public page <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        ) : null}
                      </div>

                      <div className="flex flex-col gap-4 border-t border-border-subtle pt-4 lg:flex-row lg:items-start lg:justify-between">
                        <div>
                          <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-muted">Publication</p>
                          <PublicationControls
                            filmId={film.id}
                            title={film.title}
                            moderationStatus={film.moderation_status}
                            publicationStatus={film.publication_status}
                          />
                        </div>
                        <div className="lg:max-w-md">
                          <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-muted">
                            Featured placement {isAdmin ? "(admin)" : "(administrators only)"}
                          </p>
                          {isAdmin ? (
                            <FeaturedControls
                              filmId={film.id}
                              isFeatured={film.is_featured}
                              featuredOrder={film.featured_order}
                              published={published}
                            />
                          ) : (
                            <p className="text-xs text-muted">Only administrators can feature films or change their order.</p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

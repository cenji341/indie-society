import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, EmptyState } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import { CuratedFilmBadge } from "@/components/films/trust-badges";
import { CuratedSubmitButton } from "@/components/admin/curated-submit-button";
import { requireAdmin } from "@/lib/auth/session";
import { listAdminCuratedFilms } from "@/lib/queries/curated-admin";
import { formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Curated open films" };

export default async function AdminCuratedPage() {
  await requireAdmin();
  const items = await listAdminCuratedFilms();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-display text-2xl text-foreground">Curated open-licensed films</h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-secondary">
            Import complete, legally reusable open-licensed films with recorded license, attribution, source,
            visual authorship and AI-use disclosure under the Human-Created Film Policy. These are <strong className="text-foreground">not filmmaker
            submissions</strong> and never create fake creator accounts. Records stay private drafts until an
            administrator submits them, a moderator/admin approves them through human review, and an
            administrator publishes them as a separate audited action.
          </p>
        </div>
        <Button asChild>
          <Link href="/admin/curated/new">New curated import</Link>
        </Button>
      </div>

      <Alert tone="info">
        <strong className="font-medium">Curated imports do not bypass publication rules.</strong> Existing
        moderation review, approval, featured-placement restrictions, public storage copy rules and audit
        logging all still apply. Only verified license and media rights may be published.
      </Alert>

      {items.length === 0 ? (
        <EmptyState
          title="No curated records yet"
          description="Create a private curated draft with full license, attribution, source and media provenance. Nothing is public until reviewed, approved and published."
          action={
            <Button asChild>
              <Link href="/admin/curated/new">New curated import</Link>
            </Button>
          }
        />
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
                <div className="relative h-[116px] w-[78px] shrink-0 overflow-hidden rounded-xs border border-border bg-elevated">
                  {item.poster_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.poster_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-[10px] text-muted">No poster</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-xl text-foreground">{item.title}</h3>
                    <ModerationBadge status={item.moderation_status} />
                    <PublicationBadge status={item.publication_status} />
                    {item.is_featured ? (
                      <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] text-accent-hover">Featured</span>
                    ) : null}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <CuratedFilmBadge />
                    <span>{item.creator_name || "Creator not recorded"}</span>
                    <span>· {item.license_name || "License not recorded"}</span>
                    {item.verified_on ? <span>· Verified {formatDate(item.verified_on)}</span> : null}
                    <span>· Updated {formatDate(item.updated_at)}</span>
                  </div>
                  {item.slug ? <p className="mt-1 text-xs text-muted">/films/{item.slug}</p> : null}
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Button asChild variant="secondary" size="sm">
                      <Link href={`/admin/curated/${item.id}`}>Edit curated record</Link>
                    </Button>
                    {(item.moderation_status === "draft" || item.moderation_status === "rejected") ? (
                      <CuratedSubmitButton filmId={item.id} />
                    ) : null}
                    {item.moderation_status !== "draft" ? (
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/admin/submissions/${item.id}`}>Staff review &amp; publication</Link>
                      </Button>
                    ) : null}
                    {item.publication_status === "published" && item.slug ? (
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/films/${item.slug}`} target="_blank">View public page</Link>
                      </Button>
                    ) : null}
                  </div>
                  {item.moderation_status === "rejected" ? (
                    <p className="mt-2 text-xs leading-relaxed text-muted">
                      Rejected records can be corrected in the editor; saving reopens them as private drafts for re-review.
                    </p>
                  ) : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

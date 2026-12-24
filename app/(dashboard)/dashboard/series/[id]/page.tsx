import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Edit3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import { SeriesEpisodeManager } from "@/components/series/series-episode-manager";
import { RemovalRequestForm } from "@/components/series/removal-request-form";
import { requireUser } from "@/lib/auth/session";
import { getOwnerSeriesDetail, listOwnerRemoveableWorks } from "@/lib/queries/series";
import { firstParam } from "@/lib/validation/queries";
import { formatDate, formatDateTime, formatRuntime } from "@/lib/utils/format";
import { YOUTUBE_AGREEMENT_VERSION } from "@/lib/policy/youtube-distribution";

export const metadata: Metadata = { title: "Manage series" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function DashboardSeriesDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { user } = await requireUser(`/dashboard/series/${id}`);
  const [detail, removeableWorks, sp] = await Promise.all([
    getOwnerSeriesDetail(id, user.id),
    listOwnerRemoveableWorks(user.id),
    searchParams,
  ]);
  if (!detail) notFound();
  const { series, seasons, episodes, authorizations, removalRequests, reviews, previewUrls } = detail;
  const submitted = firstParam(sp.submitted) === "1";
  const editable = series.moderation_status === "draft" || series.moderation_status === "changes_requested";
  const latestAuthByEpisode = new Map<string, (typeof authorizations)[number]>();
  for (const auth of authorizations) {
    if (auth.episode_id && !latestAuthByEpisode.has(auth.episode_id)) latestAuthByEpisode.set(auth.episode_id, auth);
  }
  const openRequests = removalRequests.filter((request) => request.status === "open" || request.status === "under_review");

  return (
    <div className="space-y-7">
      {submitted ? <Alert tone="success">Series submitted for review. You can follow moderation feedback and manage episodes here.</Alert> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/dashboard/films" className="inline-flex items-center gap-2 text-sm text-secondary hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to my projects
        </Link>
        <div className="flex flex-wrap gap-2">
          {editable ? (
            <Button asChild size="sm" variant="secondary">
              <Link href={`/submit/series/${series.id}`}><Edit3 className="h-3.5 w-3.5" aria-hidden="true" /> Edit series &amp; episodes</Link>
            </Button>
          ) : null}
          {series.publication_status === "published" && series.slug ? (
            <Button asChild size="sm" variant="ghost">
              <Link href={`/series/${series.slug}`}>View public page <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
            </Button>
          ) : null}
        </div>
      </div>

      <header className="rounded-md border border-border-subtle bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow flex items-center gap-2"><span className="accent-dot" aria-hidden="true" /> Series</p>
            <h1 className="mt-2 font-display text-3xl leading-tight text-foreground sm:text-4xl">{series.title}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-secondary">{series.synopsis || "No synopsis yet."}</p>
            <p className="mt-2 text-xs text-muted">
              {series.release_year ?? "Year TBA"} · {seasons.length} season{seasons.length === 1 ? "" : "s"} · {episodes.length} episode{episodes.length === 1 ? "" : "s"} · Updated {formatDate(series.updated_at)}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <ModerationBadge status={series.moderation_status} />
            {series.moderation_status === "approved" ? <PublicationBadge status={series.publication_status} /> : null}
          </div>
        </div>
        {series.moderation_status === "changes_requested" ? (
          <Alert tone="warning" className="mt-4 text-xs">A moderator requested changes to the series. Review the feedback below and resubmit after editing.</Alert>
        ) : null}
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="space-y-4" aria-labelledby="series-episodes-heading">
          <div className="flex items-end justify-between gap-3">
            <h2 id="series-episodes-heading" className="font-display text-2xl text-foreground">Seasons &amp; episodes</h2>
            <Link href={`/submit/series/${series.id}`} className="text-xs text-secondary hover:text-foreground">Edit drafts</Link>
          </div>
          {seasons.length === 0 ? <p className="rounded-md border border-dashed border-border p-4 text-sm text-secondary">No seasons yet.</p> : null}
          {seasons.map((season) => {
            const seasonEpisodes = episodes.filter((episode) => episode.season_id === season.id);
            return (
              <Card key={season.id} className="p-4 sm:p-5">
                <h3 className="font-display text-xl text-foreground">Season {season.season_number}{season.title ? `: ${season.title}` : ""}</h3>
                {season.description ? <p className="mt-1 text-xs leading-relaxed text-secondary">{season.description}</p> : null}
                {seasonEpisodes.length === 0 ? <p className="mt-3 text-xs text-muted">No episodes in this season yet.</p> : (
                  <ul className="mt-3 divide-y divide-border-subtle">
                    {seasonEpisodes.map((episode) => {
                      const auth = latestAuthByEpisode.get(episode.id);
                      const authStatus = auth
                        ? auth.status === "active" && auth.agreement_version === YOUTUBE_AGREEMENT_VERSION
                          ? "Authorized (current)"
                          : `${auth.status} (${auth.agreement_version})`
                        : "Not authorized";
                      return (
                        <li key={episode.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground">E{episode.episode_number} · {episode.title}</p>
                            <p className="mt-0.5 text-xs text-muted">{episode.synopsis || "No synopsis"} · {formatRuntime(episode.runtime_minutes)}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <ModerationBadge status={episode.moderation_status} />
                              {episode.moderation_status === "approved" ? <PublicationBadge status={episode.publication_status} /> : null}
                              <span className="rounded-xs border border-border bg-elevated px-2 py-0.5 text-[10px] text-secondary">YouTube: {authStatus}</span>
                            </div>
                          </div>
                          {episode.thumbnail_path && previewUrls[episode.thumbnail_path] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={previewUrls[episode.thumbnail_path]} alt="" className="h-12 w-20 rounded-xs object-cover" />
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            );
          })}
        </section>

        <div className="space-y-6">
          <section aria-labelledby="series-feedback-heading">
            <h2 id="series-feedback-heading" className="font-display text-xl text-foreground">Moderator feedback</h2>
            <div className="mt-3 space-y-3">
              {reviews.length === 0 ? <p className="rounded-md border border-dashed border-border p-4 text-sm text-secondary">No moderator feedback yet.</p> : reviews.map((review) => (
                <Card key={review.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-[0.12em] text-secondary">{review.decision.replace(/_/g, " ")}</span>
                    <span className="text-[11px] text-muted">{formatDateTime(review.created_at)}</span>
                  </div>
                  {review.episode_id ? <p className="mt-1 text-[11px] text-muted">Episode: {episodes.find((ep) => ep.id === review.episode_id)?.title ?? review.episode_id}</p> : <p className="mt-1 text-[11px] text-muted">Series decision</p>}
                  {review.filmmaker_feedback ? <p className="mt-2 text-sm leading-relaxed text-foreground/90">{review.filmmaker_feedback}</p> : null}
                  {review.violation_category ? <p className="mt-1 text-xs text-accent-hover">Category: {review.violation_category.replace(/_/g, " ")}</p> : null}
                </Card>
              ))}
            </div>
          </section>

          <section aria-labelledby="series-removal-heading">
            <h2 id="series-removal-heading" className="font-display text-xl text-foreground">Removal &amp; authorization disputes</h2>
            <p className="mt-1 text-xs leading-relaxed text-secondary">
              Request withdrawal of YouTube distribution permission or removal of a film or episode from the website. YouTube and website distribution are handled separately where the agreement permits.
            </p>
            {openRequests.length > 0 ? (
              <Alert tone="warning" className="mt-3 text-xs">
                {openRequests.length} open request{openRequests.length === 1 ? "" : "s"} pending staff review. New YouTube uploads are blocked for the affected work while a YouTube dispute is open.
              </Alert>
            ) : null}
            <div className="mt-4">
              <RemovalRequestForm works={removeableWorks} />
            </div>
            {removalRequests.length > 0 ? (
              <ul className="mt-4 space-y-2 text-xs">
                {removalRequests.map((request) => (
                  <li key={request.id} className="rounded-sm border border-border-subtle bg-card p-3">
                    <p className="font-medium text-foreground">{request.work_title} · {request.scope.replace(/_/g, " ")} · {request.status}</p>
                    <p className="mt-0.5 text-muted">Requested {formatDateTime(request.created_at)}</p>
                    {request.staff_notes ? <p className="mt-1 text-secondary">Staff notes: {request.staff_notes}</p> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      </div>

      {seasons.length > 0 ? (
        <SeriesEpisodeManager
          seriesId={series.id}
          userId={user.id}
          seasons={seasons.map((season) => {
            const epNumbers = episodes.filter((e) => e.season_id === season.id).map((e) => e.episode_number);
            return {
              id: season.id,
              seasonNumber: season.season_number,
              title: season.title,
              nextEpisodeNumber: epNumbers.length > 0 ? Math.max(...epNumbers) + 1 : 1,
            };
          })}
        />
      ) : null}
    </div>
  );
}

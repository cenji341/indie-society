import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Alert, Card } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import {
  EpisodeModerationForm,
  EpisodePublishButtons,
  SeriesModerationForm,
  SeriesPublishButtons,
} from "@/components/admin/phase2-admin-forms";
import { requireStaff } from "@/lib/auth/session";
import { getStaffSeriesDetail } from "@/lib/queries/series";
import { formatDateTime, formatRuntime } from "@/lib/utils/format";
import { YOUTUBE_AGREEMENT_SHA256, YOUTUBE_AGREEMENT_VERSION } from "@/lib/policy/youtube-distribution";
import { validateWebsiteOnlySource } from "@/lib/policy/website-only";
import { canAdminister } from "@/lib/permissions/roles";
import { WebsiteOnlyPanel } from "@/components/admin/website-only-panel";

export const metadata: Metadata = { title: "Review series" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminSeriesDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { profile } = await requireStaff();
  const detail = await getStaffSeriesDetail(id);
  if (!detail) notFound();
  const {
    series,
    seasons,
    episodes,
    authorizations,
    owner_username,
    owner_display_name,
    previewUrls,
    websiteOnlyException,
    websiteOnlyUploads,
  } = detail;
  const latestAuthByEpisode = new Map<string, (typeof authorizations)[number]>();
  for (const auth of authorizations) {
    if (auth.episode_id && !latestAuthByEpisode.has(auth.episode_id)) latestAuthByEpisode.set(auth.episode_id, auth);
  }
  const approvedEpisodes = episodes.filter((episode) => episode.moderation_status === "approved");
  const episodeById = new Map(episodes.map((episode) => [episode.id, episode]));
  const seasonNumberById = new Map(seasons.map((season) => [season.id, season.season_number]));
  const episodeSourceChecks = new Map(
    episodes.map((episode) => [episode.id, validateWebsiteOnlySource(episode.viewing_url)]),
  );
  const websiteOnlySourceIssues = websiteOnlyException
    ? episodes
        .filter((episode) => !episodeSourceChecks.get(episode.id)?.ok)
        .map(
          (episode) =>
            `Episode S${seasonNumberById.get(episode.season_id) ?? 1}E${episode.episode_number} “${episode.title}” has no valid external video source (YouTube, Vimeo or direct MP4/WebM/OGV https link).`,
        )
    : [];
  const websiteOnlySourceSummary =
    websiteOnlyException && episodes.length > 0 && websiteOnlySourceIssues.length === 0
      ? `All ${episodes.length} episode source${episodes.length === 1 ? "" : "s"} pass the viewing-video security rules.`
      : null;
  const episodeLabelForUpload = (episodeId: string | null) => {
    if (!episodeId) return null;
    const episode = episodeById.get(episodeId);
    if (!episode) return null;
    return `S${seasonNumberById.get(episode.season_id) ?? 1}E${episode.episode_number} ${episode.title}`;
  };

  return (
    <div className="space-y-7">
      <Link href="/admin/series" className="inline-flex items-center gap-2 text-sm text-secondary hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to series queue
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Series moderation</p>
          <h2 className="mt-1 font-display text-3xl text-foreground">{series.title}</h2>
          <p className="mt-1 text-sm text-secondary">Creator: {owner_display_name} (@{owner_username}) · {series.release_year ?? "Year TBA"} · {seasons.length} season{seasons.length === 1 ? "" : "s"} · {episodes.length} episode{episodes.length === 1 ? "" : "s"}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <ModerationBadge status={series.moderation_status} />
            {series.moderation_status === "approved" ? <PublicationBadge status={series.publication_status} /> : null}
            {websiteOnlyException ? (
              <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">Website only (staff)</span>
            ) : null}
          </div>
        </div>
        <SeriesPublishButtons seriesId={series.id} moderationStatus={series.moderation_status} publicationStatus={series.publication_status} />
      </header>

      <WebsiteOnlyPanel
        workType="series"
        targetId={series.id}
        isAdmin={canAdminister(profile.role)}
        exception={websiteOnlyException}
        existingUploads={websiteOnlyUploads.map((upload) => ({
          id: upload.id,
          title: upload.title,
          status: upload.status,
          upload_method: upload.upload_method,
          video_id: upload.video_id,
          published_at: upload.published_at,
          episodeLabel: episodeLabelForUpload(upload.episode_id),
        }))}
        sourceIssues={websiteOnlySourceIssues}
        sourceSummary={websiteOnlySourceSummary}
        inheritanceNote="All episodes inherit this series-level website-only restriction and cannot bypass it. Per-episode rights declarations, viewing-source validation, moderation and publication checks remain in force."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="font-display text-xl text-foreground">Series details</h3>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-secondary">{series.synopsis || "No synopsis"}</p>
            {series.description ? <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted">{series.description}</p> : null}
            <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
              <div><dt className="text-muted">Release year</dt><dd className="text-foreground">{series.release_year ?? "—"}</dd></div>
              <div><dt className="text-muted">Country / language</dt><dd className="text-foreground">{[series.country, series.language].filter(Boolean).join(" · ") || "—"}</dd></div>
              <div><dt className="text-muted">Production company</dt><dd className="text-foreground">{series.production_company ?? "—"}</dd></div>
              <div><dt className="text-muted">Official website</dt><dd className="break-all text-foreground">{series.official_website_url ?? "—"}</dd></div>
              <div><dt className="text-muted">Submitted</dt><dd className="text-foreground">{series.submitted_at ? formatDateTime(series.submitted_at) : "Not submitted"}</dd></div>
              <div><dt className="text-muted">Published</dt><dd className="text-foreground">{series.published_at ? formatDateTime(series.published_at) : "Not published"}</dd></div>
            </dl>
            {previewUrls[series.poster_path ?? ""] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrls[series.poster_path ?? ""]} alt="Series poster" className="mt-4 max-h-64 rounded-xs object-contain" />
            ) : null}
          </Card>

          <section className="space-y-4">
            <h3 className="font-display text-xl text-foreground">Episodes</h3>
            {episodes.length === 0 ? <p className="text-sm text-secondary">No episodes.</p> : null}
            {episodes.map((episode) => {
              const season = seasons.find((item) => item.id === episode.season_id);
              const auth = latestAuthByEpisode.get(episode.id);
              const authValid = auth && auth.status === "active" && auth.agreement_version === YOUTUBE_AGREEMENT_VERSION;
              const sourceCheck = episodeSourceChecks.get(episode.id);
              const episodeUploads = websiteOnlyUploads.filter((upload) => upload.episode_id === episode.id);
              return (
                <Card key={episode.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h4 className="font-display text-lg text-foreground">S{season?.season_number ?? 1} E{episode.episode_number} · {episode.title}</h4>
                      <p className="mt-1 text-xs text-secondary">{formatRuntime(episode.runtime_minutes)} · {episode.release_date ?? "No release date"}</p>
                      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-secondary">{episode.synopsis}</p>
                      <p className="mt-2 break-all text-xs text-muted">Viewing source: {episode.viewing_url ?? "—"}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <ModerationBadge status={episode.moderation_status} />
                      {episode.moderation_status === "approved" ? <PublicationBadge status={episode.publication_status} /> : null}
                      {websiteOnlyException ? (
                        <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">
                          Website only — inherited
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className={`rounded-xs border px-2 py-1 text-[11px] ${authValid ? "border-success/40 bg-success/10 text-success" : "border-warning/40 bg-warning/10 text-warning"}`}>
                      YouTube authorization: {authValid ? `current active (v${auth?.agreement_version})` : auth ? `${auth.status} (v${auth.agreement_version})` : "missing"}
                    </span>
                    {websiteOnlyException ? (
                      <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-1 text-[11px] text-accent-hover">
                        Effective distribution: Website only (inherited; YouTube upload blocked) · Website permission documented
                      </span>
                    ) : null}
                    {auth ? <Link href={`/admin/authorizations/${auth.id}`} className="text-xs text-secondary underline underline-offset-2 hover:text-foreground">View evidence</Link> : null}
                    <span className="text-[11px] text-muted">AI disclosure: {episode.ai_visual_use ?? "none recorded"}{episode.ai_policy_version ? ` (v${episode.ai_policy_version})` : ""}</span>
                  </div>
                  {websiteOnlyException && sourceCheck && !sourceCheck.ok ? (
                    <Alert tone="warning" className="mt-3 text-xs">
                      Website-only episode publication is blocked: {sourceCheck.error ?? "Missing valid external video source."}
                    </Alert>
                  ) : null}
                  {episodeUploads.length > 0 ? (
                    <Alert tone="warning" className="mt-3 text-xs">
                      Existing YouTube upload record{episodeUploads.length === 1 ? "" : "s"} preserved and not changed or
                      unpublished automatically:{" "}
                      {episodeUploads
                        .map(
                          (upload) =>
                            `${upload.upload_method === "manual" ? "manual" : "automatic"} status ${upload.status}${
                              upload.video_id ? ` (video ${upload.video_id})` : ""
                            }`,
                        )
                        .join("; ")}
                      . Further YouTube actions are blocked while website-only is active.
                    </Alert>
                  ) : null}
                  {previewUrls[episode.thumbnail_path ?? ""] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={previewUrls[episode.thumbnail_path ?? ""]} alt="" className="mt-3 h-28 rounded-xs object-cover" />
                  ) : null}
                  <div className="mt-4 grid gap-5 border-t border-border-subtle pt-4 lg:grid-cols-2">
                    {episode.moderation_status === "pending_review" ? (
                      <EpisodeModerationForm episodeId={episode.id} />
                    ) : (
                      <p className="text-xs text-secondary">Moderation decision recorded. {episode.moderation_status === "approved" ? "Episode is approved." : "No pending review."}</p>
                    )}
                    <div>
                      <EpisodePublishButtons episodeId={episode.id} moderationStatus={episode.moderation_status} publicationStatus={episode.publication_status} seriesPublished={series.publication_status === "published"} />
                      {episode.moderation_status === "approved" && episode.publication_status === "unpublished" && series.publication_status !== "published" ? (
                        <p className="mt-2 text-xs text-muted">Publish the approved series first to publish additional episodes.</p>
                      ) : null}
                    </div>
                  </div>
                </Card>
              );
            })}
          </section>
        </div>

        <aside className="space-y-5">
          <Card className="p-5">
            <h3 className="font-display text-xl text-foreground">Series moderation</h3>
            {series.moderation_status === "pending_review" ? (
              <div className="mt-3"><SeriesModerationForm seriesId={series.id} /></div>
            ) : (
              <p className="mt-2 text-sm text-secondary">Current decision: {series.moderation_status.replace(/_/g, " ")}</p>
            )}
            {series.moderation_status === "approved" && approvedEpisodes.length === 0 ? (
              <Alert tone="warning" className="mt-3 text-xs">Approved episodes are required before publication.</Alert>
            ) : null}
          </Card>
          <Card className="p-5 text-xs leading-relaxed text-secondary">
            <h3 className="font-display text-lg text-foreground">Rights &amp; policy checks</h3>
            <p className="mt-2">
              Verify original work, rights declarations for music/footage/artwork/performances/other third-party material, Human-Created Film Policy disclosures, and current YouTube authorization evidence before publication or YouTube upload.
            </p>
            <p className="mt-2 text-muted">Agreement {YOUTUBE_AGREEMENT_VERSION} · SHA-256 <span className="break-all font-mono">{YOUTUBE_AGREEMENT_SHA256}</span></p>
          </Card>
        </aside>
      </div>
    </div>
  );
}

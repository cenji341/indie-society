import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, ExternalLink, Lock, MessageSquare, ShieldAlert } from "lucide-react";
import { Alert, Card } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import {
  FeaturedControls,
  ModerationDecisionForm,
  PublicationControls,
  RevisionReviewForm,
} from "@/components/moderation/moderation-controls";
import { requireStaff } from "@/lib/auth/session";
import { getAdminSubmissionDetail } from "@/lib/queries/admin";
import { canAdminister } from "@/lib/permissions/roles";
import { formatDateTime, formatRuntime, hostnameOf } from "@/lib/utils/format";
import { CREDIT_TYPE_LABELS, revisionProposedDataSchema, type CreditType } from "@/lib/validation/film";
import {
  AI_VISUAL_USE_LABELS,
  HUMAN_CREATED_FILM_POLICY_STATEMENT,
  HUMAN_CREATED_FILM_POLICY_VERSION,
  HUMAN_CREATED_FILM_REVIEW_NOTE,
  violationCategoryLabel,
} from "@/lib/policy/ai-visuals";
import { evaluateRevisionDisclosure, revisionApprovalBlocker } from "@/lib/policy/revision-disclosure";
import {
  validateWebsiteOnlySource,
  websiteOnlySourceLabel,
} from "@/lib/policy/website-only";
import { WebsiteOnlyPanel } from "@/components/admin/website-only-panel";

export const metadata: Metadata = { title: "Review submission" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminSubmissionReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  if (!UUID_RE.test(id)) notFound();
  const revisionNotice =
    query.revision === "approved"
      ? "Proposed changes approved and applied to the film."
      : query.revision === "rejected"
        ? "Proposed changes rejected. Feedback has been sent to the filmmaker."
        : null;
  const { profile } = await requireStaff();
  const detail = await getAdminSubmissionDetail(id);
  if (!detail) notFound();

  const {
    film,
    credits,
    media,
    genres,
    genreIds,
    reviews,
    auditLogs,
    pendingRevision,
    signedUrls,
    curated,
    websiteOnlyException,
    websiteOnlyUploads,
  } = detail;
  const isCurated = film.source_type === "curated_open_license";
  const websiteOnlySourceCheck = websiteOnlyException ? validateWebsiteOnlySource(film.viewing_url) : null;
  const websiteOnlySourceIssues =
    websiteOnlyException && websiteOnlySourceCheck && !websiteOnlySourceCheck.ok
      ? [websiteOnlySourceCheck.error ?? "Invalid or missing external video source."]
      : [];
  const websiteOnlySourceSummary =
    websiteOnlyException && websiteOnlySourceCheck?.ok && websiteOnlySourceCheck.embed
      ? `${websiteOnlySourceLabel(websiteOnlySourceCheck.embed)} — accepted by the viewing-video security rules.`
      : null;
  const proposedParsed = pendingRevision ? revisionProposedDataSchema.safeParse(pendingRevision.proposed_data) : null;
  const proposed = proposedParsed?.success ? proposedParsed.data : null;

  const genreNames = genreIds
    .map((genreId) => genres.find((genre) => genre.id === genreId)?.name)
    .filter((name): name is string => Boolean(name));

  const proposedGenreNames = proposed
    ? proposed.genre_ids.map((genreId) => genres.find((genre) => genre.id === genreId)?.name).filter(Boolean).join(", ")
    : "";

  const creditGroups = (["director", "writer", "producer", "cast", "other"] as CreditType[])
    .map((type) => ({
      label: CREDIT_TYPE_LABELS[type],
      names: credits.filter((credit) => credit.credit_type === type).map((credit) => credit.person_name),
    }))
    .filter((group) => group.names.length > 0);

  const posterSigned = film.poster_path ? signedUrls[film.poster_path] : null;
  const proposedPosterSigned = proposed ? signedUrls[proposed.poster_path] ?? null : null;

  const declarations: Array<[string, string]> = isCurated
    ? [
        ["Curated open-licensed import (not filmmaker-submitted)", "Yes"],
        ["Licensing metadata recorded", curated ? "Yes" : "No"],
        ["Poster/still usage notes recorded", curated?.poster_usage_notes ? "Yes" : "No"],
        [
          "Visual authorship & AI disclosure notes recorded",
          curated?.visual_authorship_notes || curated?.no_ai_evidence ? "Yes" : "No",
        ],
        ["End credits verified in source", curated?.end_credits_notes ? "Yes" : "No"],
      ]
    : [
        ["Original work or authorised", film.is_original_work ? "Yes" : "No"],
        ["Artwork permission", film.has_artwork_permission ? "Yes" : "No"],
        [
          "Generative AI in visual elements",
          film.ai_visual_use ? AI_VISUAL_USE_LABELS[film.ai_visual_use] : "Not disclosed",
        ],
        ["Publicly available elsewhere", film.is_publicly_available ? "Yes" : "No"],
        ["Mature content", film.has_mature_content ? "Yes" : "No"],
        ["Graphic violence", film.has_graphic_violence ? "Yes" : "No"],
        ["Sensitive subject matter", film.has_sensitive_subject ? "Yes" : "No"],
      ];

  const revisionDisclosure = pendingRevision ? evaluateRevisionDisclosure(film, pendingRevision) : null;
  const effectiveRevisionDisclosure = revisionDisclosure?.effective ?? null;
  const effectiveRevisionUse = effectiveRevisionDisclosure?.use ?? proposed?.ai_visual_use ?? null;
  const revisionApprovalBlockerMessage = pendingRevision
    ? revisionApprovalBlocker(Boolean(proposed), revisionDisclosure)
    : null;

  const filmmakerHref =
    film.owner_username ? `/members/${film.owner_username}` : undefined;

  return (
    <div className="space-y-6">
      <Link href="/admin/submissions" className="inline-flex items-center gap-2 rounded-sm text-sm text-secondary transition-colors hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to the queue
      </Link>

      {revisionNotice ? (
        <Alert tone="success" className="mt-4">
          {revisionNotice}
        </Alert>
      ) : null}

      {/* Header */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <ModerationBadge status={film.moderation_status} />
              {film.moderation_status === "approved" ? <PublicationBadge status={film.publication_status} /> : null}
              {film.is_featured ? (
                <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">Featured</span>
              ) : null}
              {pendingRevision ? (
                <span className="rounded-xs border border-info/40 bg-info/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-info">Revision pending</span>
              ) : null}
              {websiteOnlyException ? (
                <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">Website only (staff)</span>
              ) : null}
            </div>
            <h2 className="mt-3 font-display text-3xl leading-tight text-foreground sm:text-4xl">{film.title}</h2>
            {film.tagline ? <p className="mt-1.5 text-sm italic text-secondary">{film.tagline}</p> : null}
            <p className="mt-2 text-xs text-muted">
              {isCurated ? (
                <>Curated open-licensed import — not filmmaker-submitted · Submitted {film.submitted_at ? formatDateTime(film.submitted_at) : "—"} · Created {formatDateTime(film.created_at)}</>
              ) : (
                <>
                  Submitted by{" "}
                  {filmmakerHref ? (
                    <Link href={filmmakerHref} className="text-secondary underline-offset-4 hover:text-foreground hover:underline">@{film.owner_username}</Link>
                  ) : (
                    film.owner_display_name
                  )}{" "}
                  · Submitted {film.submitted_at ? formatDateTime(film.submitted_at) : "—"} · Created {formatDateTime(film.created_at)}
                </>
              )}
            </p>
            <p className="mt-1 text-xs text-muted">
              {film.release_year ?? "Year TBA"} · {formatRuntime(film.runtime_minutes)} · {genreNames.join(", ") || "No genres"} · {[film.country, film.language].filter(Boolean).join(" · ") || "—"}
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-3 lg:items-end">
            <div className="flex flex-wrap gap-2 lg:justify-end">
              {film.publication_status === "published" && film.slug ? (
                <Link href={`/films/${film.slug}`} target="_blank" className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border px-3.5 text-[13px] text-foreground transition-colors hover:bg-elevated">
                  View public page <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : null}
            </div>
            <PublicationControls
              filmId={film.id}
              title={film.title}
              moderationStatus={film.moderation_status}
              publicationStatus={film.publication_status}
            />
            {canAdminister(profile.role) ? (
              <div className="rounded-sm border border-border-subtle bg-surface/60 p-3">
                <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-muted">Featured placement (admin)</p>
                <FeaturedControls
                  filmId={film.id}
                  isFeatured={film.is_featured}
                  featuredOrder={film.featured_order}
                  published={film.publication_status === "published"}
                />
              </div>
            ) : null}
          </div>
        </div>
      </Card>

      <WebsiteOnlyPanel
        workType="film"
        targetId={film.id}
        isAdmin={canAdminister(profile.role)}
        exception={websiteOnlyException}
        existingUploads={websiteOnlyUploads.map((upload) => ({
          id: upload.id,
          title: upload.title,
          status: upload.status,
          upload_method: upload.upload_method,
          video_id: upload.video_id,
          published_at: upload.published_at,
        }))}
        sourceIssues={websiteOnlySourceIssues}
        sourceSummary={websiteOnlySourceSummary}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        {/* Left column: submission content */}
        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <h3 className="font-display text-xl text-foreground">Synopsis</h3>
            <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-foreground/90">{film.synopsis || "No synopsis provided."}</p>
          </Card>

          {isCurated && curated ? (
            <Card className="p-5 sm:p-6">
              <h3 className="font-display text-xl text-foreground">Curated film licensing &amp; provenance</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Curated Open-Licensed Film. Indie Society imported this work; it was not submitted by a
                filmmaker account. Verify every field below before approving.
              </p>
              <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                {(
                  [
                    ["Original creator", curated.creator_name],
                    ["Production studio", curated.production_studio],
                    ["License", curated.license_name],
                    ["Verified on", curated.verified_on],
                    ["Original source", curated.original_source_url],
                    ["Video source", `${curated.video_source_label} — ${curated.video_source_url}`],
                    ["License evidence", curated.evidence_url],
                    ["Required attribution", curated.required_attribution],
                    ["Copyright notice", curated.copyright_notice],
                    ["License exceptions", curated.license_exceptions || "None recorded"],
                    ["Modifications", curated.modifications || "Film embedded unmodified"],
                    ["Artwork/poster notes", `${curated.poster_source_url} — ${curated.poster_usage_notes}`],
                    [
                      "Visual authorship & AI disclosure",
                      curated.visual_authorship_notes || curated.no_ai_evidence,
                    ],
                    ["End credits notes", curated.end_credits_notes || "Not recorded"],
                    ["Playback notes", curated.playback_notes || "Not recorded"],
                    ["Evidence notes", curated.evidence_notes],
                  ] as Array<[string, string]>
                ).map(([label, value]) => (
                  <div key={label} className={label === "Evidence notes" || label === "Visual authorship & AI disclosure" || label === "Required attribution" ? "sm:col-span-2" : undefined}>
                    <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">{label}</dt>
                    <dd className="mt-1 break-words text-[13px] leading-relaxed text-foreground">{value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          ) : null}

          <Card className="p-5 sm:p-6">
            <h3 className="font-display text-xl text-foreground">Artwork submitted</h3>
            <p className="mt-1 text-xs text-muted">Private uploads served through short-lived signed URLs for authorised staff.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <figure>
                <figcaption className="mb-2 text-[11px] uppercase tracking-[0.14em] text-muted">Poster</figcaption>
                {posterSigned ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={posterSigned} alt={`${film.title} poster`} className="aspect-[2/3] w-full max-w-[220px] rounded-xs border border-border object-cover" />
                ) : (
                  <p className="rounded-sm border border-dashed border-border p-4 text-xs text-muted">No poster uploaded.</p>
                )}
              </figure>
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-muted">Stills ({media.length})</p>
                {media.length === 0 ? (
                  <p className="rounded-sm border border-dashed border-border p-4 text-xs text-muted">No stills uploaded.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {media.map((item, index) => {
                      const url = signedUrls[item.storage_path];
                      return url ? (
                        <figure key={item.id}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt={item.alt_text || `${film.title} still ${index + 1}`} className="aspect-video w-full rounded-xs border border-border object-cover" />
                          {item.alt_text ? <figcaption className="mt-1 line-clamp-2 text-[11px] text-muted">{item.alt_text}</figcaption> : null}
                        </figure>
                      ) : null;
                    })}
                  </div>
                )}
              </div>
            </div>
          </Card>

          <div className="grid gap-6 sm:grid-cols-2">
            <Card className="p-5 sm:p-6">
              <h3 className="font-display text-xl text-foreground">Credits</h3>
              {creditGroups.length > 0 ? (
                <dl className="mt-4 space-y-3 text-sm">
                  {creditGroups.map((group) => (
                    <div key={group.label}>
                      <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">{group.label}</dt>
                      <dd className="mt-0.5 text-foreground">{group.names.join(", ")}</dd>
                    </div>
                  ))}
                  {film.production_company ? (
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Production company</dt>
                      <dd className="mt-0.5 text-foreground">{film.production_company}</dd>
                    </div>
                  ) : null}
                  {film.filmmaker_note ? (
                    <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Public filmmaker note</dt><dd className="mt-0.5 whitespace-pre-line text-foreground">{film.filmmaker_note}</dd></div>
                  ) : null}
                  {film.release_info ? (
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Release information</dt>
                      <dd className="mt-0.5 text-foreground">{film.release_info}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : (
                <p className="mt-3 text-sm text-muted">No credits recorded.</p>
              )}
            </Card>

            <Card className="p-5 sm:p-6">
              <h3 className="font-display text-xl text-foreground">Declarations &amp; links</h3>
              <ul className="mt-4 space-y-2 text-sm">
                {declarations.map(([label, value]) => (
                  <li key={label} className="flex items-start justify-between gap-3">
                    <span className="text-secondary">{label}</span>
                    <span className={`text-right ${value === "No" || value === "Not disclosed" ? "text-muted" : "text-foreground"}`}>
                      {value}
                    </span>
                  </li>
                ))}
              </ul>
              <ul className="mt-4 space-y-2 border-t border-border-subtle pt-4 text-sm">
                {(
                  [
                    ["Viewing link", film.viewing_url],
                    ["Trailer link", film.trailer_url],
                    ["Official website", film.official_website_url],
                  ] as Array<[string, string | null]>
                ).map(([label, url]) => (
                  <li key={label} className="flex items-center justify-between gap-3">
                    <span className="text-secondary">{label}</span>
                    {url ? (
                      <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 text-foreground underline-offset-4 hover:underline">
                        {hostnameOf(url)} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="text-muted">Not provided</span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-muted">Guidelines accepted: {film.guidelines_accepted_at ? formatDateTime(film.guidelines_accepted_at) : "No"}</p>

              <div className="mt-4 rounded-sm border border-accent/25 bg-surface/60 p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-hover">
                  Human-Created Film Policy disclosure
                </p>
                <p className="mt-2 text-xs leading-relaxed text-secondary">{HUMAN_CREATED_FILM_POLICY_STATEMENT}</p>
                <dl className="mt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">AI in visual elements</dt>
                    <dd className="text-right text-foreground">
                      {film.ai_visual_use ? AI_VISUAL_USE_LABELS[film.ai_visual_use] : "Not disclosed"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Policy version</dt>
                    <dd className="text-foreground">{film.ai_policy_version ?? "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Disclosure confirmed at</dt>
                    <dd className="text-foreground">
                      {film.ai_confirmed_at ? formatDateTime(film.ai_confirmed_at) : "—"}
                    </dd>
                  </div>
                </dl>
                {film.ai_visual_use === "substantial" ? (
                  <p className="mt-3 rounded-xs border border-accent/40 bg-accent/10 px-3 py-2 text-xs leading-relaxed text-foreground">
                    Filmmaker disclosed substantial generative AI visual content. Evaluate the actual creative
                    contribution carefully before approving; minor AI assistance alone is not a reason to reject.
                  </p>
                ) : null}
                {film.ai_visual_use_explanation ? (
                  <div className="mt-3 border-t border-border-subtle pt-3">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-muted">
                      Filmmaker&apos;s AI use explanation
                    </p>
                    <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-secondary">
                      {film.ai_visual_use_explanation}
                    </p>
                  </div>
                ) : null}
                {film.creative_process_notes ? (
                  <div className="mt-3 border-t border-border-subtle pt-3">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-muted">
                      {isCurated ? "Curator's visual authorship notes (staff review)" : "Filmmaker's creative process notes (moderators only)"}
                    </p>
                    <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-secondary">
                      {film.creative_process_notes}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 border-t border-border-subtle pt-3 text-xs text-muted">
                    {isCurated
                      ? "No visual authorship notes were recorded for this curated import."
                      : "No creative process notes were provided by the filmmaker."}
                  </p>
                )}
                <p className="mt-3 border-t border-border-subtle pt-3 text-xs leading-relaxed text-muted">
                  Policy v{HUMAN_CREATED_FILM_POLICY_VERSION}. {HUMAN_CREATED_FILM_REVIEW_NOTE}
                </p>
              </div>
            </Card>
          </div>

          {/* Pending revision */}
          {pendingRevision ? (
            <Card className="border-info/30 p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-4 w-4 text-info" aria-hidden="true" />
                <h3 className="font-display text-xl text-foreground">Proposed revision</h3>
              </div>
              <p className="mt-1 text-xs text-muted">
                Submitted {formatDateTime(pendingRevision.created_at)}. The public film page stays unchanged
                until this proposal is approved.
              </p>

              {revisionApprovalBlockerMessage ? (
                <Alert tone="warning" className="mt-4">
                  {revisionApprovalBlockerMessage}
                </Alert>
              ) : null}

              {proposed ? (
                <div className="mt-4 space-y-4">
                  <div className="flex flex-col gap-4 sm:flex-row">
                    <div className="w-[112px] shrink-0">
                      {proposedPosterSigned ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={proposedPosterSigned} alt="Proposed poster" className="aspect-[2/3] w-full rounded-xs border border-border object-cover" />
                      ) : (
                        <div className="flex aspect-[2/3] items-center justify-center rounded-xs border border-dashed border-border text-[11px] text-muted">No poster</div>
                      )}
                      {proposed.poster_path !== film.poster_path ? <p className="mt-1 text-[11px] text-info">New poster</p> : null}
                    </div>
                    <dl className="min-w-0 flex-1 space-y-2.5 text-sm">
                      <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Title</dt><dd className="mt-0.5 text-foreground">{proposed.title}</dd></div>
                      <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Tagline</dt><dd className="mt-0.5 text-foreground">{proposed.tagline || "—"}</dd></div>
                      <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Public filmmaker note</dt><dd className="mt-0.5 whitespace-pre-line text-foreground">{proposed.filmmaker_note ?? film.filmmaker_note ?? "—"}</dd></div>
                      <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Synopsis</dt><dd className="mt-0.5 whitespace-pre-line text-[13px] leading-relaxed text-secondary">{proposed.synopsis}</dd></div>
                      <div className="grid grid-cols-2 gap-3 text-[13px]">
                        <div><dt className="text-muted">Year / runtime</dt><dd className="text-foreground">{proposed.release_year} · {formatRuntime(proposed.runtime_minutes)}</dd></div>
                        <div><dt className="text-muted">Genres</dt><dd className="text-foreground">{proposedGenreNames || "—"}</dd></div>
                        <div><dt className="text-muted">Country / language</dt><dd className="text-foreground">{proposed.country} · {proposed.language}</dd></div>
                        <div><dt className="text-muted">Production company</dt><dd className="text-foreground">{proposed.production_company || "—"}</dd></div>
                      </div>
                      <div className="text-[13px]">
                        <dt className="text-muted">Links</dt>
                        <dd className="mt-0.5 break-all text-secondary">
                          Viewing: {proposed.viewing_url || "—"} · Trailer: {proposed.trailer_url || "—"} · Website: {proposed.official_website_url || "—"}
                        </dd>
                      </div>
                      <div className="text-[13px]">
                        <dt className="text-muted">Credits</dt>
                        <dd className="mt-0.5 text-secondary">
                          {proposed.credits.map((credit) => `${credit.person_name} (${CREDIT_TYPE_LABELS[credit.credit_type] ?? credit.credit_type})`).join(", ") || "—"}
                        </dd>
                      </div>
                      <div className="text-[13px]">
                        <dt className="text-muted">Content labels</dt>
                        <dd className="mt-0.5 text-secondary">
                          {[
                            proposed.has_mature_content ? "Mature content" : null,
                            proposed.has_graphic_violence ? "Graphic violence" : null,
                            proposed.has_sensitive_subject ? "Sensitive subject" : null,
                            proposed.is_publicly_available ? "Publicly available elsewhere" : null,
                          ].filter(Boolean).join(" · ") || "None"}
                        </dd>
                      </div>
                      <div className="text-[13px]">
                        <dt className="text-muted">Human-Created Film Policy disclosure (in this proposal)</dt>
                        <dd className="mt-0.5 text-secondary">
                          {effectiveRevisionDisclosure && revisionDisclosure
                            ? `${AI_VISUAL_USE_LABELS[effectiveRevisionDisclosure.use]} · ${
                                revisionDisclosure.source === "inherited"
                                  ? "inherited from approved film"
                                  : "confirmed in this revision"
                              } · policy v${effectiveRevisionDisclosure.policyVersion} · confirmed ${formatDateTime(effectiveRevisionDisclosure.confirmedAt)}`
                            : "Not recorded."}
                        </dd>
                      </div>
                      {effectiveRevisionUse !== "none" && (proposed.ai_visual_use_explanation || effectiveRevisionDisclosure?.explanation) ? (
                        <div className="text-[13px]">
                          <dt className="text-muted">AI use explanation (in this proposal)</dt>
                          <dd className="mt-0.5 whitespace-pre-line text-secondary">
                            {proposed.ai_visual_use_explanation || effectiveRevisionDisclosure?.explanation}
                          </dd>
                        </div>
                      ) : null}
                      {effectiveRevisionUse === "substantial" ? (
                        <div className="text-[13px]">
                          <dt className="text-muted">Policy warning</dt>
                          <dd className="mt-0.5 text-secondary">
                            Substantial generative AI visual content disclosed. Evaluate the actual creative
                            contribution before approving.
                          </dd>
                        </div>
                      ) : null}
                      {proposed.creative_process_notes ? (
                        <div className="text-[13px]">
                          <dt className="text-muted">Creative process notes (moderators only)</dt>
                          <dd className="mt-0.5 whitespace-pre-line text-secondary">{proposed.creative_process_notes}</dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>

                  {proposed.media.length > 0 ? (
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.14em] text-muted">Stills in proposal ({proposed.media.length})</p>
                      <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {proposed.media.map((item, index) => {
                          const url = signedUrls[item.storage_path];
                          return url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={`${item.storage_path}-${index}`} src={url} alt={item.alt_text || `Proposed still ${index + 1}`} className="aspect-video w-full rounded-xs border border-border object-cover" />
                          ) : null;
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <RevisionReviewForm
                revisionId={pendingRevision.id}
                approvalBlockedReason={revisionApprovalBlockerMessage}
              />
            </Card>
          ) : null}
        </div>

        {/* Right column: actions and history */}
        <div className="space-y-6">
          {film.moderation_status === "pending_review" ? (
            <Card className="p-5 sm:p-6 lg:sticky lg:top-24">
              <h3 className="font-display text-xl text-foreground">Moderation review</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Approving clears the film for publication. Publishing is a separate, explicit action.
              </p>
              <div className="mt-5">
                <ModerationDecisionForm filmId={film.id} isCurated={isCurated} />
              </div>
            </Card>
          ) : (
            <Card className="p-5 sm:p-6">
              <h3 className="font-display text-xl text-foreground">Current state</h3>
              <p className="mt-2 text-sm leading-relaxed text-secondary">
                {film.moderation_status === "approved"
                  ? film.publication_status === "published"
                    ? "This film is approved and published. Use the header controls to unpublish it or manage featured placement."
                    : "This film is approved but not yet published. Use Publish in the header to copy its approved artwork to public storage and make it visible in the catalogue."
                  : film.moderation_status === "draft"
                    ? isCurated
                      ? "This curated draft is private. An administrator must submit it for review from the curated import editor before it can be approved or published."
                      : "This is an unsubmitted draft. It cannot be moderated or published until the filmmaker submits it."
                    : film.moderation_status === "changes_requested"
                      ? "Changes were requested from the filmmaker. It returns to the queue automatically when they resubmit."
                      : isCurated
                        ? "This curated import was rejected. Correct the licensing/metadata in the curated import editor, reopen it and resubmit for human review."
                        : "This submission was rejected. It stays on record with its feedback and audit history."}
              </p>
            </Card>
          )}

          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <MessageSquare className="h-4 w-4 text-muted" aria-hidden="true" />
              <h3 className="font-display text-xl text-foreground">Moderation history</h3>
            </div>
            {reviews.length === 0 ? (
              <p className="mt-3 text-sm text-secondary">No moderation reviews have been recorded for this film yet.</p>
            ) : (
              <ul className="mt-4 space-y-3.5">
                {reviews.map((review) => (
                  <li key={review.id} className="rounded-sm border border-border-subtle bg-surface/60 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                        <span>
                          {review.revision_id ? "Revision " : ""}
                          {review.decision.replace("_", " ")}
                        </span>
                        {review.violation_category ? (
                          <span className="rounded-xs border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent-hover">
                            {violationCategoryLabel(review.violation_category)}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-muted">{formatDateTime(review.created_at)} · {review.moderator_name}</span>
                    </div>
                    {review.filmmaker_feedback ? (
                      <p className="mt-2 text-[13px] leading-relaxed text-secondary">
                        <span className="text-muted">Public feedback: </span>{review.filmmaker_feedback}
                      </p>
                    ) : null}
                    {review.private_notes ? (
                      <p className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-relaxed text-secondary">
                        <Lock className="mt-0.5 h-3 w-3 shrink-0 text-muted" aria-hidden="true" />
                        <span><span className="text-muted">Private notes: </span>{review.private_notes}</span>
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <h3 className="font-display text-xl text-foreground">Audit trail</h3>
            {auditLogs.length === 0 ? (
              <p className="mt-3 text-sm text-secondary">No audit entries yet.</p>
            ) : (
              <ol className="mt-4 space-y-3">
                {auditLogs.map((log) => (
                  <li key={log.id} className="border-l border-border-subtle pl-3.5 text-xs">
                    <p className="text-foreground">
                      <span className="font-medium">{log.action.replace(/_/g, " ")}</span>{" "}
                      <span className="text-muted">({log.previous_status ?? "—"} → {log.new_status ?? "—"})</span>
                    </p>
                    <p className="mt-0.5 text-muted">{formatDateTime(log.created_at)}</p>
                    {log.reason ? <p className="mt-1 italic leading-relaxed text-secondary">“{log.reason}”</p> : null}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

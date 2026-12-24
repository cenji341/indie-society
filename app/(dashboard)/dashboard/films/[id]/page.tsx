import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock,
  ExternalLink,
  FileText,
  MessageSquare,
  Pencil,
  Trash2,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import { PosterPlaceholder } from "@/components/films/film-poster";
import { ConfirmActionButton } from "@/components/dashboard/confirm-action-button";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getOwnerFilmDetail } from "@/lib/queries/dashboard";
import { listOwnerRemoveableWorks } from "@/lib/queries/series";
import { RemovalRequestForm } from "@/components/series/removal-request-form";
import { YOUTUBE_AGREEMENT_VERSION } from "@/lib/policy/youtube-distribution";
import { deleteDraftAction, withdrawRevisionAction } from "@/lib/actions/films";
import { ownerCanEditFilm } from "@/lib/permissions/status";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatDateTime, formatRuntime, hostnameOf } from "@/lib/utils/format";
import { CREDIT_TYPE_LABELS, type CreditType } from "@/lib/validation/film";
import { firstParam } from "@/lib/validation/queries";
import { violationCategoryLabel } from "@/lib/policy/ai-visuals";

export const metadata: Metadata = { title: "Submission details" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function OwnerFilmDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { user } = await requireUser(`/dashboard/films/${id}`);
  const detail = await getOwnerFilmDetail(id, user.id);
  if (!detail) notFound();

  const sp = await searchParams;
  const submitted = firstParam(sp.submitted) === "1";
  const revisionSubmitted = firstParam(sp.revision_submitted) === "1";

  const { film, credits, media, genreIds, genres, pendingRevision, feedback, previewUrls } = detail;
  const supabase = await createClient();
  const [authRes, removalRes, removeableWorks] = await Promise.all([
    supabase
      .from("distribution_authorizations")
      .select("id, agreement_version, status, accepted_at, accepted_email, checkbox_1_accepted, checkbox_2_accepted")
      .eq("work_type", "film")
      .eq("film_id", film.id)
      .order("accepted_at", { ascending: false }),
    supabase
      .from("distribution_removal_requests")
      .select("id, work_title, scope, reason, status, staff_notes, created_at")
      .eq("requester_id", user.id)
      .eq("work_type", "film")
      .eq("film_id", film.id)
      .order("created_at", { ascending: false }),
    listOwnerRemoveableWorks(user.id),
  ]);
  const authorizations = (authRes.data ?? []) as Array<{
    id: string;
    agreement_version: string;
    status: string;
    accepted_at: string;
    accepted_email: string;
    checkbox_1_accepted: boolean;
    checkbox_2_accepted: boolean;
  }>;
  const removalRequests = (removalRes.data ?? []) as Array<{
    id: string;
    work_title: string;
    scope: string;
    reason: string;
    status: string;
    staff_notes: string | null;
    created_at: string;
  }>;
  const latestAuth = authorizations[0] ?? null;
  const openRemoval = removalRequests.some((request) => request.status === "open" || request.status === "under_review");
  const editable = ownerCanEditFilm(film.moderation_status);
  const published = film.publication_status === "published";

  const posterUrl = published
    ? publicStorageUrl("film-posters", film.poster_public_path)
    : film.poster_path
      ? previewUrls[film.poster_path] ?? null
      : publicStorageUrl("film-posters", film.poster_public_path);

  const genreNames = genreIds
    .map((genreId) => genres.find((genre) => genre.id === genreId)?.name)
    .filter((name): name is string => Boolean(name));

  const proposed = (pendingRevision?.proposed_data ?? null) as Record<string, unknown> | null;
  const proposedTitle = typeof proposed?.title === "string" ? proposed.title : null;
  const proposedPoster = typeof proposed?.poster_path === "string" ? previewUrls[proposed.poster_path] ?? null : null;
  const proposedStillsCount = Array.isArray(proposed?.media) ? proposed.media.length : 0;
  const proposedPosterChanged = typeof proposed?.poster_path === "string" && proposed.poster_path !== film.poster_path;

  const creditGroups: Array<{ label: string; names: string[] }> = (["director", "writer", "producer", "cast", "other"] as CreditType[])
    .map((type) => ({
      label: CREDIT_TYPE_LABELS[type],
      names: credits.filter((credit) => credit.credit_type === type).map((credit) => credit.person_name),
    }))
    .filter((group) => group.names.length > 0);

  const statusCopy: Record<string, string> = {
    draft: "This submission is a private draft. Finish the required details and submit it for review when you are ready.",
    pending_review: "This submission is in the moderation queue. A moderator will review it; we don't promise a specific turnaround time.",
    changes_requested: "A moderator has requested changes. Read their feedback, update your submission and resubmit it for review.",
    approved: published
      ? "This film is approved and published. It is visible in the public catalogue."
      : "This film is approved. Publication is a separate step managed by moderators — it will appear publicly once published.",
    rejected: "This submission was not accepted. You can read the moderator's feedback below.",
  };

  const timeline: Array<{ label: string; date: string | null; done: boolean }> = [
    { label: "Draft created", date: film.created_at, done: true },
    { label: "Submitted for review", date: film.submitted_at, done: Boolean(film.submitted_at) },
    { label: "Approved", date: film.approved_at, done: Boolean(film.approved_at) },
    { label: "Published", date: film.published_at, done: Boolean(film.published_at) },
  ];

  const declarations: Array<[string, boolean]> = [
    ["Original work or authorised to submit", film.is_original_work],
    ["Permission to use supplied artwork", film.has_artwork_permission],
    ["Film is publicly available elsewhere", film.is_publicly_available],
    ["Contains mature content", film.has_mature_content],
    ["Contains graphic violence", film.has_graphic_violence],
    ["Contains sensitive subject matter", film.has_sensitive_subject],
    ["No AI-generated visuals confirmed", film.no_ai_visuals_confirmed],
  ];

  return (
    <div className="space-y-7">
      <Link
        href="/dashboard/films"
        className="inline-flex items-center gap-2 rounded-sm text-sm text-secondary transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to my films
      </Link>

      {submitted ? (
        <Alert tone="success">
          <strong className="font-medium">Submitted for review.</strong> Your film is now{" "}
          <strong className="font-medium">pending review</strong>. Our moderators will review it and you&apos;ll
          receive an in-app notification when there is an outcome. You can follow its status on this page.
        </Alert>
      ) : null}
      {revisionSubmitted ? (
        <Alert tone="success">
          <strong className="font-medium">Proposed changes submitted.</strong> Your revision is pending
          moderator review. The currently published version of your film stays unchanged until the proposal is
          approved.
        </Alert>
      ) : null}

      {film.moderation_status === "changes_requested" ? (
        <Alert tone="info">
          A moderator requested changes. Read their feedback below, make your edits, then resubmit for review.
        </Alert>
      ) : null}
      {film.moderation_status === "approved" && !published ? (
        <Alert tone="info">
          Approved — publication is a separate step. A moderator will publish this film to the public catalogue
          when ready.
        </Alert>
      ) : null}

      {/* Header card ---------------------------------------------------------- */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row">
          <div className="relative mx-auto w-[132px] shrink-0 sm:mx-0 sm:w-[150px]">
            <div className="poster-frame rounded-xs">
              {posterUrl ? (
                <Image src={posterUrl} alt="" fill sizes="150px" className="object-cover" />
              ) : (
                <PosterPlaceholder title={film.title} />
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <ModerationBadge status={film.moderation_status} />
              {film.moderation_status === "approved" ? <PublicationBadge status={film.publication_status} /> : null}
              {film.is_featured ? (
                <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-accent-hover">
                  Featured
                </span>
              ) : null}
              {pendingRevision ? (
                <span className="rounded-xs border border-info/40 bg-info/10 px-2 py-0.5 text-[11px] font-medium leading-5 text-info">
                  Revision pending review
                </span>
              ) : null}
            </div>

            <h1 className="mt-3 font-display text-3xl leading-tight text-foreground sm:text-4xl">{film.title}</h1>
            {film.tagline ? <p className="mt-1.5 text-sm italic text-secondary">{film.tagline}</p> : null}
            <p className="mt-2 text-xs text-muted">
              {film.release_year ?? "Year TBA"} · {formatRuntime(film.runtime_minutes)}
              {genreNames.length > 0 ? ` · ${genreNames.join(", ")}` : ""}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {editable ? (
                <Button asChild size="sm">
                  <Link href={`/submit/${film.id}`}>
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    {film.moderation_status === "draft" ? "Edit draft" : "Edit submission"}
                  </Link>
                </Button>
              ) : null}
              {film.moderation_status === "approved" && !pendingRevision ? (
                <Button asChild size="sm" variant="secondary">
                  <Link href={`/submit/${film.id}?revision=1`}>
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Propose changes
                  </Link>
                </Button>
              ) : null}
              {pendingRevision ? (
                <Button asChild size="sm" variant="secondary">
                  <Link href={`/submit/${film.id}?revision=1`}>Edit proposal</Link>
                </Button>
              ) : null}
              {published && film.slug ? (
                <Button asChild size="sm" variant="ghost">
                  <Link href={`/films/${film.slug}`}>
                    View public page <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              ) : null}
              {film.moderation_status === "draft" ? (
                <ConfirmActionButton
                  label={
                    <>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete draft
                    </>
                  }
                  title={`Delete “${film.title}”?`}
                  description="This permanently removes the draft, its credits, genres and uploaded artwork. This cannot be undone."
                  confirmLabel="Delete draft"
                  pendingLabel="Deleting…"
                  variant="ghost"
                  size="sm"
                  action={deleteDraftAction.bind(null, film.id)}
                  successRedirect="/dashboard/films"
                />
              ) : null}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {/* Status ----------------------------------------------------------- */}
          <Card className="p-5 sm:p-6">
            <h2 className="font-display text-xl text-foreground">Status &amp; timeline</h2>
            <p className="mt-2 text-sm leading-relaxed text-secondary">{statusCopy[film.moderation_status]}</p>

            <ol className="mt-5 space-y-3">
              {timeline.map((step) => (
                <li key={step.label} className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      step.done ? "border-success/50 bg-success/10 text-success" : "border-border text-muted"
                    }`}
                  >
                    {step.done ? <Check className="h-3 w-3" aria-hidden="true" /> : <Clock className="h-3 w-3" aria-hidden="true" />}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                    <span className={`text-sm ${step.done ? "text-foreground" : "text-muted"}`}>{step.label}</span>
                    <span className="text-xs text-muted">{step.date ? formatDateTime(step.date) : "—"}</span>
                  </div>
                </li>
              ))}
            </ol>

            <dl className="mt-5 grid gap-x-6 gap-y-3 border-t border-border-subtle pt-4 text-xs sm:grid-cols-2">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Last updated</dt>
                <dd className="text-secondary">{formatDateTime(film.updated_at)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Guidelines accepted</dt>
                <dd className="text-secondary">{film.guidelines_accepted_at ? formatDateTime(film.guidelines_accepted_at) : "Not yet"}</dd>
              </div>
            </dl>
          </Card>

          {/* Feedback --------------------------------------------------------- */}
          <Card className="p-5 sm:p-6" id="feedback">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-xl text-foreground">Moderator feedback</h2>
              <MessageSquare className="h-4 w-4 text-muted" aria-hidden="true" />
            </div>
            {feedback.length > 0 ? (
              <ul className="mt-4 space-y-3.5">
                {feedback.map((item) => (
                  <li key={item.id} className="rounded-sm border border-border-subtle bg-surface/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-2 text-xs font-medium text-foreground">
                        {item.decision === "approved"
                          ? item.revision_id
                            ? "Revision approved"
                            : "Approved"
                          : item.decision === "changes_requested"
                            ? "Changes requested"
                            : item.revision_id
                              ? "Revision declined"
                              : "Not accepted"}
                        {item.violation_category ? (
                          <span className="rounded-xs border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent-hover">
                            {violationCategoryLabel(item.violation_category)}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-xs text-muted">{formatDateTime(item.created_at)}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-secondary">
                      {item.filmmaker_feedback ?? "No written feedback was included."}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-secondary">
                No feedback yet. When a moderator reviews your submission, their feedback to you will appear
                here.
              </p>
            )}
          </Card>

          {/* Pending revision ------------------------------------------------- */}
          {pendingRevision && proposed ? (
            <Card className="border-info/30 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow text-info">Proposed changes — pending review</p>
                  <h2 className="mt-2 font-display text-xl text-foreground">
                    {proposedTitle ?? film.title}
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Submitted {formatDateTime(pendingRevision.created_at)} · The public film page is unchanged
                    until a moderator approves this proposal.
                  </p>
                </div>
                <ConfirmActionButton
                  label={
                    <>
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Withdraw proposal
                    </>
                  }
                  title="Withdraw this proposal?"
                  description="The proposed changes will be discarded. Your published film stays exactly as it is."
                  confirmLabel="Withdraw proposal"
                  pendingLabel="Withdrawing…"
                  variant="outline"
                  size="sm"
                  action={withdrawRevisionAction.bind(null, pendingRevision.id)}
                />
              </div>

              <div className="mt-4 flex flex-col gap-4 sm:flex-row">
                {proposedPosterChanged ? (
                  <div className="relative w-[92px] shrink-0">
                    <div className="poster-frame rounded-xs">
                      {proposedPoster ? (
                        <Image src={proposedPoster} alt="" fill sizes="92px" className="object-cover" />
                      ) : (
                        <PosterPlaceholder title={proposedTitle ?? film.title} />
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] text-info">New poster</p>
                  </div>
                ) : null}
                <dl className="grid min-w-0 flex-1 gap-x-5 gap-y-2.5 text-xs sm:grid-cols-2">
                  {typeof proposed.title === "string" && proposed.title !== film.title ? (
                    <div><dt className="text-muted">New title</dt><dd className="mt-0.5 text-foreground">{proposed.title}</dd></div>
                  ) : null}
                  {typeof proposed.tagline === "string" && (proposed.tagline || null) !== film.tagline ? (
                    <div><dt className="text-muted">New tagline</dt><dd className="mt-0.5 text-foreground">{proposed.tagline || "—"}</dd></div>
                  ) : null}
                  {typeof proposed.synopsis === "string" && proposed.synopsis !== film.synopsis ? (
                    <div className="sm:col-span-2"><dt className="text-muted">New synopsis</dt><dd className="mt-0.5 line-clamp-3 whitespace-pre-line text-foreground">{proposed.synopsis}</dd></div>
                  ) : null}
                  <div><dt className="text-muted">Stills in proposal</dt><dd className="mt-0.5 text-foreground">{proposedStillsCount}</dd></div>
                  {typeof proposed.viewing_url === "string" && (proposed.viewing_url || null) !== film.viewing_url ? (
                    <div><dt className="text-muted">New viewing link</dt><dd className="mt-0.5 truncate text-foreground">{proposed.viewing_url || "—"}</dd></div>
                  ) : null}
                </dl>
              </div>
            </Card>
          ) : null}
        </div>

        {/* Sidebar ------------------------------------------------------------ */}
        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <h2 className="font-display text-xl text-foreground">Film details</h2>
            <dl className="mt-4 space-y-3.5 text-sm">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Synopsis</dt>
                <dd className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-secondary">
                  {film.synopsis || "No synopsis yet."}
                </dd>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Release year</dt><dd className="mt-1 text-foreground">{film.release_year ?? "—"}</dd></div>
                <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Runtime</dt><dd className="mt-1 text-foreground">{formatRuntime(film.runtime_minutes)}</dd></div>
                <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Country</dt><dd className="mt-1 text-foreground">{film.country ?? "—"}</dd></div>
                <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Language</dt><dd className="mt-1 text-foreground">{film.language ?? "—"}</dd></div>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Genres</dt>
                <dd className="mt-1 text-foreground">{genreNames.length > 0 ? genreNames.join(", ") : "—"}</dd>
              </div>
              {film.production_company ? (
                <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Production company</dt><dd className="mt-1 text-foreground">{film.production_company}</dd></div>
              ) : null}
              {film.release_info ? (
                <div><dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Release information</dt><dd className="mt-1 text-foreground">{film.release_info}</dd></div>
              ) : null}
              <div>
                <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">No AI-Generated Visuals declaration</dt>
                <dd className="mt-1 text-foreground">
                  {film.no_ai_visuals_confirmed ? (
                    <>
                      Confirmed on {formatDateTime(film.no_ai_confirmed_at)}
                      <span className="block text-xs text-muted">
                        Policy version {film.no_ai_policy_version ?? "—"}
                      </span>
                    </>
                  ) : (
                    <span className="text-secondary">
                      Not yet confirmed — you must tick this declaration before submitting.
                    </span>
                  )}
                </dd>
              </div>
              {film.creative_process_notes ? (
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Creative process notes (moderators only)</dt>
                  <dd className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-secondary">{film.creative_process_notes}</dd>
                </div>
              ) : null}
            </dl>
          </Card>

          {creditGroups.length > 0 ? (
            <Card className="p-5 sm:p-6">
              <h2 className="font-display text-xl text-foreground">Credits</h2>
              <dl className="mt-4 space-y-3 text-sm">
                {creditGroups.map((group) => (
                  <div key={group.label}>
                    <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">{group.label}</dt>
                    <dd className="mt-0.5 text-foreground">{group.names.join(", ")}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          ) : null}

          <Card className="p-5 sm:p-6">
            <h2 className="font-display text-xl text-foreground">Links</h2>
            <ul className="mt-4 space-y-2 text-sm">
              <li className="flex items-center justify-between gap-3">
                <span className="text-muted">Viewing link</span>
                {film.viewing_url ? (
                  <a href={film.viewing_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 text-foreground underline-offset-4 hover:underline">
                    {hostnameOf(film.viewing_url)} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : <span className="text-muted">Not provided</span>}
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-muted">Trailer</span>
                {film.trailer_url ? (
                  <a href={film.trailer_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 text-foreground underline-offset-4 hover:underline">
                    {hostnameOf(film.trailer_url)} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : <span className="text-muted">Not provided</span>}
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-muted">Official website</span>
                {film.official_website_url ? (
                  <a href={film.official_website_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 text-foreground underline-offset-4 hover:underline">
                    {hostnameOf(film.official_website_url)} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : <span className="text-muted">Not provided</span>}
              </li>
            </ul>
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="font-display text-xl text-foreground">Declarations on record</h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {declarations.map(([label, value]) => (
                <li key={label} className="flex items-start justify-between gap-4">
                  <span className="text-secondary">{label}</span>
                  <span className={value ? "text-foreground" : "text-muted"}>{value ? "Yes" : "No"}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      {/* Media ---------------------------------------------------------------- */}
      {(posterUrl || media.length > 0) && (
        <Card className="p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <FileText className="h-4 w-4 text-muted" aria-hidden="true" />
            <h2 className="font-display text-xl text-foreground">Artwork</h2>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {posterUrl ? (
              <figure>
                <div className="relative aspect-[2/3] max-w-[220px] overflow-hidden rounded-xs border border-border-subtle">
                  <Image src={posterUrl} alt={`${film.title} poster`} fill sizes="220px" className="object-cover" />
                </div>
                <figcaption className="mt-2 text-xs text-muted">Poster</figcaption>
              </figure>
            ) : null}
            {media.map((item) => {
              const url = previewUrls[item.storage_path] ?? publicStorageUrl("film-stills", item.public_path);
              if (!url) return null;
              return (
                <figure key={item.id}>
                  <div className="relative aspect-video overflow-hidden rounded-xs border border-border-subtle bg-elevated">
                    <Image src={url} alt={item.alt_text || `${film.title} still`} fill sizes="(min-width: 1024px) 360px, 100vw" className="object-cover" />
                  </div>
                  <figcaption className="mt-2 text-xs text-muted">
                    Still{item.alt_text ? ` — ${item.alt_text}` : ""}
                  </figcaption>
                </figure>
              );
            })}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-muted">
            Uploads are stored privately. Approved copies become public only when a moderator publishes the
            film.
          </p>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <h2 className="font-display text-xl text-foreground">YouTube distribution authorization</h2>
          {latestAuth ? (
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-secondary">Status</dt><dd className="text-foreground">{latestAuth.status}{latestAuth.agreement_version === YOUTUBE_AGREEMENT_VERSION ? " (current version)" : ` (${latestAuth.agreement_version})`}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-secondary">Agreement version</dt><dd className="text-foreground">{latestAuth.agreement_version}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-secondary">Accepted at</dt><dd className="text-foreground">{formatDateTime(latestAuth.accepted_at)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-secondary">Checkbox 1 (agreement)</dt><dd className={latestAuth.checkbox_1_accepted ? "text-success" : "text-muted"}>{latestAuth.checkbox_1_accepted ? "Accepted" : "No"}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-secondary">Checkbox 2 (rights)</dt><dd className={latestAuth.checkbox_2_accepted ? "text-success" : "text-muted"}>{latestAuth.checkbox_2_accepted ? "Confirmed" : "No"}</dd></div>
            </dl>
          ) : (
            <p className="mt-3 text-sm leading-relaxed text-secondary">
              No distribution authorization recorded yet. New film submissions require affirmative acceptance of the{" "}
              <Link href="/youtube-distribution-agreement" className="text-foreground underline underline-offset-2">YouTube Distribution Agreement</Link>{" "}
              before final submission. Existing grandfathered films are not retroactively required.
            </p>
          )}
          {latestAuth ? (
            <p className="mt-3 text-xs leading-relaxed text-muted">
              The exact agreement text, SHA-256 hash, rights declarations and acceptance timestamp are retained privately. Staff review this evidence before any upload to the official channel.
            </p>
          ) : null}
        </Card>
        <Card className="p-5 sm:p-6">
          <h2 className="font-display text-xl text-foreground">Removal &amp; authorization disputes</h2>
          <p className="mt-1 text-xs leading-relaxed text-secondary">
            Request removal or withdraw YouTube permission through the request workflow. YouTube and website distribution are separate where the agreement permits.
          </p>
          {openRemoval ? <Alert tone="warning" className="mt-3 text-xs">An open request is pending staff review. New YouTube uploads are blocked while it is open.</Alert> : null}
          <div className="mt-4"><RemovalRequestForm works={removeableWorks} /></div>
          {removalRequests.length > 0 ? (
            <ul className="mt-4 space-y-2 text-xs">
              {removalRequests.map((request) => (
                <li key={request.id} className="rounded-sm border border-border-subtle bg-surface/50 p-3">
                  <p className="font-medium text-foreground">{request.scope.replace(/_/g, " ")} · {request.reason.replace(/_/g, " ")} · {request.status}</p>
                  <p className="mt-0.5 text-muted">{formatDateTime(request.created_at)}</p>
                  {request.staff_notes ? <p className="mt-1 text-secondary">Staff notes: {request.staff_notes}</p> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

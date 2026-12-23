import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card } from "@/components/ui/misc";
import { ModerationBadge, PublicationBadge } from "@/components/films/status-badge";
import { CuratedFilmBadge } from "@/components/films/trust-badges";
import { CuratedFilmForm, type CuratedFilmFormDefaults } from "@/components/admin/curated-film-form";
import { CuratedSubmitButton } from "@/components/admin/curated-submit-button";
import { FilmPlayer } from "@/components/films/film-player";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminCuratedFilm } from "@/lib/queries/curated-admin";
import { parseViewingVideo } from "@/lib/validation/urls";

export const metadata: Metadata = { title: "Edit curated import" };
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminCuratedEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  await requireAdmin();
  const record = await getAdminCuratedFilm(id);
  if (!record) notFound();

  const { film, curated, credits, media, genres, genreIds, posterUrl, stillUrls } = record;
  const namesFor = (type: string) =>
    credits.filter((credit) => credit.credit_type === type).map((credit) => credit.person_name).join(", ");

  const defaults: CuratedFilmFormDefaults = {
    filmId: film.id,
    title: film.title,
    slug: film.slug ?? "",
    tagline: film.tagline ?? "",
    synopsis: film.synopsis,
    releaseYear: film.release_year ? String(film.release_year) : "",
    runtimeMinutes: film.runtime_minutes ? String(film.runtime_minutes) : "",
    runtimeSeconds: curated?.runtime_seconds ? String(curated.runtime_seconds) : "",
    country: film.country ?? "",
    language: film.language ?? "",
    primaryGenreId: film.primary_genre_id ?? "",
    genreIds,
    productionCompany: film.production_company ?? "",
    releaseInfo: film.release_info ?? "",
    posterPath: film.poster_path ?? "",
    hasPoster: Boolean(film.poster_path),
    viewingUrl: film.viewing_url ?? "",
    trailerUrl: film.trailer_url ?? "",
    officialWebsiteUrl: film.official_website_url ?? "",
    director: namesFor("director"),
    writer: namesFor("writer"),
    producer: namesFor("producer"),
    cast: namesFor("cast"),
    creatorName: curated?.creator_name ?? "",
    productionStudio: curated?.production_studio ?? "",
    licenseName: curated?.license_name ?? "",
    licenseUrl: curated?.license_url ?? "",
    requiredAttribution: curated?.required_attribution ?? "",
    copyrightNotice: curated?.copyright_notice ?? "",
    licenseExceptions: curated?.license_exceptions ?? "",
    modifications: curated?.modifications ?? "",
    originalSourceUrl: curated?.original_source_url ?? "",
    videoSourceUrl: curated?.video_source_url ?? "",
    videoSourceLabel: curated?.video_source_label ?? "",
    evidenceUrl: curated?.evidence_url ?? "",
    evidenceNotes: curated?.evidence_notes ?? "",
    noAiEvidence: curated?.no_ai_evidence ?? "",
    aiVisualUse: film.ai_visual_use ?? "none",
    aiVisualUseExplanation: film.ai_visual_use_explanation ?? "",
    verifiedOn: curated?.verified_on ?? new Date().toISOString().slice(0, 10),
    posterSourceUrl: curated?.poster_source_url ?? "",
    posterUsageNotes: curated?.poster_usage_notes ?? "",
    stillSourcesJson: curated?.still_sources ? JSON.stringify(curated.still_sources, null, 2) : "",
    endCreditsNotes: curated?.end_credits_notes ?? "",
    playbackNotes: curated?.playback_notes ?? "",
    stillCount: media.length,
  };

  const editable = film.moderation_status === "draft" || film.moderation_status === "rejected";
  const previewVideo = film.viewing_url ? parseViewingVideo(film.viewing_url) : null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/curated" className="text-sm text-secondary hover:text-foreground">
          ← Back to curated films
        </Link>
        <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-2xl text-foreground">{film.title}</h2>
              <CuratedFilmBadge />
              <ModerationBadge status={film.moderation_status} />
              <PublicationBadge status={film.publication_status} />
            </div>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-secondary">
              Private curated record. Creator attribution comes from the license metadata below; no filmmaker
              account is created or impersonated.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {film.moderation_status === "draft" ? <CuratedSubmitButton filmId={film.id} /> : null}
            {film.moderation_status !== "draft" ? (
              <Link
                href={`/admin/submissions/${film.id}`}
                className="inline-flex h-9 items-center rounded-sm border border-border px-3.5 text-[13px] text-foreground hover:bg-elevated"
              >
                Staff review &amp; publication
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      {film.moderation_status === "rejected" ? (
        <Alert tone="warning">
          This curated record was rejected. Saving changes below reopens it as a private draft for a fresh
          human review.
        </Alert>
      ) : null}
      {!editable ? (
        <Alert tone="info">
          This record is {film.moderation_status.replace("_", " ")} and can no longer be edited directly.
          Review and publication controls are on the staff review page.
        </Alert>
      ) : null}

      <Card className="p-5 sm:p-6">
        <h3 className="font-display text-lg text-foreground">Current media</h3>
        <div className="mt-4 flex flex-wrap gap-4">
          <figure>
            <figcaption className="mb-2 text-[11px] uppercase tracking-[0.14em] text-muted">Poster (private)</figcaption>
            {posterUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={posterUrl} alt={`${film.title} poster`} className="h-[156px] w-[104px] rounded-xs border border-border object-cover" />
            ) : (
              <div className="flex h-[156px] w-[104px] items-center justify-center rounded-xs border border-dashed border-border text-xs text-muted">No poster</div>
            )}
          </figure>
          <div className="min-w-0 flex-1">
            <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-muted">Stills ({media.length})</p>
            {media.length === 0 ? (
              <p className="text-xs text-muted">No stills uploaded yet.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {media.map((item) => (
                  <div key={item.id} className="aspect-video overflow-hidden rounded-xs border border-border bg-elevated">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={stillUrls[item.storage_path]} alt={item.alt_text || `${film.title} still`} className="h-full w-full object-cover" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <h3 className="font-display text-lg text-foreground">Private playback &amp; end-credits verification</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Staff-only preview of the verified full-film viewing URL while this record is still private.
          Confirm playback controls, seeking, audio and the original end-credit roll before submitting for
          human review. Nothing here is public.
        </p>
        {previewVideo ? (
          <div className="mt-4">
            <FilmPlayer video={previewVideo} title={film.title} posterUrl={posterUrl} />
          </div>
        ) : (
          <Alert tone="error" className="mt-4">
            The viewing URL is not an approved YouTube/Vimeo embed or direct HTTPS video file.
          </Alert>
        )}
      </Card>

      {editable ? (
        <CuratedFilmForm genres={genres.map((genre) => ({ id: genre.id, name: genre.name }))} defaults={defaults} />
      ) : null}
    </div>
  );
}

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { canSubmitFilms } from "@/lib/permissions/roles";
import { ownerCanEditFilm } from "@/lib/permissions/status";
import { getOwnerFilmDetail } from "@/lib/queries/dashboard";
import { buildWizardInitial } from "@/lib/submissions/initial";
import { FilmmakerGate } from "@/components/submissions/filmmaker-gate";
import { SubmissionWizard } from "@/components/submissions/submission-wizard";
import { firstParam } from "@/lib/validation/queries";

export const metadata: Metadata = { title: "Edit submission" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditSubmissionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { profile, user } = await requireUser(`/submit/${id}`);
  const detail = await getOwnerFilmDetail(id, user.id);
  if (!detail) notFound();
  if (!canSubmitFilms(profile.role)) return <FilmmakerGate />;

  const sp = await searchParams;
  const wantsRevision = firstParam(sp.revision) === "1";
  const { film, credits, media, genreIds, genres, pendingRevision, previewUrls } = detail;

  if (wantsRevision && film.moderation_status === "approved") {
    const initial = buildWizardInitial(film, credits, media, genreIds, pendingRevision, { forRevision: true });
    return (
      <SubmissionWizard
        mode="revision"
        filmId={film.id}
        initial={initial}
        genres={genres}
        userId={user.id}
        previewUrls={previewUrls}
        isPublished={film.publication_status === "published"}
      />
    );
  }

  if (!ownerCanEditFilm(film.moderation_status)) {
    redirect(`/dashboard/films/${film.id}`);
  }

  const initial = buildWizardInitial(film, credits, media, genreIds, null);
  return (
    <SubmissionWizard
      mode="edit"
      filmId={film.id}
      initial={initial}
      genres={genres}
      userId={user.id}
      previewUrls={previewUrls}
    />
  );
}

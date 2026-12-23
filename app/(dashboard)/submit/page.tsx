import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { canSubmitFilms } from "@/lib/permissions/roles";
import { listGenres } from "@/lib/queries/films";
import { FilmmakerGate } from "@/components/submissions/filmmaker-gate";
import { SubmissionWizard, type WizardInitial } from "@/components/submissions/submission-wizard";
import { EMPTY_CREDITS, EMPTY_DECLARATIONS } from "@/lib/validation/film";

export const metadata: Metadata = { title: "Submit a film" };

export default async function SubmitPage() {
  const { profile, user } = await requireUser("/submit");
  if (!canSubmitFilms(profile.role)) {
    return <FilmmakerGate />;
  }

  const genres = await listGenres();
  const initial: WizardInitial = {
    title: "",
    tagline: "",
    synopsis: "",
    releaseYear: new Date().getFullYear(),
    runtimeMinutes: null,
    primaryGenreId: "",
    additionalGenreIds: [],
    country: "",
    language: "",
    credits: { ...EMPTY_CREDITS, directors: [""] },
    productionCompany: "",
    releaseInfo: "",
    posterPath: "",
    stills: [],
    trailerUrl: "",
    viewingUrl: "",
    officialWebsiteUrl: "",
    declarations: { ...EMPTY_DECLARATIONS },
    creativeProcessNotes: "",
  };

  return (
    <SubmissionWizard
      mode="new"
      initial={initial}
      genres={genres}
      userId={user.id}
      previewUrls={{}}
    />
  );
}

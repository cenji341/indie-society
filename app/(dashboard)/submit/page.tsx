import type { Metadata } from "next";
import Link from "next/link";
import { Clapperboard, Tv } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { canSubmitFilms } from "@/lib/permissions/roles";
import { listGenres } from "@/lib/queries/films";
import { FilmmakerGate } from "@/components/submissions/filmmaker-gate";
import { SubmissionWizard, type WizardInitial } from "@/components/submissions/submission-wizard";
import { SeriesSubmissionWizard } from "@/components/submissions/series-submission-wizard";
import { EMPTY_CREDITS, EMPTY_DECLARATIONS } from "@/lib/validation/film";
import { Card } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Submit a project" };

export default async function SubmitPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { profile, user } = await requireUser("/submit");
  if (!canSubmitFilms(profile.role)) {
    return <FilmmakerGate />;
  }
  const params = await searchParams;
  const type = typeof params.type === "string" ? params.type : "";
  const genres = await listGenres();

  if (type === "series") {
    return (
      <SeriesSubmissionWizard
        mode="new"
        genres={genres}
        userId={user.id}
        initial={{
          details: {
            title: "",
            tagline: "",
            synopsis: "",
            description: "",
            releaseYear: new Date().getFullYear(),
            primaryGenreId: "",
            additionalGenreIds: [],
            country: "",
            language: "",
            productionCompany: "",
            creators: "",
            officialWebsiteUrl: "",
            trailerUrl: "",
          },
          posterPath: "",
          backdropPath: "",
          seasons: [{ localId: "season-1", seasonNumber: 1, title: "", description: "", artworkPath: "" }],
          episodes: [],
          previewUrls: {},
        }}
      />
    );
  }

  if (type === "film") {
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
    filmmakerNote: "",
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

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow flex items-center gap-2">
          <span className="accent-dot" aria-hidden="true" /> New project
        </p>
        <h1 className="mt-2 font-display text-3xl leading-tight text-foreground sm:text-4xl">
          What type of project are you submitting?
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-secondary">
          Choose a standalone film or an episodic series. Both workflows let you save drafts and require the
          mandatory YouTube distribution authorization before final submission.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="flex flex-col p-5 sm:p-6">
          <Clapperboard className="h-6 w-6 text-accent-hover" aria-hidden="true" />
          <h2 className="mt-3 font-display text-2xl text-foreground">Film</h2>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-secondary">
            A standalone short, feature, documentary, animation or experimental film.
          </p>
          <Button asChild className="mt-5 w-fit">
            <Link href="/submit?type=film">Submit a film</Link>
          </Button>
        </Card>
        <Card className="flex flex-col p-5 sm:p-6">
          <Tv className="h-6 w-6 text-accent-hover" aria-hidden="true" />
          <h2 className="mt-3 font-display text-2xl text-foreground">Series / Show</h2>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-secondary">
            An episodic series with one or more seasons and episodes, with permission recorded separately for each episode.
          </p>
          <Button asChild className="mt-5 w-fit">
            <Link href="/submit?type=series">Submit a series</Link>
          </Button>
        </Card>
      </div>
    </div>
  );
}

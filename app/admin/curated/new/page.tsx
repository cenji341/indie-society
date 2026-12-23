import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CuratedFilmForm, type CuratedFilmFormDefaults } from "@/components/admin/curated-film-form";
import { requireAdmin } from "@/lib/auth/session";
import { listGenres } from "@/lib/queries/films";

export const metadata: Metadata = { title: "New curated import" };

export const dynamic = "force-dynamic";

export default async function AdminCuratedNewPage() {
  await requireAdmin();
  const genres = await listGenres();
  const defaults: CuratedFilmFormDefaults = {
    filmId: "",
    title: "",
    slug: "",
    tagline: "",
    synopsis: "",
    releaseYear: "",
    runtimeMinutes: "",
    runtimeSeconds: "",
    country: "",
    language: "",
    primaryGenreId: "",
    genreIds: [],
    productionCompany: "",
    releaseInfo: "",
    posterPath: "",
    hasPoster: false,
    viewingUrl: "",
    trailerUrl: "",
    officialWebsiteUrl: "",
    director: "",
    writer: "",
    producer: "",
    cast: "",
    creatorName: "",
    productionStudio: "",
    licenseName: "",
    licenseUrl: "",
    requiredAttribution: "",
    copyrightNotice: "",
    licenseExceptions: "",
    modifications: "",
    originalSourceUrl: "",
    videoSourceUrl: "",
    videoSourceLabel: "",
    evidenceUrl: "",
    evidenceNotes: "",
    noAiEvidence: "",
    aiVisualUse: "none",
    aiVisualUseExplanation: "",
    verifiedOn: new Date().toISOString().slice(0, 10),
    posterSourceUrl: "",
    posterUsageNotes: "",
    stillSourcesJson: "",
    endCreditsNotes: "",
    playbackNotes: "",
    stillCount: 0,
  };

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/curated" className="inline-flex items-center gap-2 rounded-sm text-sm text-secondary hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to curated films
        </Link>
        <h2 className="mt-4 font-display text-2xl text-foreground">New curated open-licensed import</h2>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-secondary">
          Record every license and provenance field before saving. The new record starts as a private draft;
          it cannot appear publicly until submitted for human review, approved and published.
        </p>
      </div>
      <CuratedFilmForm genres={genres.map((genre) => ({ id: genre.id, name: genre.name }))} defaults={defaults} />
    </div>
  );
}

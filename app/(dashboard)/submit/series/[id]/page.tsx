import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { canSubmitFilms } from "@/lib/permissions/roles";
import { ownerCanEditFilm } from "@/lib/permissions/status";
import { getOwnerSeriesDetail } from "@/lib/queries/series";
import { FilmmakerGate } from "@/components/submissions/filmmaker-gate";
import {
  SeriesSubmissionWizard,
  type SeriesWizardEpisode,
  type SeriesWizardInitial,
  type SeriesWizardSeason,
} from "@/components/submissions/series-submission-wizard";
import { listGenres } from "@/lib/queries/films";

function savedTimeLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

export const metadata: Metadata = { title: "Edit series submission" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditSeriesSubmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { profile, user } = await requireUser(`/submit/series/${id}`);
  if (!canSubmitFilms(profile.role)) return <FilmmakerGate />;
  const detail = await getOwnerSeriesDetail(id, user.id);
  if (!detail) notFound();
  if (!ownerCanEditFilm(detail.series.moderation_status)) {
    redirect(`/dashboard/series/${id}`);
  }
  const genres = await listGenres();
  const initial: SeriesWizardInitial = {
    seriesId: detail.series.id,
    details: {
      title: detail.series.title,
      tagline: detail.series.tagline ?? "",
      synopsis: detail.series.synopsis,
      description: detail.series.description ?? "",
      releaseYear: detail.series.release_year,
      primaryGenreId: detail.series.primary_genre_id ?? "",
      additionalGenreIds: detail.genreIds.filter((gid) => gid !== detail.series.primary_genre_id),
      country: detail.series.country ?? "",
      language: detail.series.language ?? "",
      productionCompany: detail.series.production_company ?? "",
      creators: detail.credits
        .filter((credit) => credit.credit_type === "director")
        .map((credit) => credit.person_name)
        .join(", "),
      officialWebsiteUrl: detail.series.official_website_url ?? "",
      trailerUrl: detail.series.trailer_url ?? "",
    },
    posterPath: detail.series.poster_path ?? "",
    backdropPath: detail.series.backdrop_path ?? "",
    seasons: detail.seasons.map<SeriesWizardSeason>((season) => ({
      localId: season.id,
      id: season.id,
      seasonNumber: season.season_number,
      title: season.title ?? "",
      description: season.description ?? "",
      artworkPath: season.artwork_path ?? "",
    })),
    episodes: detail.episodes.map<SeriesWizardEpisode>((episode) => {
      const season = detail.seasons.find((item) => item.id === episode.season_id);
      const rights = (episode.rights_declarations && typeof episode.rights_declarations === "object"
        ? episode.rights_declarations
        : {}) as Record<string, unknown>;
      const byType = (type: string) => episode.credits.filter((c) => c.credit_type === type).map((c) => c.person_name).join(", ");
      return {
        localId: episode.id,
        id: episode.id,
        seasonNumber: season?.season_number ?? 1,
        episodeNumber: episode.episode_number,
        title: episode.title,
        synopsis: episode.synopsis,
        runtimeMinutes: episode.runtime_minutes,
        releaseDate: episode.release_date ?? "",
        thumbnailPath: episode.thumbnail_path ?? "",
        viewingUrl: episode.viewing_url ?? "",
        directors: byType("director"),
        writers: byType("writer"),
        producers: byType("producer"),
        cast: byType("cast"),
        productionCompany: "",
        rights: {
          music: rights.music === true,
          footage: rights.footage === true,
          artwork: rights.artwork === true,
          performances: rights.performances === true,
          other_third_party: rights.other_third_party === true,
          notes: typeof rights.notes === "string" ? rights.notes : "",
        },
        aiVisualUse: episode.ai_visual_use ?? "",
        aiVisualUseExplanation: episode.ai_visual_use_explanation ?? "",
        checkbox1: false,
        checkbox2: false,
      };
    }),
    previewUrls: detail.previewUrls,
  };
  return (
    <SeriesSubmissionWizard
      mode="edit"
      initial={initial}
      genres={genres}
      userId={user.id}
      initialSavedAt={savedTimeLabel(detail.series.updated_at)}
    />
  );
}

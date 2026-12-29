import "server-only";
import type { WizardInitial } from "@/components/submissions/submission-wizard";
import { creditsFromRows, revisionProposedDataSchema } from "@/lib/validation/film";
import {
  extractDocumentedDisclosure,
  extractProposedDisclosure,
  normalizeAiExplanation,
} from "@/lib/policy/revision-disclosure";
import type { FilmCredit, FilmMediaRow, FilmRevisionRow, FilmRow } from "@/types/domain";

/**
 * Builds the wizard's initial state from an owned film (and optional pending revision).
 *
 * Policy note: for revision proposals (`forRevision: true`), an ordinary revision
 * inherits the approved film's documented Human-Created Film Policy disclosure
 * (including a legacy policy version). The disclosure is only left unanswered
 * when the approved film has no documented disclosure, in which case the server
 * requires a new confirmation. New submissions still start unanswered.
 */
export function buildWizardInitial(
  film: FilmRow,
  credits: FilmCredit[],
  media: FilmMediaRow[],
  genreIds: string[],
  pendingRevision?: FilmRevisionRow | null,
  options?: { forRevision?: boolean },
): WizardInitial {
  const forRevision = options?.forRevision === true;
  const documentedOriginal = forRevision ? extractDocumentedDisclosure(film) : null;

  const inheritedAiVisualUse = forRevision
    ? (documentedOriginal?.use ?? "")
    : (film.ai_visual_use ?? "");
  const inheritedAiExplanation = forRevision
    ? (documentedOriginal?.explanation ?? "")
    : (film.ai_visual_use_explanation ?? "");

  const base: WizardInitial = {
    title: film.title,
    tagline: film.tagline ?? "",
    synopsis: film.synopsis,
    releaseYear: film.release_year,
    runtimeMinutes: film.runtime_minutes,
    primaryGenreId: film.primary_genre_id ?? "",
    additionalGenreIds: genreIds.filter((id) => id !== film.primary_genre_id),
    country: film.country ?? "",
    language: film.language ?? "",
    credits: { ...creditsFromRows(credits), productionCompany: film.production_company ?? "" },
    productionCompany: film.production_company ?? "",
    releaseInfo: film.release_info ?? "",
    filmmakerNote: film.filmmaker_note ?? "",
    creativeProcessNotes: film.creative_process_notes ?? "",
    posterPath: film.poster_path ?? "",
    stills: media.map((item) => ({
      id: item.id,
      storagePath: item.storage_path,
      altText: item.alt_text ?? "",
    })),
    trailerUrl: film.trailer_url ?? "",
    viewingUrl: film.viewing_url ?? "",
    officialWebsiteUrl: film.official_website_url ?? "",
    guidelinesAccepted: forRevision ? Boolean(film.guidelines_accepted_at) : false,
    declarations: {
      isOriginalWork: film.is_original_work,
      hasArtworkPermission: film.has_artwork_permission,
      isPubliclyAvailable: film.is_publicly_available,
      hasMatureContent: film.has_mature_content,
      hasGraphicViolence: film.has_graphic_violence,
      hasSensitiveSubject: film.has_sensitive_subject,
      aiVisualUse: inheritedAiVisualUse,
      aiVisualUseExplanation: inheritedAiExplanation,
    },
  };

  if (!pendingRevision?.proposed_data) return base;
  const parsed = revisionProposedDataSchema.safeParse(pendingRevision.proposed_data);
  if (!parsed.success) return base;
  const data = parsed.data;
  const pendingDisclosure = extractProposedDisclosure(pendingRevision.proposed_data);
  const proposedAiUse = pendingDisclosure?.use ?? inheritedAiVisualUse;
  const proposedAiExplanation = pendingDisclosure
    ? normalizeAiExplanation(pendingDisclosure.use, pendingDisclosure.explanation)
    : inheritedAiExplanation;
  return {
    title: data.title,
    tagline: data.tagline,
    synopsis: data.synopsis,
    releaseYear: data.release_year,
    runtimeMinutes: data.runtime_minutes,
    primaryGenreId: data.primary_genre_id,
    additionalGenreIds: data.genre_ids.filter((id) => id !== data.primary_genre_id),
    country: data.country,
    language: data.language,
    credits: {
      ...creditsFromRows(
        data.credits.map((credit) => ({ person_name: credit.person_name, credit_type: credit.credit_type })),
      ),
      productionCompany: data.production_company,
    },
    productionCompany: data.production_company,
    releaseInfo: data.release_info,
    filmmakerNote: data.filmmaker_note ?? base.filmmakerNote,
    creativeProcessNotes: data.creative_process_notes,
    posterPath: data.poster_path,
    stills: data.media.map((item, index) => ({
      id: `revision-${index}`,
      storagePath: item.storage_path,
      altText: item.alt_text,
    })),
    trailerUrl: data.trailer_url,
    viewingUrl: data.viewing_url,
    officialWebsiteUrl: data.official_website_url,
    guidelinesAccepted: base.guidelinesAccepted,
    declarations: {
      isOriginalWork: data.is_original_work,
      hasArtworkPermission: data.has_artwork_permission,
      isPubliclyAvailable: data.is_publicly_available,
      hasMatureContent: data.has_mature_content,
      hasGraphicViolence: data.has_graphic_violence,
      hasSensitiveSubject: data.has_sensitive_subject,
      // Preserve the pending proposal's disclosure instead of resetting it.
      aiVisualUse: proposedAiUse,
      aiVisualUseExplanation: proposedAiExplanation,
    },
  };
}

"use client";
/* eslint-disable @next/next/no-img-element */

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, ImagePlus, Loader2, Plus, Save, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/misc";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/form-controls";
import { createClient } from "@/lib/supabase/client";
import { verifyUploadedImageAction } from "@/lib/actions/uploads";
import { recordWorkAuthorizationAction } from "@/lib/actions/authorization";
import {
  type SeriesSaveResult,
  submitSeriesForReviewAction,
} from "@/lib/actions/series";
import { trackClientEvent } from "@/lib/analytics/client";
import {
  EMPTY_RIGHTS_DECLARATIONS,
  RIGHTS_DECLARATION_LABELS,
  YOUTUBE_AGREEMENT_EARLY_DISCLOSURE,
  YOUTUBE_AGREEMENT_URL,
  YOUTUBE_CHECKBOX_1,
  YOUTUBE_CHECKBOX_2,
  rightsDeclarationsComplete,
  type RightsDeclarations,
} from "@/lib/policy/youtube-distribution";
import {
  AI_VISUAL_USE_DESCRIPTIONS,
  AI_VISUAL_USE_LABELS,
  AI_VISUAL_USE_OPTIONS,
  AI_VISUAL_USE_QUESTION,
  AI_VISUAL_USE_REQUIRED_ERROR,
} from "@/lib/policy/ai-visuals";
import { FILM_LIMITS } from "@/lib/validation/film";
import { episodeSchema, seriesDetailsSchema, type EpisodeInput } from "@/lib/validation/series";
import {
  IMAGE_EXTENSIONS,
  IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  type AllowedImageMime,
} from "@/lib/utils/storage";
import type { Genre } from "@/types/domain";
import { useUnsavedChangesWarning } from "./use-unsaved-changes";
import { recordDraftSavedTime, useDraftSavedTime } from "./use-draft-saved-time";

export interface SeriesWizardSeason {
  localId: string;
  id?: string;
  seasonNumber: number;
  title: string;
  description: string;
  artworkPath: string;
}

export interface SeriesWizardEpisode {
  localId: string;
  id?: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  synopsis: string;
  runtimeMinutes: number | null;
  releaseDate: string;
  thumbnailPath: string;
  viewingUrl: string;
  directors: string;
  writers: string;
  producers: string;
  cast: string;
  productionCompany: string;
  rights: RightsDeclarations;
  aiVisualUse: string;
  aiVisualUseExplanation: string;
  checkbox1: boolean;
  checkbox2: boolean;
}

export interface SeriesWizardInitial {
  seriesId?: string;
  details: {
    title: string;
    tagline: string;
    synopsis: string;
    description: string;
    releaseYear: number | null;
    primaryGenreId: string;
    additionalGenreIds: string[];
    country: string;
    language: string;
    productionCompany: string;
    creators: string;
    officialWebsiteUrl: string;
    trailerUrl: string;
  };
  posterPath: string;
  backdropPath: string;
  seasons: SeriesWizardSeason[];
  episodes: SeriesWizardEpisode[];
  previewUrls: Record<string, string>;
}

const STEPS = [
  { id: 1, label: "Series details" },
  { id: 2, label: "Artwork" },
  { id: 3, label: "Seasons" },
  { id: 4, label: "Episodes" },
  { id: 5, label: "Rights declarations" },
  { id: 6, label: "YouTube agreement" },
  { id: 7, label: "Review & submit" },
];

function splitNames(value: string): string[] {
  return value.split(",").map((v) => v.trim()).filter(Boolean);
}

function blankEpisode(seasonNumber: number, episodeNumber: number): SeriesWizardEpisode {
  return {
    localId: crypto.randomUUID(),
    seasonNumber,
    episodeNumber,
    title: "",
    synopsis: "",
    runtimeMinutes: null,
    releaseDate: "",
    thumbnailPath: "",
    viewingUrl: "",
    directors: "",
    writers: "",
    producers: "",
    cast: "",
    productionCompany: "",
    rights: { ...EMPTY_RIGHTS_DECLARATIONS },
    aiVisualUse: "",
    aiVisualUseExplanation: "",
    checkbox1: false,
    checkbox2: false,
  };
}

async function savePart(kind: "series" | "season" | "episode", input: unknown, seriesId?: string): Promise<SeriesSaveResult> {
  try {
    const response = await fetch("/api/series/draft", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, seriesId, input }),
    });
    const result = (await response.json().catch(() => null)) as SeriesSaveResult | null;
    if (response.ok && result && typeof result === "object") return result;
    console.error("Series draft request failed", kind, response.status);
    if (result && typeof result.error === "string" && result.error) {
      return { ok: false, error: result.error };
    }
  } catch {
    console.error("Series draft response unavailable", kind);
  }
  return { ok: false, error: `Couldn't confirm the ${kind} save. Keep this tab open and try again.` };
}

function episodeToInput(ep: SeriesWizardEpisode, seasonId?: string): EpisodeInput {
  return {
    id: ep.id,
    seasonId,
    seasonNumber: ep.seasonNumber,
    episodeNumber: ep.episodeNumber,
    title: ep.title.trim(),
    synopsis: ep.synopsis.trim(),
    runtimeMinutes: ep.runtimeMinutes,
    releaseDate: ep.releaseDate,
    thumbnailPath: ep.thumbnailPath,
    viewingUrl: ep.viewingUrl.trim(),
    directors: splitNames(ep.directors),
    writers: splitNames(ep.writers),
    producers: splitNames(ep.producers),
    cast: splitNames(ep.cast),
    productionCompany: ep.productionCompany.trim(),
    rights: ep.rights,
    aiVisualUse: ep.aiVisualUse as EpisodeInput["aiVisualUse"],
    aiVisualUseExplanation: ep.aiVisualUseExplanation.trim(),
  };
}

function isValidImage(file: File): string | null {
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) return "Use a JPEG, PNG or WebP image. SVG and other formats are not accepted.";
  if (file.size > MAX_IMAGE_BYTES) return "Each image must be 10 MB or smaller.";
  return null;
}

async function readDimensions(file: File): Promise<{ width: number; height: number } | null> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const img = new window.Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => resolve(null);
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function SeriesSubmissionWizard({
  mode,
  initial,
  genres,
  userId,
  initialSavedAt = null,
}: {
  mode: "new" | "edit";
  initial: SeriesWizardInitial;
  genres: Genre[];
  userId: string;
  initialSavedAt?: string | null;
}) {
  const router = useRouter();
  const [seriesId, setSeriesId] = useState<string | undefined>(initial.seriesId);
  const [details, setDetails] = useState(initial.details);
  const [posterPath, setPosterPath] = useState(initial.posterPath);
  const [backdropPath, setBackdropPath] = useState(initial.backdropPath);
  const [seasons, setSeasons] = useState<SeriesWizardSeason[]>(
    initial.seasons.length > 0
      ? initial.seasons
      : [{ localId: crypto.randomUUID(), seasonNumber: 1, title: "", description: "", artworkPath: "" }],
  );
  const [episodes, setEpisodes] = useState<SeriesWizardEpisode[]>(initial.episodes);
  const [previews, setPreviews] = useState<Record<string, string>>(initial.previewUrls);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState<string[]>([]);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(initialSavedAt);
  const persistedSavedAt = useDraftSavedTime(
    seriesId ?? initial.seriesId ? `indie:series-draft-saved:${seriesId ?? initial.seriesId}` : null,
  );
  const effectiveSavedAt = dirty ? savedAt : (savedAt ?? persistedSavedAt ?? initialSavedAt);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [guidelinesAccepted, setGuidelinesAccepted] = useState(false);
  // Synchronous lock prevents duplicate draft saves/submissions before the
  // disabled button state renders.
  const actionLockRef = useRef(false);

  useUnsavedChangesWarning(dirty && !busy);


  const markDirty = () => {
    setDirty(true);
    setSavedAt(null);
  };

  const seriesDraftPayload = (id?: string) => ({
    ...details,
    seriesId: id,
    primaryGenreId: details.primaryGenreId || null,
    creators: splitNames(details.creators),
    posterPath,
    backdropPath,
  });

  const setDetail = <K extends keyof SeriesWizardInitial["details"]>(key: K, value: SeriesWizardInitial["details"][K]) => {
    setDetails((prev) => ({ ...prev, [key]: value }));
    markDirty();
  };
  const updateEpisode = (localId: string, updater: (ep: SeriesWizardEpisode) => SeriesWizardEpisode) => {
    setEpisodes((prev) => prev.map((ep) => (ep.localId === localId ? updater(ep) : ep)));
    markDirty();
  };
  const updateSeason = (localId: string, updater: (season: SeriesWizardSeason) => SeriesWizardSeason) => {
    setSeasons((prev) => prev.map((season) => (season.localId === localId ? updater(season) : season)));
    markDirty();
  };

  const uploadImage = async (kind: "poster" | "backdrop" | "thumbnail" | "seasonArtwork", file: File, localId?: string) => {
    const invalid = isValidImage(file);
    if (invalid) {
      setErrors([invalid]);
      return;
    }
    const dims = await readDimensions(file);
    if (!dims) {
      setErrors(["That file could not be read as an image."]);
      return;
    }
    if ((kind === "poster" || kind === "backdrop") && (dims.width < 300 || dims.height < 300)) {
      setErrors(["Artwork must be at least 300 pixels on each side."]);
      return;
    }
    setUploading(`${kind}:${localId ?? "series"}`);
    setErrors([]);
    try {
      let targetSeriesId = seriesId;
      if (!targetSeriesId) {
        if (!details.title.trim()) {
          setErrors(["Add a series title before uploading artwork."]);
          return;
        }
        const saved = await savePart("series", seriesDraftPayload());
        if (saved.seriesId) {
          setSeriesId(saved.seriesId);
          window.history.replaceState(null, "", `/submit/series/${saved.seriesId}`);
        }
        if (!saved.ok || !saved.seriesId) {
          setGlobalError(saved.error ?? "Save the series draft before uploading artwork.");
          return;
        }
        targetSeriesId = saved.seriesId;
      }
      const supabase = createClient();
      const ext = IMAGE_EXTENSIONS[file.type as AllowedImageMime];
      const path = `${userId}/${targetSeriesId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("submission-media").upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        setErrors(["The image upload failed. Keep this tab open and try again."]);
        return;
      }
      const verified = await verifyUploadedImageAction("submission-media", path);
      if (!verified.ok) {
        setErrors([verified.error ?? "That file is not a valid image."]);
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      setPreviews((prev) => ({ ...prev, [path]: objectUrl }));
      if (kind === "poster") setPosterPath(path);
      else if (kind === "backdrop") setBackdropPath(path);
      else if (kind === "thumbnail" && localId) updateEpisode(localId, (ep) => ({ ...ep, thumbnailPath: path }));
      else if (kind === "seasonArtwork" && localId) updateSeason(localId, (season) => ({ ...season, artworkPath: path }));
      markDirty();
    } catch {
      setErrors(["The image upload failed. Keep this tab open and try again."]);
    } finally {
      setUploading(null);
    }
  };

  const saveAll = async (
    silent = false,
    options?: { withinSubmit?: boolean },
  ): Promise<{ seriesId: string; episodes: SeriesWizardEpisode[] } | null> => {
    if (!details.title.trim()) {
      setStep(1);
      setErrors(["Add a series title before saving a draft."]);
      return null;
    }
    const ownsLock = !options?.withinSubmit;
    if (ownsLock) {
      if (actionLockRef.current) return null;
      actionLockRef.current = true;
      setBusy(true);
    }
    setGlobalError(null);
    try {
      const savedSeries = await savePart("series", seriesDraftPayload(seriesId));
      if (savedSeries.seriesId) {
        setSeriesId(savedSeries.seriesId);
        if (!seriesId) window.history.replaceState(null, "", `/submit/series/${savedSeries.seriesId}`);
      }
      if (!savedSeries.ok || !savedSeries.seriesId) {
        setStep(1);
        setGlobalError(savedSeries.error ?? "We couldn't save the series details.");
        if (savedSeries.fieldErrors) setErrors(Object.values(savedSeries.fieldErrors).flat());
        return null;
      }
      const id = savedSeries.seriesId;
      setSeriesId(id);
      const updatedSeasons = [...seasons];
      for (let i = 0; i < updatedSeasons.length; i++) {
        const season = updatedSeasons[i];
        if (!Number.isInteger(season.seasonNumber) || season.seasonNumber < 1) continue;
        const result = await savePart("season", {
          id: season.id,
          seasonNumber: season.seasonNumber,
          title: season.title,
          description: season.description,
          artworkPath: season.artworkPath,
        }, id);
        if (!result.ok) {
          setStep(3);
          setGlobalError(`Season ${season.seasonNumber}: ${result.error ?? "We couldn't save this season."}`);
          if (result.fieldErrors) setErrors(Object.values(result.fieldErrors).flat());
          return null;
        }
        updatedSeasons[i] = { ...season, id: result.seasonId };
        setSeasons([...updatedSeasons]);
      }
      const updatedEpisodes = [...episodes];
      for (let i = 0; i < updatedEpisodes.length; i++) {
        const episode = updatedEpisodes[i];
        if (!episode.title.trim()) continue;
        const season = updatedSeasons.find((item) => item.seasonNumber === episode.seasonNumber);
        const parsed = episodeSchema.safeParse(episodeToInput(episode, season?.id));
        if (!parsed.success) {
          setStep(4);
          setErrors(parsed.error.issues.map((issue) => issue.message));
          return null;
        }
        const result = await savePart("episode", parsed.data, id);
        if (result.episodeId) {
          updatedEpisodes[i] = { ...episode, id: result.episodeId };
          setEpisodes([...updatedEpisodes]);
        }
        if (!result.ok || !result.episodeId) {
          setStep(4);
          setGlobalError(`S${episode.seasonNumber} E${episode.episodeNumber}: ${result.error ?? "We couldn't save this episode draft."}`);
          if (result.fieldErrors) setErrors(Object.values(result.fieldErrors).flat());
          return null;
        }
      }
      setDirty(false);
      const savedTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setSavedAt(savedTime);
      recordDraftSavedTime(`indie:series-draft-saved:${id}`, savedTime);
      if (!silent && !initial.seriesId) window.history.replaceState(null, "", `/submit/series/${id}`);
      return { seriesId: id, episodes: updatedEpisodes };
    } catch {
      setGlobalError("We couldn't save your series right now. Keep this tab open and try again.");
      return null;
    } finally {
      if (ownsLock) {
        actionLockRef.current = false;
        setBusy(false);
      }
    }
  };

  const validateForSubmission = (): string[] => {
    const out: string[] = [];
    const parsedDetails = seriesDetailsSchema.safeParse({
      ...details,
      releaseYear: details.releaseYear ?? 0,
      creators: splitNames(details.creators),
      posterPath,
      backdropPath,
    });
    if (!parsedDetails.success) {
      for (const issue of parsedDetails.error.issues) out.push(issue.message);
    }
    if (seasons.length === 0) out.push("Add at least one season.");
    if (episodes.length === 0) out.push("Add at least one episode.");
    for (const episode of episodes) {
      const label = episode.title.trim() ? `“${episode.title.trim()}”` : `Episode ${episode.episodeNumber}`;
      const input = episodeToInput(episode);
      if (!input.title) out.push(`${label}: title is required.`);
      if (input.synopsis.length < 20) out.push(`${label}: synopsis must be at least 20 characters.`);
      if (!input.runtimeMinutes) out.push(`${label}: runtime is required.`);
      if (!input.viewingUrl) out.push(`${label}: viewing link is required.`);
      if (!input.thumbnailPath) out.push(`${label}: thumbnail is required.`);
      if (input.directors.length < 1) out.push(`${label}: add at least one director credit.`);
      if (!episode.aiVisualUse) out.push(`${label}: ${AI_VISUAL_USE_REQUIRED_ERROR}`);
      if (!rightsDeclarationsComplete(episode.rights)) out.push(`${label}: confirm all rights declarations.`);
      if (!episode.checkbox1) out.push(`${label}: accept the YouTube Distribution Agreement.`);
      if (!episode.checkbox2) out.push(`${label}: confirm you own or control the necessary rights.`);
    }
    if (!guidelinesAccepted) out.push("Confirm that you have read and agree to the submission guidelines.");
    return [...new Set(out)];
  };

  const handleSubmit = async () => {
    const allErrors = validateForSubmission();
    if (allErrors.length > 0) {
      setErrors(allErrors);
      return;
    }
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setErrors([]);
    setGlobalError(null);
    setBusy(true);
    try {
      const saved = await saveAll(true, { withinSubmit: true });
      if (!saved) return;
      const id = saved.seriesId;
      for (const episode of saved.episodes) {
        if (!episode.id) {
          setGlobalError("An episode could not be saved. Please try saving the draft again.");
          return;
        }
        const authResult = await recordWorkAuthorizationAction({
          workType: "episode",
          episodeId: episode.id,
          checkbox1: episode.checkbox1,
          checkbox2: episode.checkbox2,
          rights: episode.rights,
        });
        if (!authResult.ok) {
          setStep(6);
          setGlobalError(`S${episode.seasonNumber} E${episode.episodeNumber}: ${authResult.error ?? "We couldn't record this episode's YouTube distribution authorization."}`);
          if (authResult.fieldErrors) setErrors(Object.values(authResult.fieldErrors).flat());
          return;
        }
      }
      const submitResult = await submitSeriesForReviewAction(id);
      if (!submitResult.ok) {
        setGlobalError(submitResult.message ?? "We couldn't submit the series right now.");
        return;
      }
      trackClientEvent({ type: "submission_complete", path: "/submit/series" });
      router.push(`/dashboard/series/${id}?submitted=1`);
    } catch {
      setGlobalError("We couldn't submit your series right now. Keep this tab open and try again.");
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const addSeason = () => {
    const nextNumber = Math.max(...seasons.map((s) => s.seasonNumber), 0) + 1;
    setSeasons((prev) => [...prev, { localId: crypto.randomUUID(), seasonNumber: nextNumber, title: "", description: "", artworkPath: "" }]);
    markDirty();
  };
  const removeSeason = (localId: string) => {
    setSeasons((prev) => prev.filter((s) => s.localId !== localId));
    markDirty();
  };
  const addEpisode = () => {
    const seasonNumber = seasons[0]?.seasonNumber ?? 1;
    const nextNumber = Math.max(...episodes.filter((e) => e.seasonNumber === seasonNumber).map((e) => e.episodeNumber), 0) + 1;
    setEpisodes((prev) => [...prev, blankEpisode(seasonNumber, nextNumber)]);
    markDirty();
  };
  const removeEpisode = (localId: string) => {
    setEpisodes((prev) => prev.filter((ep) => ep.localId !== localId));
    markDirty();
  };

  const selectedGenreNames = [details.primaryGenreId, ...details.additionalGenreIds]
    .map((id) => genres.find((g) => g.id === id)?.name)
    .filter(Boolean)
    .join(", ");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/films" className="inline-flex items-center gap-2 text-sm text-secondary hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to my projects
        </Link>
        <p className="eyebrow mt-5 flex items-center gap-2"><span className="accent-dot" aria-hidden="true" /> {mode === "new" ? "New series submission" : "Edit series"}</p>
        <h1 className="mt-2 font-display text-3xl leading-tight text-foreground sm:text-4xl">
          {mode === "new" ? "Submit a series" : details.title.trim() ? `Edit “${details.title.trim()}”` : "Edit series"}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-secondary">
          Build your episodic project in seven steps. Save a draft at any time; nothing is public until human moderation approves and staff publish it. Each episode requires its own affirmative YouTube distribution authorization before it can be submitted.
        </p>
      </div>

      {globalError ? <Alert tone="error">{globalError}</Alert> : null}
      {errors.length > 0 ? (
        <Alert tone="warning">
          <ul className="list-disc space-y-1 pl-4 text-xs">
            {errors.slice(0, 8).map((error) => <li key={error}>{error}</li>)}
          </ul>
        </Alert>
      ) : null}
      {effectiveSavedAt ? <Alert tone="success">Draft saved at {effectiveSavedAt}.</Alert> : null}

      <nav aria-label="Series submission steps" className="no-scrollbar flex gap-1 overflow-x-auto pb-1">
        {STEPS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setStep(item.id)}
            aria-current={step === item.id ? "step" : undefined}
            disabled={busy}
            className={`shrink-0 rounded-md border border-transparent px-3 py-2.5 text-xs transition-colors ${step === item.id ? "border-accent/40 bg-elevated text-foreground" : "text-secondary hover:text-foreground"}`}
          >
            {item.id}. {item.label}
          </button>
        ))}
      </nav>

      <Card className="p-5 sm:p-6">
        {step === 1 ? (
          <div className="cinema-enter space-y-5">
            <div>
              <h2 className="font-display text-2xl text-foreground">Series details</h2>
              <p className="mt-1 text-sm text-secondary">Tell audiences what the series is and who makes it.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Series title" htmlFor="seriesTitle" required>
                <Input id="seriesTitle" value={details.title} onChange={(e) => setDetail("title", e.target.value)} maxLength={150} />
              </Field>
              <Field label="Short tagline" htmlFor="seriesTagline" hint="Optional">
                <Input id="seriesTagline" value={details.tagline} onChange={(e) => setDetail("tagline", e.target.value)} maxLength={200} />
              </Field>
            </div>
            <Field label="Synopsis" htmlFor="seriesSynopsis" hint="At least 20 characters" required>
              <Textarea id="seriesSynopsis" rows={4} value={details.synopsis} onChange={(e) => setDetail("synopsis", e.target.value)} maxLength={5000} />
            </Field>
            <Field label="Longer description" htmlFor="seriesDescription" hint="Optional">
              <Textarea id="seriesDescription" rows={3} value={details.description} onChange={(e) => setDetail("description", e.target.value)} maxLength={10000} />
            </Field>
            <div className="grid gap-5 sm:grid-cols-3">
              <Field label="Release year" htmlFor="seriesYear" required>
                <Input id="seriesYear" type="number" min={FILM_LIMITS.minReleaseYear} max={FILM_LIMITS.maxReleaseYear} value={details.releaseYear ?? ""} onChange={(e) => setDetail("releaseYear", e.target.value ? Number(e.target.value) : null)} />
              </Field>
              <Field label="Primary genre" htmlFor="seriesGenre" required>
                <NativeSelect id="seriesGenre" value={details.primaryGenreId} onChange={(e) => setDetail("primaryGenreId", e.target.value)}>
                  <option value="">Choose a genre</option>
                  {genres.map((genre) => <option key={genre.id} value={genre.id}>{genre.name}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Creator / director credit(s)" htmlFor="seriesCreators" hint="Comma-separated" required>
                <Input id="seriesCreators" value={details.creators} onChange={(e) => setDetail("creators", e.target.value)} maxLength={500} />
              </Field>
            </div>
            <fieldset>
              <legend className="text-[13px] font-medium text-foreground">Additional genres <span className="ml-1.5 text-xs font-normal text-muted">Optional</span></legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {genres.filter((g) => g.id !== details.primaryGenreId).map((genre) => {
                  const checked = details.additionalGenreIds.includes(genre.id);
                  return (
                    <label key={genre.id} className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${checked ? "border-accent/60 bg-accent/10 text-foreground" : "border-border text-secondary"}`}>
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={(e) => setDetail("additionalGenreIds", e.target.checked ? [...details.additionalGenreIds, genre.id].slice(0, 4) : details.additionalGenreIds.filter((id) => id !== genre.id))}
                      />
                      {checked ? <Check className="h-3 w-3" aria-hidden="true" /> : null}{genre.name}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Country of production" htmlFor="seriesCountry" required>
                <Input id="seriesCountry" value={details.country} onChange={(e) => setDetail("country", e.target.value)} maxLength={80} />
              </Field>
              <Field label="Primary language" htmlFor="seriesLanguage" required>
                <Input id="seriesLanguage" value={details.language} onChange={(e) => setDetail("language", e.target.value)} maxLength={80} />
              </Field>
              <Field label="Production company" htmlFor="seriesCompany" hint="Optional">
                <Input id="seriesCompany" value={details.productionCompany} onChange={(e) => setDetail("productionCompany", e.target.value)} maxLength={150} />
              </Field>
              <Field label="Official website" htmlFor="seriesWebsite" hint="Optional · https://">
                <Input id="seriesWebsite" type="url" value={details.officialWebsiteUrl} onChange={(e) => setDetail("officialWebsiteUrl", e.target.value)} maxLength={2048} />
              </Field>
              <Field label="Trailer link" htmlFor="seriesTrailer" hint="Optional · YouTube or Vimeo">
                <Input id="seriesTrailer" type="url" value={details.trailerUrl} onChange={(e) => setDetail("trailerUrl", e.target.value)} maxLength={2048} />
              </Field>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="cinema-enter space-y-6">
            <div>
              <h2 className="font-display text-2xl text-foreground">Series artwork</h2>
              <p className="mt-1 text-sm text-secondary">Use real creator-provided artwork; no AI-generated substitute artwork.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              {([
                ["poster", "Series poster", "Required · 2:3 portrait recommended · JPEG/PNG/WebP up to 10 MB", posterPath, setPosterPath],
                ["backdrop", "Series backdrop", "Optional · 16:9 landscape recommended · JPEG/PNG/WebP up to 10 MB", backdropPath, setBackdropPath],
              ] as const).map(([kind, label, hint, path, setPath]) => (
                <div key={kind} className="rounded-md border border-border-subtle bg-surface/50 p-4">
                  <p className="text-[13px] font-medium text-foreground">{label}</p>
                  <p className="mt-1 text-xs text-muted">{hint}</p>
                  {path ? (
                    <img src={previews[path] ?? ""} alt={`${label} preview`} className="mt-3 aspect-video w-full rounded-xs object-cover" />
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-sm border border-border bg-elevated px-3 text-xs font-medium text-foreground">
                      {uploading === `${kind}:series` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                      {path ? `Replace ${kind}` : `Upload ${kind}`}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void uploadImage(kind, file);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    {path ? <Button type="button" variant="ghost" size="sm" onClick={() => setPath("")}>Remove</Button> : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="cinema-enter space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl text-foreground">Seasons</h2>
                <p className="mt-1 text-sm text-secondary">Add one or more seasons. You can add episodes later after launch.</p>
              </div>
              <Button type="button" size="sm" variant="secondary" onClick={addSeason}><Plus className="h-3.5 w-3.5" /> Add season</Button>
            </div>
            {seasons.length === 0 ? <p className="text-sm text-secondary">No seasons yet.</p> : null}
            <div className="space-y-4">
              {seasons.map((season) => (
                <div key={season.localId} className="rounded-md border border-border-subtle bg-surface/50 p-4">
                  <div className="grid gap-4 sm:grid-cols-[110px_1fr_auto] sm:items-end">
                    <Field label="Season #" htmlFor={`season-num-${season.localId}`}>
                      <Input disabled={episodes.some((ep) => ep.id && ep.seasonNumber === season.seasonNumber)} id={`season-num-${season.localId}`} type="number" min={1} value={season.seasonNumber} onChange={(e) => {
                        const seasonNumber = Number(e.target.value);
                        updateSeason(season.localId, (s) => ({ ...s, seasonNumber }));
                        setEpisodes((prev) => prev.map((ep) => ep.seasonNumber === season.seasonNumber ? { ...ep, seasonNumber } : ep));
                      }} />
                    </Field>
                    <Field label="Season title" htmlFor={`season-title-${season.localId}`} hint="Optional">
                      <Input id={`season-title-${season.localId}`} value={season.title} maxLength={150} onChange={(e) => updateSeason(season.localId, (s) => ({ ...s, title: e.target.value }))} />
                    </Field>
                    <Button type="button" variant="ghost" size="sm" onClick={() => removeSeason(season.localId)} disabled={seasons.length <= 1} aria-label="Remove season"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                  <div className="mt-3">
                    <Field label="Season description" htmlFor={`season-desc-${season.localId}`} hint="Optional">
                      <Textarea id={`season-desc-${season.localId}`} rows={2} value={season.description} maxLength={3000} onChange={(e) => updateSeason(season.localId, (s) => ({ ...s, description: e.target.value }))} />
                    </Field>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-sm border border-border bg-elevated px-3 text-xs text-foreground">
                      {uploading === `seasonArtwork:${season.localId}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                      {season.artworkPath ? "Replace season artwork" : "Upload season artwork"}
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadImage("seasonArtwork", f, season.localId); e.target.value = ""; }} />
                    </label>
                    {season.artworkPath ? (
                      <>
                        <img src={previews[season.artworkPath] ?? ""} alt="" className="h-10 w-16 rounded-xs object-cover" />
                        <button type="button" className="text-xs text-muted hover:text-foreground" onClick={() => updateSeason(season.localId, (s) => ({ ...s, artworkPath: "" }))}>Remove</button>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {step === 4 ? (
          <div className="cinema-enter space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl text-foreground">Episodes</h2>
                <p className="mt-1 text-sm text-secondary">Add episodes, thumbnails, viewing sources and credits. Save drafts now and complete rights and authorization steps before submitting.</p>
              </div>
              <Button type="button" size="sm" variant="secondary" onClick={addEpisode}><Plus className="h-3.5 w-3.5" /> Add episode</Button>
            </div>
            {episodes.length === 0 ? <p className="text-sm text-secondary">No episodes yet. Add at least one episode.</p> : null}
            <div className="space-y-5">
              {episodes.map((episode, index) => (
                <div key={episode.localId} className="rounded-md border border-border-subtle bg-surface/50 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="font-display text-lg text-foreground">Episode {index + 1}</h3>
                    <Button type="button" variant="ghost" size="sm" onClick={() => removeEpisode(episode.localId)} aria-label="Remove episode"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Season" htmlFor={`ep-season-${episode.localId}`} hint={episode.id ? "Season is fixed once an episode is saved." : undefined}>
                      <NativeSelect disabled={Boolean(episode.id)} id={`ep-season-${episode.localId}`} value={String(episode.seasonNumber)} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, seasonNumber: Number(e.target.value) }))}>
                        {seasons.map((season) => <option key={season.localId} value={season.seasonNumber}>Season {season.seasonNumber}</option>)}
                      </NativeSelect>
                    </Field>
                    <Field label="Episode #" htmlFor={`ep-num-${episode.localId}`}>
                      <Input id={`ep-num-${episode.localId}`} type="number" min={1} value={episode.episodeNumber} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, episodeNumber: Number(e.target.value) }))} />
                    </Field>
                    <Field label="Runtime (minutes)" htmlFor={`ep-runtime-${episode.localId}`}>
                      <Input id={`ep-runtime-${episode.localId}`} type="number" min={1} value={episode.runtimeMinutes ?? ""} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, runtimeMinutes: e.target.value ? Number(e.target.value) : null }))} />
                    </Field>
                  </div>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <Field label="Episode title" htmlFor={`ep-title-${episode.localId}`} required>
                      <Input id={`ep-title-${episode.localId}`} value={episode.title} maxLength={150} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, title: e.target.value }))} />
                    </Field>
                    <Field label="Release date" htmlFor={`ep-date-${episode.localId}`} hint="Optional · YYYY-MM-DD">
                      <Input id={`ep-date-${episode.localId}`} type="date" value={episode.releaseDate} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, releaseDate: e.target.value }))} />
                    </Field>
                  </div>
                  <div className="mt-4">
                    <Field label="Episode synopsis" htmlFor={`ep-synopsis-${episode.localId}`} hint="At least 20 characters" required>
                      <Textarea id={`ep-synopsis-${episode.localId}`} rows={3} value={episode.synopsis} maxLength={5000} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, synopsis: e.target.value }))} />
                    </Field>
                  </div>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <Field label="Video source URL" htmlFor={`ep-url-${episode.localId}`} hint="https:// YouTube, Vimeo or direct MP4/WebM" required>
                      <Input id={`ep-url-${episode.localId}`} type="url" value={episode.viewingUrl} maxLength={2048} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, viewingUrl: e.target.value }))} />
                    </Field>
                    <div>
                      <p className="text-[13px] font-medium text-foreground">Episode thumbnail <span className="text-accent-hover">*</span></p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-sm border border-border bg-elevated px-3 text-xs text-foreground">
                          {uploading === `thumbnail:${episode.localId}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                          {episode.thumbnailPath ? "Replace thumbnail" : "Upload thumbnail"}
                          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadImage("thumbnail", f, episode.localId); e.target.value = ""; }} />
                        </label>
                        {episode.thumbnailPath ? (
                          <img src={previews[episode.thumbnailPath] ?? ""} alt="" className="h-10 w-16 rounded-xs object-cover" />
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <Field label="Director(s)" htmlFor={`ep-dir-${episode.localId}`} hint="Comma-separated · required" required>
                      <Input id={`ep-dir-${episode.localId}`} value={episode.directors} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, directors: e.target.value }))} />
                    </Field>
                    <Field label="Writer(s)" htmlFor={`ep-writer-${episode.localId}`} hint="Comma-separated · optional">
                      <Input id={`ep-writer-${episode.localId}`} value={episode.writers} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, writers: e.target.value }))} />
                    </Field>
                    <Field label="Producer(s)" htmlFor={`ep-prod-${episode.localId}`} hint="Comma-separated · optional">
                      <Input id={`ep-prod-${episode.localId}`} value={episode.producers} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, producers: e.target.value }))} />
                    </Field>
                    <Field label="Cast" htmlFor={`ep-cast-${episode.localId}`} hint="Comma-separated · optional">
                      <Input id={`ep-cast-${episode.localId}`} value={episode.cast} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, cast: e.target.value }))} />
                    </Field>
                  </div>
                  <div className="mt-4">
                    <Field label="Episode production company" htmlFor={`ep-company-${episode.localId}`} hint="Optional">
                      <Input id={`ep-company-${episode.localId}`} value={episode.productionCompany} maxLength={150} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, productionCompany: e.target.value }))} />
                    </Field>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {step === 5 ? (
          <div className="cinema-enter space-y-5">
            <div>
              <h2 className="font-display text-2xl text-foreground">Rights declarations &amp; AI disclosure</h2>
              <p className="mt-1 text-sm text-secondary">Complete these for each episode. Confirm music, footage, artwork, performances and any other third-party material.</p>
            </div>
            {episodes.length === 0 ? <p className="text-sm text-secondary">Add episodes first.</p> : null}
            {episodes.map((episode, index) => (
              <div key={episode.localId} className="rounded-md border border-border-subtle bg-surface/50 p-4">
                <h3 className="font-display text-lg text-foreground">{episode.title.trim() || `Episode ${index + 1}`}</h3>
                <div className="mt-3 space-y-2">
                  {RIGHTS_DECLARATION_LABELS.map((item) => (
                    <label key={item.key} className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-background/50 p-3">
                      <Checkbox checked={episode.rights[item.key]} onCheckedChange={(checked) => updateEpisode(episode.localId, (ep) => ({ ...ep, rights: { ...ep.rights, [item.key]: checked === true } }))} aria-label={`${item.label} (${episode.title || `Episode ${index + 1}`})`} />
                      <span className="text-sm text-secondary">{item.label}</span>
                    </label>
                  ))}
                </div>
                <div className="mt-3">
                  <Field label="Rights notes" htmlFor={`ep-rights-notes-${episode.localId}`} hint="Optional">
                    <Textarea id={`ep-rights-notes-${episode.localId}`} rows={2} value={episode.rights.notes ?? ""} maxLength={2000} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, rights: { ...ep.rights, notes: e.target.value } }))} />
                  </Field>
                </div>
                <fieldset className="mt-4 rounded-md border border-accent/35 bg-accent/[0.04] p-4">
                  <legend className="px-1 text-sm font-medium text-foreground">Human-Created Film Policy — required</legend>
                  <p className="text-sm text-foreground">{AI_VISUAL_USE_QUESTION}</p>
                  <div className="mt-3 space-y-2">
                    {AI_VISUAL_USE_OPTIONS.map((option) => (
                      <label key={option} className={`flex cursor-pointer items-start gap-3 rounded-sm border p-3 ${episode.aiVisualUse === option ? "border-accent/60 bg-accent/10" : "border-border-subtle bg-surface/60"}`}>
                        <input
                          type="radio"
                          name={`series-ai-${episode.localId}`}
                          checked={episode.aiVisualUse === option}
                          onChange={() => updateEpisode(episode.localId, (ep) => ({ ...ep, aiVisualUse: option, aiVisualUseExplanation: option === "none" ? "" : ep.aiVisualUseExplanation }))}
                          className="mt-1 h-4 w-4 accent-[#D4AF37]"
                        />
                        <span>
                          <span className="block text-sm font-medium text-foreground">{AI_VISUAL_USE_LABELS[option]}</span>
                          <span className="block text-xs text-secondary">{AI_VISUAL_USE_DESCRIPTIONS[option]}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  {episode.aiVisualUse === "minor_supporting" || episode.aiVisualUse === "substantial" ? (
                    <div className="mt-3">
                      <Field label="AI use explanation" htmlFor={`ep-ai-exp-${episode.localId}`} hint="Shared with moderators">
                        <Textarea id={`ep-ai-exp-${episode.localId}`} rows={2} maxLength={2000} value={episode.aiVisualUseExplanation} onChange={(e) => updateEpisode(episode.localId, (ep) => ({ ...ep, aiVisualUseExplanation: e.target.value }))} />
                      </Field>
                    </div>
                  ) : null}
                </fieldset>
              </div>
            ))}
          </div>
        ) : null}

        {step === 6 ? (
          <div className="cinema-enter space-y-5">
            <div>
              <h2 className="font-display text-2xl text-foreground">YouTube distribution agreement</h2>
              <p className="mt-2 text-sm leading-relaxed text-foreground">{YOUTUBE_AGREEMENT_EARLY_DISCLOSURE}</p>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Read the full{" "}
                <Link href={YOUTUBE_AGREEMENT_URL} target="_blank" className="text-foreground underline underline-offset-2">Indie Society YouTube Distribution Agreement</Link>. Each episode requires its own separate affirmative acceptance; accepting for one episode does not authorize any other episode.
              </p>
            </div>
            {episodes.map((episode, index) => (
              <fieldset key={episode.localId} className="space-y-3 rounded-md border border-border-subtle bg-surface/50 p-4">
                <legend className="px-1 font-display text-lg text-foreground">{episode.title.trim() || `Episode ${index + 1}`}</legend>
                <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-background/50 p-3">
                  <Checkbox checked={episode.checkbox1} onCheckedChange={(checked) => updateEpisode(episode.localId, (ep) => ({ ...ep, checkbox1: checked === true }))} aria-label={`Accept YouTube agreement for ${episode.title || `Episode ${index + 1}`}`} />
                  <span className="text-sm leading-relaxed text-secondary">{YOUTUBE_CHECKBOX_1}</span>
                </label>
                <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-background/50 p-3">
                  <Checkbox checked={episode.checkbox2} onCheckedChange={(checked) => updateEpisode(episode.localId, (ep) => ({ ...ep, checkbox2: checked === true }))} aria-label={`Confirm distribution rights for ${episode.title || `Episode ${index + 1}`}`} />
                  <span className="text-sm leading-relaxed text-secondary">{YOUTUBE_CHECKBOX_2}</span>
                </label>
              </fieldset>
            ))}
          </div>
        ) : null}

        {step === 7 ? (
          <div className="cinema-enter space-y-5">
            <div>
              <h2 className="font-display text-2xl text-foreground">Review &amp; submit series</h2>
              <p className="mt-1 text-sm text-secondary">Check the summary below. Submitting records a separate authorization for each episode and sends the completed project to human moderation.</p>
            </div>
            <div className="rounded-md border border-border-subtle bg-surface/50 p-4">
              <h3 className="font-display text-xl text-foreground">{details.title || "Untitled series"}</h3>
              <p className="mt-1 text-xs text-secondary">
                {details.releaseYear ?? "Year TBA"} · {selectedGenreNames || "No genre"} · {seasons.length} season{seasons.length === 1 ? "" : "s"} · {episodes.length} episode{episodes.length === 1 ? "" : "s"} · {details.creators || "No creator credit"}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-secondary">{details.synopsis || "No synopsis yet."}</p>
              <ul className="mt-4 space-y-2 border-t border-border-subtle pt-3 text-xs">
                {episodes.map((episode) => (
                  <li key={episode.localId} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-secondary">S{episode.seasonNumber} E{episode.episodeNumber} · {episode.title || "Untitled episode"}</span>
                    <span className={episode.checkbox1 && episode.checkbox2 && rightsDeclarationsComplete(episode.rights) && episode.aiVisualUse ? "text-success" : "text-accent-hover"}>
                      {episode.checkbox1 && episode.checkbox2 && rightsDeclarationsComplete(episode.rights) && episode.aiVisualUse ? "Authorized" : "Needs declarations / agreement"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-surface/60 p-4">
              <Checkbox
                checked={guidelinesAccepted}
                onCheckedChange={(checked) => {
                  setGuidelinesAccepted(checked === true);
                  markDirty();
                }}
                aria-labelledby="series-guidelines-label"
              />
              <span id="series-guidelines-label" className="text-sm leading-relaxed text-secondary">
                I have read and agree to the{" "}
                <Link href="/submission-guidelines" target="_blank" className="text-foreground underline underline-offset-2">Submission Guidelines</Link>{" "}
                and{" "}
                <Link href="/guidelines" target="_blank" className="text-foreground underline underline-offset-2">Community Guidelines</Link>, including the Human-Created Film Policy.
              </span>
            </label>
            <Button type="button" onClick={() => void handleSubmit()} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {busy ? "Submitting…" : "Submit series for review"}
            </Button>
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-5">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={step === 1 || busy}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            {step < 7 ? (
              <Button type="button" onClick={() => { setErrors([]); setStep((s) => Math.min(7, s + 1)); }} disabled={busy}>
                Next <ArrowRight className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
          <Button type="button" variant="outline" onClick={() => void saveAll()} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save draft
          </Button>
        </div>
      </Card>
    </div>
  );
}

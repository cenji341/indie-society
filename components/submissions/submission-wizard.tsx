"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/misc";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FormMessage, Input, NativeSelect, Textarea } from "@/components/ui/form-controls";
import { createClient } from "@/lib/supabase/client";
import {
  saveFilmDraftAction,
  submitFilmForReviewAction,
  submitRevisionAction,
  type DraftPayload,
} from "@/lib/actions/films";
import { verifyUploadedImageAction } from "@/lib/actions/uploads";
import { recordWorkAuthorizationAction } from "@/lib/actions/authorization";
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
  basicInfoSchema,
  creditsSchema,
  declarationsSchema,
  FILM_LIMITS,
  mediaSchema,
  type CreditsInput,
  type DeclarationsInput,
} from "@/lib/validation/film";
import {
  AI_VISUAL_USE_DESCRIPTIONS,
  AI_VISUAL_USE_DISCLOSURE_NOTE,
  AI_VISUAL_USE_LABELS,
  AI_VISUAL_USE_MINOR_NOTE,
  AI_VISUAL_USE_OPTIONS,
  AI_VISUAL_USE_QUESTION,
  AI_VISUAL_USE_REQUIRED_ERROR,
  AI_VISUAL_USE_SUBSTANTIAL_WARNING,
  HUMAN_CREATED_FILM_POLICY_STATEMENT,
  HUMAN_CREATED_FILM_POLICY_VERSION,
  HUMAN_CREATED_FILM_SHORT_EXPLANATION,
} from "@/lib/policy/ai-visuals";
import {
  extractDocumentedDisclosure,
  revisionNeedsUpdatedDisclosure,
  type RevisionPolicyBaseline,
} from "@/lib/policy/revision-disclosure";
import {
  IMAGE_EXTENSIONS,
  IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  MAX_STILLS,
  type AllowedImageMime,
} from "@/lib/utils/storage";
import type { Genre } from "@/types/domain";
import { useUnsavedChangesWarning } from "./use-unsaved-changes";
import { recordDraftSavedTime, useDraftSavedTime } from "./use-draft-saved-time";

export interface WizardInitial {
  title: string;
  tagline: string;
  synopsis: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  primaryGenreId: string;
  additionalGenreIds: string[];
  country: string;
  language: string;
  credits: CreditsInput;
  productionCompany: string;
  releaseInfo: string;
  filmmakerNote: string;
  posterPath: string;
  stills: Array<{ id: string; storagePath: string; altText: string }>;
  trailerUrl: string;
  viewingUrl: string;
  officialWebsiteUrl: string;
  declarations: DeclarationsInput;
  creativeProcessNotes: string;
  /** Existing Submission Guidelines acceptance retained for ordinary revisions. */
  guidelinesAccepted?: boolean;
}

interface WizardState {
  basic: {
    title: string;
    tagline: string;
    synopsis: string;
    releaseYear: number | null;
    runtimeMinutes: number | null;
    primaryGenreId: string;
    additionalGenreIds: string[];
    country: string;
    language: string;
  };
  credits: CreditsInput;
  media: {
    posterPath: string;
    stills: Array<{ id: string; storagePath: string; altText: string }>;
    trailerUrl: string;
    viewingUrl: string;
    officialWebsiteUrl: string;
  };
  declarations: DeclarationsInput;
  creativeProcessNotes: string;
  releaseInfo: string;
  filmmakerNote: string;
  youtubeRights: RightsDeclarations;
  youtubeCheckbox1: boolean;
  youtubeCheckbox2: boolean;
  guidelinesAccepted: boolean;
  aiDisclosureConfirmed: boolean;
}

const STEPS = [
  { id: 1, label: "Basic information" },
  { id: 2, label: "Credits" },
  { id: 3, label: "Media & links" },
  { id: 4, label: "Declarations" },
  { id: 5, label: "Review & submit" },
];

function initialState(initial: WizardInitial): WizardState {
  return {
    basic: {
      title: initial.title,
      tagline: initial.tagline,
      synopsis: initial.synopsis,
      releaseYear: initial.releaseYear,
      runtimeMinutes: initial.runtimeMinutes,
      primaryGenreId: initial.primaryGenreId,
      additionalGenreIds: initial.additionalGenreIds,
      country: initial.country,
      language: initial.language,
    },
    credits: {
      directors: initial.credits.directors.length > 0 ? initial.credits.directors : [""],
      writers: initial.credits.writers,
      producers: initial.credits.producers,
      cast: initial.credits.cast,
      productionCompany: initial.productionCompany,
    },
    media: {
      posterPath: initial.posterPath,
      stills: initial.stills,
      trailerUrl: initial.trailerUrl,
      viewingUrl: initial.viewingUrl,
      officialWebsiteUrl: initial.officialWebsiteUrl,
    },
    declarations: { ...initial.declarations },
    creativeProcessNotes: initial.creativeProcessNotes,
    releaseInfo: initial.releaseInfo,
    filmmakerNote: initial.filmmakerNote ?? "",
    youtubeRights: { ...EMPTY_RIGHTS_DECLARATIONS },
    youtubeCheckbox1: false,
    youtubeCheckbox2: false,
    guidelinesAccepted: initial.guidelinesAccepted ?? false,
    aiDisclosureConfirmed: false,
  };
}

function normalizeCredits(credits: CreditsInput): CreditsInput {
  return {
    directors: credits.directors.map((v) => v.trim()).filter(Boolean),
    writers: credits.writers.map((v) => v.trim()).filter(Boolean),
    producers: credits.producers.map((v) => v.trim()).filter(Boolean),
    cast: credits.cast.map((v) => v.trim()).filter(Boolean),
    productionCompany: credits.productionCompany.trim(),
  };
}

interface RevisionValidationContext {
  isRevision: boolean;
  requiresUpdatedDisclosure: boolean;
  hasInheritedGuidelines: boolean;
}

function validateStep(
  step: number,
  state: WizardState,
  requiresYoutubeAuthorization = true,
  revision?: RevisionValidationContext,
): string[] {
  const errors: string[] = [];
  if (step === 1) {
    if (state.basic.releaseYear === null) errors.push("Enter a release year.");
    if (state.basic.runtimeMinutes === null) errors.push("Enter a runtime in minutes.");
    if (!state.basic.primaryGenreId) errors.push("Choose a primary genre.");
    if (state.basic.additionalGenreIds.includes(state.basic.primaryGenreId) && state.basic.primaryGenreId) {
      errors.push("The primary genre cannot also be listed as an additional genre.");
    }
    const parsed = basicInfoSchema.safeParse({
      ...state.basic,
      releaseYear: state.basic.releaseYear ?? 0,
      runtimeMinutes: state.basic.runtimeMinutes ?? 0,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const path = issue.path.join(".");
        if (!errors.some((message) => message === issue.message)) errors.push(issue.message);
        void path;
      }
    }
  } else if (step === 2) {
    const parsed = creditsSchema.safeParse(normalizeCredits(state.credits));
    if (!parsed.success) {
      for (const issue of parsed.error.issues) errors.push(issue.message);
    }
  } else if (step === 3) {
    const parsed = mediaSchema.safeParse({
      posterPath: state.media.posterPath,
      stills: state.media.stills.map((still) => ({
        id: still.id,
        storagePath: still.storagePath,
        altText: still.altText.trim(),
      })),
      trailerUrl: state.media.trailerUrl.trim(),
      viewingUrl: state.media.viewingUrl.trim(),
      officialWebsiteUrl: state.media.officialWebsiteUrl.trim(),
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (!errors.includes(issue.message)) errors.push(issue.message);
      }
    }
  } else if (step === 4) {
    const parsed = declarationsSchema.safeParse(state.declarations);
    if (!parsed.success) errors.push("Complete the declarations.");
    if (!state.declarations.isOriginalWork) {
      errors.push("Confirm that this is your original work or that you are authorised to submit it.");
    }
    if (!state.declarations.hasArtworkPermission) {
      errors.push("Confirm that you have permission to use the supplied artwork.");
    }
    if (!state.declarations.aiVisualUse) {
      errors.push(AI_VISUAL_USE_REQUIRED_ERROR);
    } else if (revision?.isRevision && revision.requiresUpdatedDisclosure && !state.aiDisclosureConfirmed) {
      errors.push("Confirm the updated Human-Created Film Policy disclosure for these changes.");
    }
    if (state.creativeProcessNotes.trim().length > FILM_LIMITS.creativeProcessNotesMax) {
      errors.push(
        `Creative process notes must be ${FILM_LIMITS.creativeProcessNotesMax} characters or fewer.`,
      );
    }
    if (requiresYoutubeAuthorization) {
      if (!rightsDeclarationsComplete(state.youtubeRights)) {
        errors.push("Confirm all required rights declarations for YouTube distribution.");
      }
      if (!state.youtubeCheckbox1) errors.push("Accept the Indie Society YouTube Distribution Agreement.");
      if (!state.youtubeCheckbox2) errors.push("Confirm that you own or control the rights necessary to grant YouTube distribution permission.");
    }
  } else if (step === 5) {
    for (const s of [1, 2, 3, 4]) {
      errors.push(...validateStep(s, state, requiresYoutubeAuthorization, revision));
    }
    if (state.releaseInfo.trim().length > FILM_LIMITS.releaseInfoMax) {
      errors.push(`Release information must be ${FILM_LIMITS.releaseInfoMax} characters or fewer.`);
    }
    if (!state.guidelinesAccepted && !revision?.hasInheritedGuidelines) {
      errors.push("Confirm that you have read and agree to the submission guidelines.");
    }
  }
  return [...new Set(errors)];
}

function toDraftPayload(state: WizardState, filmId?: string): DraftPayload {
  return {
    filmId,
    title: state.basic.title.trim(),
    tagline: state.basic.tagline.trim(),
    synopsis: state.basic.synopsis.trim(),
    releaseYear: state.basic.releaseYear,
    runtimeMinutes: state.basic.runtimeMinutes,
    primaryGenreId: state.basic.primaryGenreId || null,
    additionalGenreIds: state.basic.additionalGenreIds.filter((id) => id !== state.basic.primaryGenreId),
    country: state.basic.country.trim(),
    language: state.basic.language.trim(),
    credits: normalizeCredits(state.credits),
    productionCompany: state.credits.productionCompany.trim(),
    releaseInfo: state.releaseInfo.trim(),
    filmmakerNote: state.filmmakerNote.trim(),
    posterPath: state.media.posterPath,
    stills: state.media.stills.map((still) => ({ storagePath: still.storagePath, altText: still.altText.trim() })),
    trailerUrl: state.media.trailerUrl.trim(),
    viewingUrl: state.media.viewingUrl.trim(),
    officialWebsiteUrl: state.media.officialWebsiteUrl.trim(),
    declarations: state.declarations,
    creativeProcessNotes: state.creativeProcessNotes.trim(),
  };
}

function isValidImage(file: File): { ok: true } | { ok: false; error: string } {
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, error: "Use a JPEG, PNG or WebP image. SVG and other formats are not accepted." };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Each image must be 10 MB or smaller." };
  }
  return { ok: true };
}

async function readImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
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

function NameListField({
  label,
  description,
  values,
  onChange,
  placeholder,
  required = false,
  error,
}: {
  label: string;
  description?: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  required?: boolean;
  error?: string;
}) {
  const add = () => {
    if (values.length >= FILM_LIMITS.maxCreditsPerType) return;
    onChange([...values, ""]);
  };
  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-foreground">
          {label}
          {required ? <span className="ml-1 text-accent-hover" aria-hidden="true">*</span> : <span className="ml-1.5 text-xs font-normal text-muted">Optional</span>}
        </span>
      </div>
      {description ? <p className="text-xs leading-relaxed text-muted">{description}</p> : null}
      <div className="space-y-2">
        {values.length === 0 ? (
          <p className="rounded-sm border border-dashed border-border px-3 py-2.5 text-xs text-muted">No entries yet.</p>
        ) : null}
        {values.map((value, index) => (
          <div key={index} className="flex items-center gap-2">
            <Input
              value={value}
              onChange={(event) => {
                const next = [...values];
                next[index] = event.target.value;
                onChange(next);
              }}
              placeholder={placeholder}
              maxLength={120}
              aria-label={`${label} ${index + 1}`}
              aria-invalid={Boolean(error)}
            />
            <button
              type="button"
              onClick={() => onChange(values.filter((_, i) => i !== index))}
              disabled={required && values.length === 1}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-elevated hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
              aria-label={`Remove ${label} ${index + 1}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      {error ? <p className="text-xs text-accent-hover" role="alert">{error}</p> : null}
      <Button type="button" variant="ghost" size="sm" onClick={add} disabled={values.length >= FILM_LIMITS.maxCreditsPerType}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add {label.toLowerCase()}
      </Button>
    </div>
  );
}

export function SubmissionWizard({
  mode,
  filmId: initialFilmId,
  initial,
  genres,
  userId,
  previewUrls,
  isPublished = false,
  hasCurrentAuthorization = false,
  revisionBaseline,
  initialSavedAt = null,
}: {
  mode: "new" | "edit" | "revision";
  filmId?: string;
  initial: WizardInitial;
  genres: Genre[];
  userId: string;
  previewUrls: Record<string, string>;
  isPublished?: boolean;
  hasCurrentAuthorization?: boolean;
  revisionBaseline?: RevisionPolicyBaseline;
  initialSavedAt?: string | null;
}) {
  const router = useRouter();
  const [state, setState] = useState<WizardState>(() => initialState(initial));
  const [filmId, setFilmId] = useState<string | undefined>(initialFilmId);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState<string[]>([]);
  const [draftErrors, setDraftErrors] = useState<Record<string, string[]>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(initialSavedAt);
  const persistedSavedAt = useDraftSavedTime(
    mode !== "revision" && (filmId ?? initialFilmId) ? `indie:draft-saved:${filmId ?? initialFilmId}` : null,
  );
  const effectiveSavedAt = dirty ? savedAt : (savedAt ?? persistedSavedAt ?? initialSavedAt);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [uploadingStill, setUploadingStill] = useState(false);
  const [posterPreview, setPosterPreview] = useState<string | null>(
    initial.posterPath ? previewUrls[initial.posterPath] ?? null : null,
  );
  const [stillPreviews, setStillPreviews] = useState<Record<string, string>>(previewUrls);
  const posterInputRef = useRef<HTMLInputElement>(null);
  const stillInputRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const filesToRevoke = useRef<string[]>([]);
  // Synchronous locks prevent double-click/rapid-tap races before React
  // re-renders the disabled button state.
  const submitLockRef = useRef(false);
  const saveLockRef = useRef(false);

  const isRevision = mode === "revision";
  const requiresYoutubeAuthorization = !isRevision && !hasCurrentAuthorization;
  const busy = saving || submitting || uploadingPoster || uploadingStill;
  const revisionBaselineDisclosure = revisionBaseline ? extractDocumentedDisclosure(revisionBaseline) : null;
  const revisionPolicyProposal = {
    ai_visual_use: state.declarations.aiVisualUse,
    ai_visual_use_explanation: state.declarations.aiVisualUseExplanation,
    is_original_work: state.declarations.isOriginalWork,
    has_artwork_permission: state.declarations.hasArtworkPermission,
  };
  const revisionRequiresUpdatedDisclosure = Boolean(
    isRevision &&
      (!revisionBaseline ||
        !revisionBaselineDisclosure ||
        revisionNeedsUpdatedDisclosure(revisionBaseline, revisionPolicyProposal)),
  );
  const hasInheritedGuidelines = Boolean(isRevision && revisionBaseline?.guidelines_accepted_at);
  const revisionValidation: RevisionValidationContext | undefined = isRevision
    ? {
        isRevision: true,
        requiresUpdatedDisclosure: revisionRequiresUpdatedDisclosure,
        hasInheritedGuidelines,
      }
    : undefined;

  useUnsavedChangesWarning(dirty && !submitting);


  useEffect(() => {
    if (mode === "new") trackClientEvent({ type: "submission_start", path: "/submit" });
  }, [mode]);

  useEffect(() => {
    const files = filesToRevoke.current;
    return () => {
      files.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const update = (updater: (prev: WizardState) => WizardState) => {
    setState(updater);
    setDirty(true);
    setSavedAt(null);
    setGlobalError(null);
    setErrors([]);
    setDraftErrors({});
  };

  const selectedGenreNames = useMemo(() => {
    const ids = [state.basic.primaryGenreId, ...state.basic.additionalGenreIds].filter(Boolean);
    return ids.map((id) => genres.find((genre) => genre.id === id)?.name).filter(Boolean).join(", ");
  }, [state.basic.primaryGenreId, state.basic.additionalGenreIds, genres]);

  const scrollToTop = () => {
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const goToStep = (next: number) => {
    setStep(next);
    setErrors([]);
    setDraftErrors({});
    setGlobalError(null);
    scrollToTop();
  };

  const handleNext = () => {
    const stepErrors = validateStep(step, state, requiresYoutubeAuthorization, revisionValidation);
    if (stepErrors.length > 0) {
      setErrors(stepErrors);
      scrollToTop();
      return;
    }
    if (step < 5) goToStep(step + 1);
  };

  const handleBack = () => {
    if (step > 1) goToStep(step - 1);
  };

  /* ----------------------------- Draft saving ---------------------------- */

  const persistDraft = async (): Promise<string | null> => {
    setDraftErrors({});
    const title = state.basic.title.trim();
    if (!title) {
      setStep(1);
      setErrors(["Add a film title before saving a draft."]);
      setDraftErrors({ title: ["Add a film title before saving a draft."] });
      scrollToTop();
      return null;
    }
    if (title.length > FILM_LIMITS.titleMax) {
      setStep(1);
      const message = `Title must be ${FILM_LIMITS.titleMax} characters or fewer.`;
      setErrors([message]);
      setDraftErrors({ title: [message] });
      scrollToTop();
      return null;
    }
    // Validate URL fields when present so drafts never silently drop them.
    const draftUrlErrors: string[] = [];
    const urlCheck = mediaSchema.safeParse({
      posterPath: "__pending__",
      stills: [],
      trailerUrl: state.media.trailerUrl.trim(),
      viewingUrl: state.media.viewingUrl.trim(),
      officialWebsiteUrl: state.media.officialWebsiteUrl.trim(),
    });
    if (!urlCheck.success) {
      for (const issue of urlCheck.error.issues) {
        if (!issue.path.includes("posterPath")) draftUrlErrors.push(issue.message);
      }
    }
    if (draftUrlErrors.length > 0) {
      setStep(3);
      setErrors([...new Set(draftUrlErrors)]);
      scrollToTop();
      return null;
    }

    if (saveLockRef.current) return null;
    saveLockRef.current = true;
    setSaving(true);
    setGlobalError(null);
    try {
      const result = await saveFilmDraftAction(toDraftPayload(state, filmId));
      // Even a partially saved new draft can return its ID. Reuse it on retries.
      if (result.filmId) {
        setFilmId(result.filmId);
        if (!filmId) window.history.replaceState(null, "", `/submit/${result.filmId}`);
      }
      if (!result.ok || !result.filmId) {
        setGlobalError(result.error ?? "We couldn't save your draft right now. Please try again.");
        if (result.fieldErrors) {
          const fields = result.fieldErrors;
          setDraftErrors(fields);
          setErrors([...new Set(Object.values(fields).flat())]);
          const firstField = Object.keys(fields)[0];
          if (["title", "tagline", "synopsis", "releaseYear", "runtimeMinutes", "primaryGenreId", "additionalGenreIds", "country", "language"].includes(firstField)) setStep(1);
          else if (["credits", "productionCompany"].includes(firstField)) setStep(2);
          else if (["posterPath", "stills", "trailerUrl", "viewingUrl", "officialWebsiteUrl"].includes(firstField)) setStep(3);
          else if (["declarations", "creativeProcessNotes"].includes(firstField)) setStep(4);
          scrollToTop();
        }
        return null;
      }
      setDirty(false);
      const savedTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setSavedAt(savedTime);
      recordDraftSavedTime(`indie:draft-saved:${result.filmId}`, savedTime);
      return result.filmId;
    } catch {
      setGlobalError("We couldn't save your draft right now. Check your connection and try again.");
      return null;
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  const handleSaveDraft = async () => {
    setErrors([]);
    await persistDraft();
  };

  /* ------------------------------ Media uploads -------------------------- */

  const ensureFilmId = async (): Promise<string | null> => {
    if (filmId) return filmId;
    return persistDraft();
  };

  const handlePosterSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrors([]);
    setGlobalError(null);
    const valid = isValidImage(file);
    if (!valid.ok) {
      setErrors([valid.error]);
      return;
    }
    const dims = await readImageDimensions(file);
    if (!dims) {
      setErrors(["That file could not be read as an image. Please choose another file."]);
      return;
    }
    if (dims.width < 300 || dims.height < 450) {
      setErrors(["Poster images must be at least 300 × 450 pixels. A 2:3 portrait image (e.g. 1000 × 1500) works best."]);
      return;
    }
    if (dims.width > 8000 || dims.height > 8000) {
      setErrors(["Poster images must be 8000 pixels or smaller on each side."]);
      return;
    }

    setUploadingPoster(true);
    try {
      const targetFilmId = await ensureFilmId();
      if (!targetFilmId) return; // Keep the actual draft validation or save error.
      const supabase = createClient();
      const ext = IMAGE_EXTENSIONS[file.type as AllowedImageMime];
      const path = `${userId}/${targetFilmId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage
        .from("submission-media")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        setErrors(["The poster upload failed. Check your connection and try again."]);
        return;
      }
      const verified = await verifyUploadedImageAction("submission-media", path);
      if (!verified.ok) {
        setErrors([verified.error ?? "That file is not a valid JPEG, PNG or WebP image."]);
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      filesToRevoke.current.push(objectUrl);
      update((prev) => ({ ...prev, media: { ...prev.media, posterPath: path } }));
      setPosterPreview(objectUrl);
      setDirty(true);
      setSavedAt(null);
    } catch {
      setErrors(["The poster upload failed. Check your connection and try again."]);
    } finally {
      setUploadingPoster(false);
      if (posterInputRef.current) posterInputRef.current.value = "";
    }
  };

  const handleStillSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrors([]);
    setGlobalError(null);
    if (state.media.stills.length >= MAX_STILLS) {
      setErrors([`You can add up to ${MAX_STILLS} stills. Remove one before adding another.`]);
      return;
    }
    const valid = isValidImage(file);
    if (!valid.ok) {
      setErrors([valid.error]);
      return;
    }
    const dims = await readImageDimensions(file);
    if (!dims) {
      setErrors(["That file could not be read as an image. Please choose another file."]);
      return;
    }
    if (dims.width < 640 || dims.height < 360) {
      setErrors(["Still images must be at least 640 × 360 pixels. 16:9 landscape stills work best."]);
      return;
    }
    if (dims.width > 8000 || dims.height > 8000) {
      setErrors(["Still images must be 8000 pixels or smaller on each side."]);
      return;
    }

    setUploadingStill(true);
    try {
      const targetFilmId = await ensureFilmId();
      if (!targetFilmId) return; // Keep the actual draft validation or save error.
      const supabase = createClient();
      const ext = IMAGE_EXTENSIONS[file.type as AllowedImageMime];
      const path = `${userId}/${targetFilmId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage
        .from("submission-media")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        setErrors(["The still upload failed. Check your connection and try again."]);
        return;
      }
      const verified = await verifyUploadedImageAction("submission-media", path);
      if (!verified.ok) {
        setErrors([verified.error ?? "That file is not a valid JPEG, PNG or WebP image."]);
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      filesToRevoke.current.push(objectUrl);
      const id = crypto.randomUUID();
      setStillPreviews((prev) => ({ ...prev, [path]: objectUrl }));
      update((prev) => ({
        ...prev,
        media: { ...prev.media, stills: [...prev.media.stills, { id, storagePath: path, altText: "" }] },
      }));
      setDirty(true);
      setSavedAt(null);
    } catch {
      setErrors(["The still upload failed. Check your connection and try again."]);
    } finally {
      setUploadingStill(false);
      if (stillInputRef.current) stillInputRef.current.value = "";
    }
  };

  /* ------------------------------ Final submit --------------------------- */

  const handleFinalSubmit = async () => {
    const allErrors = validateStep(5, state, requiresYoutubeAuthorization, revisionValidation);
    if (allErrors.length > 0) {
      setErrors(allErrors);
      const firstInvalidStep = [1, 2, 3, 4].find(
        (candidate) => validateStep(candidate, state, requiresYoutubeAuthorization, revisionValidation).length > 0,
      );
      setStep(firstInvalidStep ?? 5);
      scrollToTop();
      return;
    }

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setErrors([]);
    setGlobalError(null);
    setSubmitting(true);
    try {
      const payload = toDraftPayload(state, filmId);

      if (isRevision) {
        if (!filmId) {
          setGlobalError("Something went wrong: the film could not be found.");
          return;
        }
        const result = await submitRevisionAction({
          filmId,
          basic: {
            title: payload.title,
            tagline: payload.tagline,
            synopsis: payload.synopsis,
            releaseYear: payload.releaseYear as number,
            runtimeMinutes: payload.runtimeMinutes as number,
            primaryGenreId: payload.primaryGenreId as string,
            additionalGenreIds: payload.additionalGenreIds,
            country: payload.country,
            language: payload.language,
          },
          credits: payload.credits,
          media: {
            posterPath: payload.posterPath,
            stills: payload.stills.map((still, index) => ({
              id: `existing-${index}`,
              storagePath: still.storagePath,
              altText: still.altText,
            })),
            trailerUrl: payload.trailerUrl,
            viewingUrl: payload.viewingUrl,
            officialWebsiteUrl: payload.officialWebsiteUrl,
          },
          declarations: payload.declarations,
          productionCompany: payload.productionCompany,
          releaseInfo: payload.releaseInfo,
          filmmakerNote: payload.filmmakerNote,
          creativeProcessNotes: payload.creativeProcessNotes,
          guidelinesAccepted: state.guidelinesAccepted,
          aiDisclosureConfirmed: state.aiDisclosureConfirmed,
        });
        if (!result.ok) {
          setGlobalError(result.message ?? "We couldn't submit your proposed changes right now. Please try again.");
          return;
        }
        trackClientEvent({ type: "submission_complete", path: "/dashboard/films" });
        router.push(`/dashboard/films/${filmId}?revision_submitted=1`);
        return;
      }

      const savedId = await persistDraft();
      if (!savedId) {
        setGlobalError((prev) => prev ?? "We couldn't save your submission before sending it for review. Please try again.");
        return;
      }
      const reacceptingYoutube =
        state.youtubeCheckbox1 && state.youtubeCheckbox2 && rightsDeclarationsComplete(state.youtubeRights);
      if (requiresYoutubeAuthorization || reacceptingYoutube) {
        const authResult = await recordWorkAuthorizationAction({
          workType: "film",
          filmId: savedId,
          checkbox1: state.youtubeCheckbox1,
          checkbox2: state.youtubeCheckbox2,
          rights: state.youtubeRights,
        });
        if (!authResult.ok) {
          setGlobalError(authResult.error ?? "We couldn't record your YouTube distribution authorization. Please review the checkboxes and try again.");
          return;
        }
      }
      const result = await submitFilmForReviewAction(savedId);
      if (!result.ok) {
        setGlobalError(result.message ?? "We couldn't submit your film right now. Please try again.");
        return;
      }
      trackClientEvent({ type: "submission_complete", path: "/submit" });
      router.push(`/dashboard/films/${savedId}?submitted=1`);
    } catch {
      setGlobalError("We couldn't submit your film right now. Check your connection and try again.");
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  // Keep review errors associated with their actual section and show field-level
  // validation only after an attempted save or continuation.
  const stepErrors = errors.length > 0
    ? STEPS.slice(0, 4).map((item) => ({
        ...item,
        messages: validateStep(item.id, state, requiresYoutubeAuthorization, revisionValidation),
      }))
    : [];
  const basicIssues = basicInfoSchema.safeParse({
    ...state.basic,
    releaseYear: state.basic.releaseYear ?? 0,
    runtimeMinutes: state.basic.runtimeMinutes ?? 0,
  });
  const mediaIssues = mediaSchema.safeParse(state.media);
  const fieldError = (key: string): string | undefined => {
    if (draftErrors[key]?.length) return draftErrors[key][0];
    if (errors.length === 0) return undefined;
    if (key === "releaseYear" && state.basic.releaseYear === null && errors.includes("Enter a release year.")) return "Enter a release year.";
    if (key === "runtimeMinutes" && state.basic.runtimeMinutes === null && errors.includes("Enter a runtime in minutes.")) return "Enter a runtime in minutes.";
    for (const result of [basicIssues, mediaIssues]) {
      if (!result.success) {
        const issue = result.error.issues.find((item) => item.path[0] === key && errors.includes(item.message));
        if (issue) return issue.message;
      }
    }
    return undefined;
  };
  const fieldAccessibility = (key: string, id = key) => ({
    "aria-invalid": Boolean(fieldError(key)),
    "aria-describedby": fieldError(key) ? `${id}-error` : undefined,
  });

  const heading =
    mode === "new"
      ? "Submit a film"
      : isRevision
        ? "Propose changes"
        : state.basic.title.trim()
          ? `Edit “{title}”`.replace("{title}", state.basic.title.trim())
          : "Edit submission";

  return (
    <div ref={topRef} className="space-y-6 scroll-mt-24">
      <div>
        <Link
          href="/dashboard/films"
          className="inline-flex items-center gap-2 rounded-sm text-sm text-secondary transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to my films
        </Link>
        <p className="eyebrow mt-5 flex items-center gap-2">
          <span className="accent-dot" aria-hidden="true" />
          {mode === "new" ? "New submission" : isRevision ? "Revision proposal" : "Edit submission"}
        </p>
        <h1 className="mt-2 font-display text-3xl leading-tight text-foreground sm:text-4xl">{heading}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-secondary">
          {isRevision
            ? "You are proposing changes to an approved film. The current public version stays exactly as it is until a moderator approves your proposal. Submitting replaces any pending proposal for this film."
            : "Build your submission in five steps. Save a draft at any time and pick it up later from My films. Nothing is public until a moderator approves and publishes it."}
        </p>
      </div>

      {/* Official policy shown before the filmmaker begins submitting -------- */}
      <section className="rounded-md border border-accent/35 bg-card p-5 sm:p-6" aria-labelledby="youtube-distribution-disclosure-heading">
        <p className="eyebrow flex items-center gap-2">
          <span className="accent-dot" aria-hidden="true" /> Required distribution authorization
        </p>
        <h2 id="youtube-distribution-disclosure-heading" className="mt-2 font-display text-2xl leading-tight text-foreground">
          YouTube distribution permission is required to submit
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-foreground">{YOUTUBE_AGREEMENT_EARLY_DISCLOSURE}</p>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          The full terms are in the{" "}
          <Link href={YOUTUBE_AGREEMENT_URL} target="_blank" className="text-foreground underline underline-offset-2">
            Indie Society YouTube Distribution Agreement
          </Link>
          . You will accept it affirmatively in Step 4. You can save drafts without accepting, but submission is blocked until both checkboxes and the rights declarations are completed.
        </p>
      </section>

      <section
        aria-labelledby="human-created-film-policy-notice-heading"
        className="rounded-md border border-accent/30 bg-card p-5 sm:p-6"
      >
        <p className="eyebrow flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="accent-dot" aria-hidden="true" />
          <span>Official policy</span>
          <span className="whitespace-nowrap">v{HUMAN_CREATED_FILM_POLICY_VERSION}</span>
        </p>
        <h2 id="human-created-film-policy-notice-heading" className="mt-2 font-display text-2xl leading-tight text-foreground">
          Human-Created Film Policy
        </h2>
        <p className="mt-2 text-sm font-medium leading-relaxed text-foreground">{HUMAN_CREATED_FILM_POLICY_STATEMENT}</p>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-secondary">
          {HUMAN_CREATED_FILM_SHORT_EXPLANATION}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-secondary">
          In Step 4 you will be asked: <strong className="font-medium text-foreground">{AI_VISUAL_USE_QUESTION}</strong>{" "}
          <Link
            href="/submission-guidelines#human-created-films"
            target="_blank"
            className="text-foreground underline underline-offset-2 hover:text-accent-hover"
          >
            Read the full policy and examples of allowed and prohibited AI use
          </Link>
          .
        </p>
      </section>

      {/* Stepper -------------------------------------------------------------- */}
      <nav aria-label="Submission steps" className="rounded-md border border-border-subtle bg-card p-2">
        <ol className="no-scrollbar flex gap-1 overflow-x-auto">
          {STEPS.map((item) => {
            const active = step === item.id;
            return (
              <li key={item.id} className="min-w-[132px] flex-1">
                <button
                  type="button"
                  onClick={() => goToStep(item.id)}
                  disabled={busy}
                  aria-current={active ? "step" : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-sm px-3 py-2.5 text-left text-[13px] transition-colors ${
                    active ? "bg-elevated text-foreground" : "text-secondary hover:bg-elevated/60 hover:text-foreground"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] ${
                      active ? "border-accent bg-accent-strong text-accent-ink" : "border-border text-muted"
                    }`}
                  >
                    {item.id}
                  </span>
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {globalError ? <FormMessage message={globalError} /> : null}
      {errors.length > 0 ? (
        <Alert tone="error">
          <p className="font-medium">Please correct the following issues:</p>
          <ul className="mt-2 space-y-2">
            {errors.map((error) => {
              const section = stepErrors.find((item) => item.messages.includes(error));
              return (
                <li key={error} className="flex flex-wrap items-baseline gap-x-2">
                  {section ? (
                    <button
                      type="button"
                      className="font-medium text-accent-hover underline underline-offset-2"
                      onClick={() => { setStep(section.id); scrollToTop(); }}
                      disabled={busy}
                    >
                      {section.label}
                    </button>
                  ) : null}
                  <span>{error}</span>
                </li>
              );
            })}
          </ul>
        </Alert>
      ) : null}

      <Card className="p-5 sm:p-7">
        <p className="mb-4 text-xs text-muted">Step {step} of {STEPS.length} · Fields marked * are required for final submission.</p>
        {/* Step 1 ------------------------------------------------------------- */}
        {step === 1 ? (
          <div className="cinema-enter space-y-6">
            <div>
              <h2 className="font-display text-2xl text-foreground">Basic information</h2>
              <p className="mt-1 text-sm text-secondary">The essentials audiences see first. Only the title is required to save a draft.</p>
            </div>

            <Field label="Film title" htmlFor="title" error={fieldError("title")} required hint={`${state.basic.title.length}/${FILM_LIMITS.titleMax}`}>
              <Input
                id="title"
                  {...fieldAccessibility("title", "title")}
                value={state.basic.title}
                onChange={(event) => update((prev) => ({ ...prev, basic: { ...prev.basic, title: event.target.value } }))}
                maxLength={FILM_LIMITS.titleMax}
                placeholder="The name of your film"
                autoComplete="off"
              />
            </Field>

            <Field label="Short tagline" htmlFor="tagline" error={fieldError("tagline")} hint="Optional · one line" >
              <Input
                id="tagline"
                  {...fieldAccessibility("tagline", "tagline")}
                value={state.basic.tagline}
                onChange={(event) => update((prev) => ({ ...prev, basic: { ...prev.basic, tagline: event.target.value } }))}
                maxLength={FILM_LIMITS.taglineMax}
                placeholder="A single line that captures the film"
              />
            </Field>

            <Field
              label="Synopsis"
              htmlFor="synopsis" error={fieldError("synopsis")}
              required
              hint={`${state.basic.synopsis.length}/${FILM_LIMITS.synopsisMax} · minimum ${FILM_LIMITS.synopsisMin}`}
            >
              <Textarea
                id="synopsis"
                  {...fieldAccessibility("synopsis", "synopsis")}
                value={state.basic.synopsis}
                onChange={(event) => update((prev) => ({ ...prev, basic: { ...prev.basic, synopsis: event.target.value } }))}
                rows={6}
                maxLength={FILM_LIMITS.synopsisMax}
                placeholder="What is the film about? Avoid spoilers and keep it engaging."
              />
            </Field>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Release year" htmlFor="releaseYear" error={fieldError("releaseYear")} hint="Upcoming releases welcome" required>
                <Input
                  id="releaseYear"
                  {...fieldAccessibility("releaseYear", "releaseYear")}
                  type="number"
                  inputMode="numeric"
                  min={FILM_LIMITS.minReleaseYear}
                  max={FILM_LIMITS.maxReleaseYear}
                  value={state.basic.releaseYear ?? ""}
                  onChange={(event) =>
                    update((prev) => ({
                      ...prev,
                      basic: { ...prev.basic, releaseYear: event.target.value === "" ? null : Number(event.target.value) },
                    }))
                  }
                />
              </Field>
              <Field label="Runtime (minutes)" htmlFor="runtimeMinutes" error={fieldError("runtimeMinutes")} required>
                <Input
                  id="runtimeMinutes"
                  {...fieldAccessibility("runtimeMinutes", "runtimeMinutes")}
                  type="number"
                  inputMode="numeric"
                  min={FILM_LIMITS.runtimeMin}
                  max={FILM_LIMITS.runtimeMax}
                  value={state.basic.runtimeMinutes ?? ""}
                  onChange={(event) =>
                    update((prev) => ({
                      ...prev,
                      basic: { ...prev.basic, runtimeMinutes: event.target.value === "" ? null : Number(event.target.value) },
                    }))
                  }
                />
              </Field>
            </div>

            <Field label="Primary genre" htmlFor="primaryGenre" error={fieldError("primaryGenreId")} required>
              <NativeSelect
                id="primaryGenre"
                  {...fieldAccessibility("primaryGenreId", "primaryGenre")}
                value={state.basic.primaryGenreId}
                onChange={(event) =>
                  update((prev) => ({
                    ...prev,
                    basic: {
                      ...prev.basic,
                      primaryGenreId: event.target.value,
                      additionalGenreIds: prev.basic.additionalGenreIds.filter((id) => id !== event.target.value),
                    },
                  }))
                }
              >
                <option value="">Choose a primary genre</option>
                {genres.map((genre) => (
                  <option key={genre.id} value={genre.id}>
                    {genre.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>

            <fieldset>
              <legend className="text-[13px] font-medium text-foreground">
                Additional genres <span className="ml-1.5 text-xs font-normal text-muted">Optional · up to {FILM_LIMITS.maxAdditionalGenres}</span>
              </legend>
              <div className="mt-3 flex flex-wrap gap-2">
                {genres.map((genre) => {
                  const isPrimary = genre.id === state.basic.primaryGenreId;
                  const checked = state.basic.additionalGenreIds.includes(genre.id);
                  const atLimit = state.basic.additionalGenreIds.length >= FILM_LIMITS.maxAdditionalGenres;
                  return (
                    <label
                      key={genre.id}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] transition-colors ${
                        isPrimary
                          ? "cursor-not-allowed border-border-subtle text-muted opacity-50"
                          : checked
                            ? "border-accent/60 bg-accent/10 text-foreground"
                            : "border-border text-secondary hover:border-secondary/60 hover:text-foreground"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked || isPrimary}
                        disabled={isPrimary || (!checked && atLimit)}
                        onChange={(event) =>
                          update((prev) => ({
                            ...prev,
                            basic: {
                              ...prev.basic,
                              additionalGenreIds: event.target.checked
                                ? [...prev.basic.additionalGenreIds, genre.id]
                                : prev.basic.additionalGenreIds.filter((id) => id !== genre.id),
                            },
                          }))
                        }
                      />
                      {checked ? <Check className="h-3.5 w-3.5 text-accent-hover" aria-hidden="true" /> : null}
                      {genre.name}
                      {isPrimary ? <span className="text-[10px] uppercase tracking-wider">Primary</span> : null}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Country of production" htmlFor="country" error={fieldError("country")} required>
                <Input
                  id="country"
                  {...fieldAccessibility("country", "country")}
                  value={state.basic.country}
                  onChange={(event) => update((prev) => ({ ...prev, basic: { ...prev.basic, country: event.target.value } }))}
                  maxLength={FILM_LIMITS.countryMax}
                  placeholder="e.g. United Kingdom"
                />
              </Field>
              <Field label="Primary language" htmlFor="language" error={fieldError("language")} required>
                <Input
                  id="language"
                  {...fieldAccessibility("language", "language")}
                  value={state.basic.language}
                  onChange={(event) => update((prev) => ({ ...prev, basic: { ...prev.basic, language: event.target.value } }))}
                  maxLength={FILM_LIMITS.languageMax}
                  placeholder="e.g. English"
                />
              </Field>
            </div>
          </div>
        ) : null}

        {/* Step 2 ------------------------------------------------------------- */}
        {step === 2 ? (
          <div className="cinema-enter space-y-7">
            <div>
              <h2 className="font-display text-2xl text-foreground">Credits</h2>
              <p className="mt-1 text-sm text-secondary">
                At least one director is required. Everything else is optional — add the people who should be
                credited.
              </p>
            </div>

            <NameListField
              label="Director"
              required
              description="One or more directors. Required when submitting for review, not when saving your draft."
              error={errors.find((message) => message === "Add at least one director")}
              values={state.credits.directors}
              onChange={(next) => update((prev) => ({ ...prev, credits: { ...prev.credits, directors: next } }))}
              placeholder="Director's name"
            />
            <NameListField
              label="Writer"
              values={state.credits.writers}
              onChange={(next) => update((prev) => ({ ...prev, credits: { ...prev.credits, writers: next } }))}
              placeholder="Writer's name"
            />
            <NameListField
              label="Producer"
              values={state.credits.producers}
              onChange={(next) => update((prev) => ({ ...prev, credits: { ...prev.credits, producers: next } }))}
              placeholder="Producer's name"
            />
            <NameListField
              label="Cast"
              description="Lead and supporting performers."
              values={state.credits.cast}
              onChange={(next) => update((prev) => ({ ...prev, credits: { ...prev.credits, cast: next } }))}
              placeholder="Performer's name"
            />

            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Production company" htmlFor="productionCompany" hint="Optional">
                <Input
                  id="productionCompany"
                  value={state.credits.productionCompany}
                  onChange={(event) => update((prev) => ({ ...prev, credits: { ...prev.credits, productionCompany: event.target.value } }))}
                  maxLength={FILM_LIMITS.productionCompanyMax}
                  placeholder="Studio or collective"
                />
              </Field>
              <Field label="Release information" htmlFor="releaseInfo" hint="Optional">
                <Input
                  id="releaseInfo"
                  value={state.releaseInfo}
                  onChange={(event) => update((prev) => ({ ...prev, releaseInfo: event.target.value }))}
                  maxLength={FILM_LIMITS.releaseInfoMax}
                  placeholder="e.g. Premiered at a local festival, 2025"
                />
              </Field>
            </div>
            <Field label="Filmmaker’s note" htmlFor="filmmakerNote" hint="Optional · shown publicly on your film page after approval">
              <textarea
                id="filmmakerNote"
                value={state.filmmakerNote}
                onChange={(event) => update((prev) => ({ ...prev, filmmakerNote: event.target.value }))}
                maxLength={FILM_LIMITS.filmmakerNoteMax}
                rows={5}
                className="w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground"
                placeholder="Share the story or inspiration behind your film"
              />
            </Field>
          </div>
        ) : null}

        {/* Step 3 ------------------------------------------------------------- */}
        {step === 3 ? (
          <div className="cinema-enter space-y-8">
            <div>
              <h2 className="font-display text-2xl text-foreground">Media &amp; links</h2>
              <p className="mt-1 text-sm text-secondary">
                Upload artwork and add where audiences can watch the film or its trailer. Images are stored
                privately until the film is approved and published.
              </p>
            </div>

            {/* Poster */}
            <section aria-labelledby="poster-heading" className="space-y-3">
              {fieldError("posterPath") ? <p role="alert" className="text-sm text-accent-hover">{fieldError("posterPath")}</p> : null}
              <div>
                <h3 id="poster-heading" className="text-[13px] font-medium text-foreground">
                  Poster <span className="ml-1 text-accent-hover" aria-hidden="true">*</span>
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  JPEG, PNG or WebP · up to 10 MB · at least 300 × 450 px · 2:3 portrait recommended.
                </p>
              </div>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="relative w-[132px] shrink-0 overflow-hidden rounded-xs border border-border bg-surface">
                  <div className="poster-frame">
                    {posterPreview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={posterPreview} alt="Poster preview" className="absolute inset-0 h-full w-full object-cover" />
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted">
                        <ImagePlus className="h-5 w-5" aria-hidden="true" />
                        <span className="text-[11px]">No poster yet</span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="posterFile"
                      className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-sm border border-border bg-elevated px-4 text-sm font-medium text-foreground transition-colors hover:border-[#4A463D] ${busy ? "pointer-events-none opacity-60" : ""}`}
                    >
                      {uploadingPoster ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
                      {state.media.posterPath ? "Replace poster" : "Upload poster"}
                    </label>
                    <input
                      ref={posterInputRef}
                      id="posterFile"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={busy}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        void handlePosterSelected(file);
                      }}
                    />
                  </div>
                  <p className="text-xs text-muted">
                    {uploadingPoster ? "Uploading poster…" : state.media.posterPath ? "Poster uploaded. It will be reviewed with your submission." : "Your poster is required before you can submit. Enter a title and we’ll create a draft automatically when you upload."}
                  </p>
                </div>
              </div>
            </section>

            {/* Stills */}
            <section aria-labelledby="stills-heading" className="space-y-3 border-t border-border-subtle pt-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 id="stills-heading" className="text-[13px] font-medium text-foreground">
                  Film stills <span className="ml-1.5 text-xs font-normal text-muted">Optional · up to {MAX_STILLS}</span>
                </h3>
                <span className="text-xs text-muted">{state.media.stills.length}/{MAX_STILLS} added</span>
              </div>
              <p className="text-xs leading-relaxed text-muted">
                JPEG, PNG or WebP · up to 10 MB each · at least 640 × 360 px. The first still becomes the backdrop
                on your film page.
              </p>
              <div>
                <label
                  htmlFor="stillFile"
                  className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-sm border border-border bg-elevated px-4 text-sm font-medium text-foreground transition-colors hover:border-[#4A463D] ${busy || state.media.stills.length >= MAX_STILLS ? "pointer-events-none opacity-60" : ""}`}
                >
                  {uploadingStill ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
                  {uploadingStill ? "Uploading still…" : "Add a still"}
                </label>
                <input
                  ref={stillInputRef}
                  id="stillFile"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={busy || state.media.stills.length >= MAX_STILLS}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    void handleStillSelected(file);
                  }}
                />
              </div>

              {state.media.stills.length > 0 ? (
                <ul className="grid gap-4 sm:grid-cols-2">
                  {state.media.stills.map((still, index) => {
                    const preview = stillPreviews[still.storagePath];
                    return (
                      <li key={still.id} className="rounded-sm border border-border-subtle bg-surface/60 p-3">
                        <div className="relative aspect-video overflow-hidden rounded-xs bg-elevated">
                          {preview ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={preview} alt="" className="absolute inset-0 h-full w-full object-cover" />
                          ) : (
                            <div className="absolute inset-0 flex items-center justify-center text-xs text-muted">Preview unavailable</div>
                          )}
                        </div>
                        <div className="mt-3 flex items-end gap-2">
                          <div className="min-w-0 flex-1">
                            <label htmlFor={`still-alt-${still.id}`} className="text-xs text-muted">
                              Alt text (describe the image)
                            </label>
                            <Input
                              id={`still-alt-${still.id}`}
                              value={still.altText}
                              maxLength={200}
                              className="mt-1 h-9"
                              placeholder={index === 0 ? "e.g. Two figures on an empty platform at dusk" : "Describe this still"}
                              onChange={(event) =>
                                update((prev) => ({
                                  ...prev,
                                  media: {
                                    ...prev.media,
                                    stills: prev.media.stills.map((item) =>
                                      item.id === still.id ? { ...item, altText: event.target.value } : item,
                                    ),
                                  },
                                }))
                              }
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              update((prev) => ({
                                ...prev,
                                media: { ...prev.media, stills: prev.media.stills.filter((item) => item.id !== still.id) },
                              }))
                            }
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-elevated hover:text-foreground"
                            aria-label={`Remove still ${index + 1}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                        {index === 0 ? <p className="mt-1.5 text-[11px] text-muted">Used as the film page backdrop</p> : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </section>

            {/* Links */}
            <section aria-labelledby="links-heading" className="space-y-5 border-t border-border-subtle pt-7">
              <div>
                <h3 id="links-heading" className="text-[13px] font-medium text-foreground">Links</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  All links must start with https://. YouTube and Vimeo links and direct MP4 / WebM / OGV video
                  file URLs play right inside your Indie Society film page; other links open externally.
                </p>
              </div>
              <Field
                label="Viewing link"
                htmlFor="viewingUrl" error={fieldError("viewingUrl")}
                hint="Optional · YouTube, Vimeo or direct MP4/WebM link"
              >
                <Input
                  id="viewingUrl"
                  {...fieldAccessibility("viewingUrl", "viewingUrl")}
                  type="url"
                  inputMode="url"
                  value={state.media.viewingUrl}
                  onChange={(event) => update((prev) => ({ ...prev, media: { ...prev.media, viewingUrl: event.target.value } }))}
                  maxLength={2048}
                  placeholder="https://vimeo.com/…"
                />
              </Field>
              <Field
                label="Trailer link"
                htmlFor="trailerUrl" error={fieldError("trailerUrl")}
                hint="Optional · YouTube or Vimeo only"
              >
                <Input
                  id="trailerUrl"
                  {...fieldAccessibility("trailerUrl", "trailerUrl")}
                  type="url"
                  inputMode="url"
                  value={state.media.trailerUrl}
                  onChange={(event) => update((prev) => ({ ...prev, media: { ...prev.media, trailerUrl: event.target.value } }))}
                  maxLength={2048}
                  placeholder="https://www.youtube.com/watch?v=…"
                />
              </Field>
              <Field
                label="Official website"
                htmlFor="officialWebsiteUrl" error={fieldError("officialWebsiteUrl")}
                hint="Optional"
              >
                <Input
                  id="officialWebsiteUrl"
                  {...fieldAccessibility("officialWebsiteUrl", "officialWebsiteUrl")}
                  type="url"
                  inputMode="url"
                  value={state.media.officialWebsiteUrl}
                  onChange={(event) => update((prev) => ({ ...prev, media: { ...prev.media, officialWebsiteUrl: event.target.value } }))}
                  maxLength={2048}
                  placeholder="https://your-film-site.com"
                />
              </Field>
            </section>
          </div>
        ) : null}

        {/* Step 4 ------------------------------------------------------------- */}
        {step === 4 ? (
          <div className="cinema-enter space-y-7">
            <div>
              <h2 className="font-display text-2xl text-foreground">Rights &amp; content declarations</h2>
              <p className="mt-1 text-sm text-secondary">
                These answers help moderators review your submission and let audiences make informed choices.
                Please answer honestly.
              </p>
            </div>

            <fieldset className="space-y-4">
              <legend className="text-[13px] font-medium text-foreground">Rights confirmations (required)</legend>
              <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-surface/60 p-4">
                <Checkbox
                  checked={state.declarations.isOriginalWork}
                  onCheckedChange={(checked) =>
                    update((prev) => ({
                      ...prev,
                      aiDisclosureConfirmed: false,
                      declarations: { ...prev.declarations, isOriginalWork: checked === true },
                    }))
                  }
                  aria-labelledby="decl-original-label"
                />
                <span id="decl-original-label" className="text-sm leading-relaxed text-secondary">
                  <strong className="font-medium text-foreground">This film is my original work, or I am authorised by the rights holder to submit it.</strong>{" "}
                  Creating an account does not make me the owner of a film I did not make.
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-surface/60 p-4">
                <Checkbox
                  checked={state.declarations.hasArtworkPermission}
                  onCheckedChange={(checked) =>
                    update((prev) => ({
                      ...prev,
                      aiDisclosureConfirmed: false,
                      declarations: { ...prev.declarations, hasArtworkPermission: checked === true },
                    }))
                  }
                  aria-labelledby="decl-artwork-label"
                />
                <span id="decl-artwork-label" className="text-sm leading-relaxed text-secondary">
                  <strong className="font-medium text-foreground">I have permission to use the poster, stills and other artwork supplied with this submission.</strong>{" "}
                  This includes artwork created by someone else on the production&apos;s behalf.
                </span>
              </label>
            </fieldset>

            <fieldset className="rounded-md border border-accent/35 bg-accent/[0.04] p-4">
              <legend className="px-1 text-sm font-medium text-foreground">
                Human-Created Film Policy{" "}
                {isRevision
                  ? revisionRequiresUpdatedDisclosure
                    ? "· updated confirmation required"
                    : "· inherited from approved film"
                  : "· required"}
              </legend>
              {isRevision ? (
                revisionBaselineDisclosure && !revisionRequiresUpdatedDisclosure ? (
                  <p className="mb-3 rounded-sm border border-success/30 bg-success/10 px-3 py-2 text-xs leading-relaxed text-success">
                    This ordinary revision inherits your approved film&apos;s disclosure:{" "}
                    <strong className="font-medium">
                      {AI_VISUAL_USE_LABELS[revisionBaselineDisclosure.use]}
                    </strong>{" "}
                    under policy v{revisionBaselineDisclosure.policyVersion}. You do not need to accept the
                    Human-Created Film Policy again. Changing the AI answer, explanation or rights confirmations
                    below requires an updated confirmation.
                  </p>
                ) : revisionBaselineDisclosure ? (
                  <p className="mb-3 rounded-sm border border-accent/35 bg-accent/[0.06] px-3 py-2 text-xs leading-relaxed text-secondary">
                    This revision changes your declared AI involvement or rights confirmations, so it requires
                    an updated Human-Created Film Policy disclosure under policy v
                    {HUMAN_CREATED_FILM_POLICY_VERSION}.
                  </p>
                ) : (
                  <p className="mb-3 rounded-sm border border-accent/35 bg-accent/[0.06] px-3 py-2 text-xs leading-relaxed text-secondary">
                    No documented original Human-Created Film Policy disclosure is on record for this approved
                    film. Choose and confirm a current disclosure before submitting this revision.
                  </p>
                )
              ) : null}
              <p id="ai-visual-use-question" className="text-sm font-medium leading-relaxed text-foreground">
                {AI_VISUAL_USE_QUESTION}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-secondary">
                {AI_VISUAL_USE_DISCLOSURE_NOTE}{" "}
                {isRevision && !revisionRequiresUpdatedDisclosure && revisionBaselineDisclosure
                  ? `Inherited policy version ${revisionBaselineDisclosure.policyVersion}.`
                  : `Policy version ${HUMAN_CREATED_FILM_POLICY_VERSION}. Nothing is preselected — choose the answer that best reflects the finished film.`}
              </p>
              <div className="mt-3 space-y-2" role="radiogroup" aria-labelledby="ai-visual-use-question">
                {AI_VISUAL_USE_OPTIONS.map((option) => (
                  <label
                    key={option}
                    className={`flex cursor-pointer items-start gap-3 rounded-sm border p-3.5 transition-colors ${
                      state.declarations.aiVisualUse === option
                        ? "border-accent/60 bg-accent/10"
                        : "border-border-subtle bg-surface/60 hover:border-border"
                    }`}
                  >
                    <input
                      type="radio"
                      name="aiVisualUse"
                      value={option}
                      checked={state.declarations.aiVisualUse === option}
                      onChange={() =>
                        update((prev) => ({
                          ...prev,
                          aiDisclosureConfirmed: false,
                          declarations: {
                            ...prev.declarations,
                            aiVisualUse: option,
                            aiVisualUseExplanation:
                              option === "none" ? "" : prev.declarations.aiVisualUseExplanation,
                          },
                        }))
                      }
                      className="mt-1 h-4 w-4 accent-[#D4AF37]"
                    />
                    <span>
                      <span className="block text-sm font-medium text-foreground">
                        {AI_VISUAL_USE_LABELS[option]}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-secondary">
                        {AI_VISUAL_USE_DESCRIPTIONS[option]}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              {state.declarations.aiVisualUse === "substantial" ? (
                <Alert tone="warning" className="mt-3 text-xs">
                  {AI_VISUAL_USE_SUBSTANTIAL_WARNING}
                </Alert>
              ) : null}
              {state.declarations.aiVisualUse === "minor_supporting" ? (
                <p className="mt-3 text-xs leading-relaxed text-secondary">{AI_VISUAL_USE_MINOR_NOTE}</p>
              ) : null}
              {state.declarations.aiVisualUse === "minor_supporting" ||
              state.declarations.aiVisualUse === "substantial" ? (
                <div className="mt-4">
                  <Field
                    label="AI use explanation (optional)"
                    htmlFor="aiVisualUseExplanation"
                    hint={`Optional · ${state.declarations.aiVisualUseExplanation.length}/${FILM_LIMITS.aiVisualUseExplanationMax} · shared with moderators`}
                  >
                    <Textarea
                      id="aiVisualUseExplanation"
                      value={state.declarations.aiVisualUseExplanation}
                      onChange={(event) =>
                        update((prev) => ({
                          ...prev,
                          aiDisclosureConfirmed: false,
                          declarations: {
                            ...prev.declarations,
                            aiVisualUseExplanation: event.target.value,
                          },
                        }))
                      }
                      rows={3}
                      maxLength={FILM_LIMITS.aiVisualUseExplanationMax}
                      placeholder="Optional: briefly describe what AI was used for in the visual elements (e.g. cleanup, a small incidental background element)."
                    />
                  </Field>
                </div>
              ) : null}
              {isRevision && revisionRequiresUpdatedDisclosure ? (
                <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-sm border border-accent/40 bg-accent/[0.06] p-3.5">
                  <Checkbox
                    checked={state.aiDisclosureConfirmed}
                    onCheckedChange={(checked) =>
                      update((prev) => ({ ...prev, aiDisclosureConfirmed: checked === true }))
                    }
                    aria-labelledby="revision-ai-confirm-label"
                  />
                  <span id="revision-ai-confirm-label" className="text-xs leading-relaxed text-secondary">
                    <strong className="font-medium text-foreground">
                      I confirm this updated Human-Created Film Policy disclosure under policy v
                      {HUMAN_CREATED_FILM_POLICY_VERSION}.
                    </strong>{" "}
                    This confirmation is required because the revision materially changes AI involvement, rights
                    or ownership, or the original disclosure is missing.
                  </span>
                </label>
              ) : null}
              <p className="mt-3 text-xs leading-relaxed text-muted">
                <Link
                  href="/submission-guidelines#human-created-films"
                  target="_blank"
                  className="text-secondary underline underline-offset-2 hover:text-foreground"
                >
                  Read the full Human-Created Film Policy
                </Link>
                . Minor AI assistance does not automatically prevent approval — moderators evaluate the actual
                contribution of AI to the finished film.
              </p>
            </fieldset>

            <Field
              label="Creative process notes"
              htmlFor="creativeProcessNotes"
              hint={`Optional · ${state.creativeProcessNotes.length}/${FILM_LIMITS.creativeProcessNotesMax} · shared with moderators only`}
            >
              <Textarea
                id="creativeProcessNotes"
                value={state.creativeProcessNotes}
                onChange={(event) => update((prev) => ({ ...prev, creativeProcessNotes: event.target.value }))}
                rows={4}
                maxLength={FILM_LIMITS.creativeProcessNotesMax}
                placeholder="Briefly describe how the visuals were made (e.g. practical effects, 3D animation, CGI, digital illustration, photography, compositing, AI-assisted tools)."
              />
            </Field>
            <p className="-mt-4 text-xs leading-relaxed text-muted">
              Never shown publicly. These notes help a human moderator understand your creative process and
              are where you can offer clarification or evidence if a question is ever raised about AI use.
            </p>

            <fieldset className="space-y-4 rounded-md border border-accent/35 bg-accent/[0.04] p-4">
              <legend className="px-1 text-sm font-medium text-foreground">
                YouTube distribution rights &amp; agreement{requiresYoutubeAuthorization ? " — required" : ""}
              </legend>
              {hasCurrentAuthorization && !isRevision ? (
                <p className="rounded-sm border border-success/30 bg-success/10 px-3 py-2 text-xs leading-relaxed text-success">
                  A current YouTube distribution authorization is already recorded for this film. You can leave these
                  declarations unchecked to keep it, or affirmatively complete all declarations and both checkboxes to
                  record a new acceptance.
                </p>
              ) : null}
              <p className="text-xs leading-relaxed text-secondary">
                Confirm you own or control the rights needed for YouTube distribution of this film. These declarations are recorded privately with your authorization evidence and reviewed by staff before any upload.
              </p>
              <div className="space-y-2.5">
                {RIGHTS_DECLARATION_LABELS.map((item) => (
                  <label key={item.key} className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-surface/60 p-3">
                    <Checkbox
                      checked={state.youtubeRights[item.key]}
                      onCheckedChange={(checked) =>
                        update((prev) => ({
                          ...prev,
                          youtubeRights: { ...prev.youtubeRights, [item.key]: checked === true },
                        }))
                      }
                      aria-label={item.label}
                    />
                    <span className="text-sm leading-relaxed text-secondary">{item.label}</span>
                  </label>
                ))}
              </div>
              <Field label="Rights notes" htmlFor="youtubeRightsNotes" hint="Optional · shared with staff reviewers">
                <Textarea
                  id="youtubeRightsNotes"
                  value={state.youtubeRights.notes ?? ""}
                  onChange={(event) =>
                    update((prev) => ({
                      ...prev,
                      youtubeRights: { ...prev.youtubeRights, notes: event.target.value },
                    }))
                  }
                  rows={2}
                  maxLength={2000}
                  placeholder="List any licenses, clearances or third-party material details staff should know."
                />
              </Field>
              <div className="space-y-3 border-t border-border-subtle pt-4">
                <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-surface/60 p-3">
                  <Checkbox
                    id="youtubeAgreementCheckbox1"
                    checked={state.youtubeCheckbox1}
                    onCheckedChange={(checked) => update((prev) => ({ ...prev, youtubeCheckbox1: checked === true }))}
                    aria-labelledby="youtube-checkbox-1-label"
                  />
                  <span id="youtube-checkbox-1-label" className="text-sm leading-relaxed text-secondary">
                    <strong className="font-medium text-foreground">{YOUTUBE_CHECKBOX_1}</strong>{" "}
                    <Link href={YOUTUBE_AGREEMENT_URL} target="_blank" className="text-foreground underline underline-offset-2">
                      Read the full agreement
                    </Link>
                    .
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-surface/60 p-3">
                  <Checkbox
                    id="youtubeAgreementCheckbox2"
                    checked={state.youtubeCheckbox2}
                    onCheckedChange={(checked) => update((prev) => ({ ...prev, youtubeCheckbox2: checked === true }))}
                    aria-labelledby="youtube-checkbox-2-label"
                  />
                  <span id="youtube-checkbox-2-label" className="text-sm leading-relaxed text-secondary">
                    <strong className="font-medium text-foreground">{YOUTUBE_CHECKBOX_2}</strong>
                  </span>
                </label>
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="text-[13px] font-medium text-foreground">Availability &amp; content notes</legend>
              <p className="text-xs leading-relaxed text-muted">
                Tick all statements that apply. Content notes are shown publicly on your film page.
              </p>
              {(
                [
                  ["isPubliclyAvailable", "The film is already publicly available", "For example on Vimeo, YouTube or at a festival. This does not disqualify it."],
                  ["hasMatureContent", "Contains mature content", "Themes or material suitable only for older audiences."],
                  ["hasGraphicViolence", "Contains graphic violence", "Explicit or disturbing violent content."],
                  ["hasSensitiveSubject", "Contains sensitive subject matter", "For example self-harm, abuse or other material that may be distressing."],
                ] as const
              ).map(([key, label, description]) => (
                <label key={key} className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-surface/60 p-4">
                  <Checkbox
                    checked={state.declarations[key]}
                    onCheckedChange={(checked) =>
                      update((prev) => ({ ...prev, declarations: { ...prev.declarations, [key]: checked === true } }))
                    }
                    aria-label={label}
                  />
                  <span className="text-sm leading-relaxed text-secondary">
                    <span className="font-medium text-foreground">{label}</span>
                    <span className="block text-xs text-muted">{description}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          </div>
        ) : null}

        {/* Step 5 ------------------------------------------------------------- */}
        {step === 5 ? (
          <div className="cinema-enter space-y-7">
            <div>
              <h2 className="font-display text-2xl text-foreground">Review &amp; submit</h2>
              <p className="mt-1 text-sm text-secondary">
                Check everything below. You can jump back to any step to make changes — nothing is final until
                you submit.
              </p>
            </div>

            <div className="flex flex-col gap-5 rounded-md border border-border-subtle bg-surface/50 p-4 sm:flex-row sm:p-5">
              <div className="relative w-[124px] shrink-0 overflow-hidden rounded-xs border border-border">
                <div className="poster-frame">
                  {posterPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={posterPreview} alt="Poster preview" className="absolute inset-0 h-full w-full object-cover" />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center p-3 text-center text-xs text-muted">No poster</div>
                  )}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-2xl leading-tight text-foreground">{state.basic.title || "Untitled film"}</h3>
                    {state.basic.tagline ? <p className="mt-1 text-sm italic text-secondary">{state.basic.tagline}</p> : null}
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => goToStep(1)}>Edit</Button>
                </div>
                <p className="mt-2 text-xs text-secondary">
                  {state.basic.releaseYear ?? "Year TBA"} · {state.basic.runtimeMinutes ? `${state.basic.runtimeMinutes} min` : "Runtime TBA"}
                  {selectedGenreNames ? ` · ${selectedGenreNames}` : ""}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {[state.basic.country, state.basic.language].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-3 line-clamp-4 whitespace-pre-line text-[13px] leading-relaxed text-secondary">
                  {state.basic.synopsis || "No synopsis yet."}
                </p>
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="rounded-md border border-border-subtle p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-medium text-foreground">Credits</h3>
                  <Button type="button" variant="ghost" size="sm" onClick={() => goToStep(2)}>Edit</Button>
                </div>
                <dl className="mt-3 space-y-2 text-[13px]">
                  {(
                    [
                      ["Director", normalizeCredits(state.credits).directors],
                      ["Writer", normalizeCredits(state.credits).writers],
                      ["Producer", normalizeCredits(state.credits).producers],
                      ["Cast", normalizeCredits(state.credits).cast],
                    ] as Array<[string, string[]]>
                  )
                    .filter(([, names]) => names.length > 0)
                    .map(([label, names]) => (
                      <div key={label}>
                        <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">{label}</dt>
                        <dd className="mt-0.5 text-secondary">{names.join(", ")}</dd>
                      </div>
                    ))}
                  {state.credits.productionCompany.trim() ? (
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Production company</dt>
                      <dd className="mt-0.5 text-secondary">{state.credits.productionCompany.trim()}</dd>
                    </div>
                  ) : null}
                  {state.filmmakerNote.trim() ? (
                    <div>
                      <dt className="text-xs text-muted">Public filmmaker note</dt>
                      <dd className="mt-0.5 whitespace-pre-line text-secondary">{state.filmmakerNote.trim()}</dd>
                    </div>
                  ) : null}
                  {state.releaseInfo.trim() ? (
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Release information</dt>
                      <dd className="mt-0.5 text-secondary">{state.releaseInfo.trim()}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>

              <div className="rounded-md border border-border-subtle p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-medium text-foreground">Media &amp; links</h3>
                  <Button type="button" variant="ghost" size="sm" onClick={() => goToStep(3)}>Edit</Button>
                </div>
                <dl className="mt-3 space-y-2 text-[13px]">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Poster</dt>
                    <dd className="text-secondary">{state.media.posterPath ? "Uploaded" : "Missing"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Stills</dt>
                    <dd className="text-secondary">{state.media.stills.length} uploaded</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Viewing link</dt>
                    <dd className="truncate text-secondary">{state.media.viewingUrl.trim() || "Not provided"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Trailer</dt>
                    <dd className="truncate text-secondary">{state.media.trailerUrl.trim() || "Not provided"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Official website</dt>
                    <dd className="truncate text-secondary">{state.media.officialWebsiteUrl.trim() || "Not provided"}</dd>
                  </div>
                </dl>
              </div>
            </div>

            {state.media.stills.length > 0 ? (
              <div>
                <h3 className="text-sm font-medium text-foreground">Stills preview</h3>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {state.media.stills.map((still) => {
                    const preview = stillPreviews[still.storagePath];
                    return (
                      <div key={still.id} className="relative aspect-video overflow-hidden rounded-xs border border-border-subtle bg-elevated">
                        {preview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={preview} alt={still.altText || "Film still"} className="absolute inset-0 h-full w-full object-cover" />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="rounded-md border border-border-subtle p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-foreground">Declarations</h3>
                <Button type="button" variant="ghost" size="sm" onClick={() => goToStep(4)}>Edit</Button>
              </div>
              <ul className="mt-3 grid gap-2 text-[13px] sm:grid-cols-2">
                {(
                  [
                    ["Original work / authorised", state.declarations.isOriginalWork],
                    ["Artwork permission", state.declarations.hasArtworkPermission],
                    ["Publicly available elsewhere", state.declarations.isPubliclyAvailable],
                    ["Mature content", state.declarations.hasMatureContent],
                    ["Graphic violence", state.declarations.hasGraphicViolence],
                    ["Sensitive subject matter", state.declarations.hasSensitiveSubject],
                  ] as Array<[string, boolean]>
                ).map(([label, value]) => (
                  <li key={label} className="flex items-center justify-between gap-3">
                    <span className="text-secondary">{label}</span>
                    <span className={value ? "text-foreground" : "text-muted"}>{value ? "Yes" : "No"}</span>
                  </li>
                ))}
                <li className="flex items-start justify-between gap-3 sm:col-span-2">
                  <span className="text-secondary">Generative AI used for visual elements</span>
                  <span className="text-right text-foreground">
                    {state.declarations.aiVisualUse
                      ? AI_VISUAL_USE_LABELS[state.declarations.aiVisualUse]
                      : "Not answered"}
                    {isRevision && !revisionRequiresUpdatedDisclosure && revisionBaselineDisclosure ? (
                      <span className="block text-xs text-muted">
                        Inherited from approved film · policy v{revisionBaselineDisclosure.policyVersion}
                      </span>
                    ) : null}
                  </span>
                </li>
                <li className="flex items-start justify-between gap-3 sm:col-span-2">
                  <span className="text-secondary">YouTube distribution authorization</span>
                  <span className="text-right text-foreground">
                    {state.youtubeCheckbox1 && state.youtubeCheckbox2 && rightsDeclarationsComplete(state.youtubeRights)
                      ? "Accepted — recorded on submit"
                      : hasCurrentAuthorization
                        ? "Current authorization on record"
                        : isRevision
                          ? "Not required for a revision proposal"
                          : "Not accepted"}
                  </span>
                </li>
              </ul>
              {state.declarations.aiVisualUse === "substantial" ? (
                <p className="mt-3 rounded-sm border border-accent/30 bg-accent/[0.05] px-3 py-2 text-xs leading-relaxed text-secondary">
                  {AI_VISUAL_USE_SUBSTANTIAL_WARNING}
                </p>
              ) : null}
              <p className="mt-3 border-t border-border-subtle pt-3 text-xs leading-relaxed text-muted">
                Human-Created Film Policy ·{" "}
                {isRevision && !revisionRequiresUpdatedDisclosure && revisionBaselineDisclosure
                  ? `inherited policy v${revisionBaselineDisclosure.policyVersion}`
                  : `policy v${HUMAN_CREATED_FILM_POLICY_VERSION}`}
                . Your disclosure date and time are stored with the submission.
                {state.declarations.aiVisualUse === "minor_supporting" ? ` ${AI_VISUAL_USE_MINOR_NOTE}` : ""}
                {state.creativeProcessNotes.trim()
                  ? " Creative process notes will be shared with moderators only."
                  : ""}
              </p>
            </div>

            {hasInheritedGuidelines ? (
              <Alert tone="info">
                Your Submission Guidelines acceptance from the approved film remains on record for this revision.
                Ordinary updates inherit it unless the revision requires updated policy confirmations.
              </Alert>
            ) : (
              <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-surface/60 p-4">
                <Checkbox
                  checked={state.guidelinesAccepted}
                  onCheckedChange={(checked) => update((prev) => ({ ...prev, guidelinesAccepted: checked === true }))}
                  aria-labelledby="guidelines-label"
                />
                <span id="guidelines-label" className="text-sm leading-relaxed text-secondary">
                  I have read and agree to the{" "}
                  <Link href="/submission-guidelines" target="_blank" className="text-foreground underline underline-offset-2">
                    Submission Guidelines
                  </Link>{" "}
                  and{" "}
                  <Link href="/guidelines" target="_blank" className="text-foreground underline underline-offset-2">
                    Community Guidelines
                  </Link>
                  , and I confirm the information in this submission is accurate.
                </span>
              </label>
            )}

            {isPublished ? (
              <Alert tone="info">
                If approved, your proposed changes will replace the currently published details and artwork.
                Text and link changes appear immediately on the public page; new artwork is copied to public
                storage as part of approval.
              </Alert>
            ) : null}
          </div>
        ) : null}

        {/* Footer actions ------------------------------------------------------ */}
        <div className="mt-8 flex flex-col gap-3 border-t border-border-subtle pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {!isRevision ? (
              <>
                <Button type="button" variant="secondary" size="sm" onClick={() => void handleSaveDraft()} disabled={busy}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                  {saving ? "Saving…" : "Save draft"}
                </Button>
                <span className="text-xs text-muted" aria-live="polite">
                  {effectiveSavedAt ? (
                    <span className="inline-flex items-center gap-1.5 text-success">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Draft saved at {effectiveSavedAt}
                    </span>
                  ) : dirty ? (
                    "Unsaved changes"
                  ) : filmId ? (
                    "Draft saved"
                  ) : (
                    "Not saved yet"
                  )}
                </span>
              </>
            ) : (
              <span className="text-xs text-muted">
                Proposals are only stored when you submit them for review.
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 sm:justify-end">
            {step > 1 ? (
              <Button type="button" variant="ghost" onClick={handleBack} disabled={busy}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
              </Button>
            ) : null}
            {step < 5 ? (
              <Button type="button" onClick={handleNext} disabled={busy}>
                Continue <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button type="button" onClick={() => void handleFinalSubmit()} disabled={busy}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                {submitting
                  ? isRevision
                    ? "Submitting proposal…"
                    : "Submitting…"
                  : isRevision
                    ? "Submit proposal for review"
                    : "Submit for review"}
              </Button>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

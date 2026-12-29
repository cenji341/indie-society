"use client";
/* eslint-disable @next/next/no-img-element */

import { useRef, useState } from "react";
import { Loader2, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/misc";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/form-controls";
import { createClient } from "@/lib/supabase/client";
import { verifyUploadedImageAction } from "@/lib/actions/uploads";
import { saveEpisodeDraftAction, submitEpisodeForReviewAction } from "@/lib/actions/series";
import { recordWorkAuthorizationAction } from "@/lib/actions/authorization";
import {
  EMPTY_RIGHTS_DECLARATIONS,
  RIGHTS_DECLARATION_LABELS,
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
import { IMAGE_EXTENSIONS, IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, type AllowedImageMime } from "@/lib/utils/storage";
import Link from "next/link";

export function SeriesEpisodeManager({
  seriesId,
  userId,
  seasons,
}: {
  seriesId: string;
  userId: string;
  seasons: Array<{ id: string; seasonNumber: number; title: string | null; nextEpisodeNumber: number }>;
}) {
  const firstSeason = seasons[0];
  const [seasonId, setSeasonId] = useState(firstSeason?.id ?? "");
  const [draftEpisodeId, setDraftEpisodeId] = useState<string>();
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const [episodeNumber, setEpisodeNumber] = useState(firstSeason?.nextEpisodeNumber ?? 1);
  const [title, setTitle] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [runtimeMinutes, setRuntimeMinutes] = useState("");
  const [releaseDate, setReleaseDate] = useState("");
  const [viewingUrl, setViewingUrl] = useState("");
  const [directors, setDirectors] = useState("");
  const [writers, setWriters] = useState("");
  const [producers, setProducers] = useState("");
  const [cast, setCast] = useState("");
  const [thumbnailPath, setThumbnailPath] = useState("");
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null);
  const [rights, setRights] = useState<RightsDeclarations>({ ...EMPTY_RIGHTS_DECLARATIONS });
  const [aiVisualUse, setAiVisualUse] = useState("");
  const [aiExplanation, setAiExplanation] = useState("");
  const [checkbox1, setCheckbox1] = useState(false);
  const [checkbox2, setCheckbox2] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const split = (value: string) => value.split(",").map((v) => v.trim()).filter(Boolean);

  const uploadThumbnail = async (file: File) => {
    setError(null);
    if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
      setError("Use a JPEG, PNG or WebP thumbnail.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Thumbnail must be 10 MB or smaller.");
      return;
    }
    setUploading(true);
    try {
      const supabase = createClient();
      const ext = IMAGE_EXTENSIONS[file.type as AllowedImageMime];
      const path = `${userId}/${seriesId}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("submission-media").upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) {
        setError("The thumbnail upload failed.");
        return;
      }
      const verified = await verifyUploadedImageAction("submission-media", path);
      if (!verified.ok) {
        setError(verified.error ?? "Invalid image.");
        return;
      }
      setThumbnailPath(path);
      setThumbnailPreview(URL.createObjectURL(file));
    } finally {
      setUploading(false);
    }
  };

  const saveEpisode = async (submit: boolean): Promise<string | null> => {
    setError(null);
    setSuccess(null);
    if (!title.trim()) {
      setError("Episode title is required.");
      return null;
    }
    if (saveLock.current || uploading) return null;
    saveLock.current = true;
    setSaving(true);
    try {
      const season = seasons.find((item) => item.id === seasonId) ?? firstSeason;
      const input = {
        id: draftEpisodeId,
        seasonId: season?.id,
        seasonNumber: season?.seasonNumber ?? 1,
        episodeNumber,
        title: title.trim(),
        synopsis: synopsis.trim(),
        runtimeMinutes: runtimeMinutes ? Number(runtimeMinutes) : null,
        releaseDate,
        thumbnailPath,
        viewingUrl: viewingUrl.trim(),
        directors: split(directors),
        writers: split(writers),
        producers: split(producers),
        cast: split(cast),
        productionCompany: "",
        rights,
        aiVisualUse: aiVisualUse as "" | "none" | "minor_supporting" | "substantial",
        aiVisualUseExplanation: aiExplanation,
      };
      const result = await saveEpisodeDraftAction(seriesId, input);
      if (result.episodeId) setDraftEpisodeId(result.episodeId);
      if (!result.ok || !result.episodeId) {
        setError(result.error ?? (result.fieldErrors ? Object.values(result.fieldErrors).flat().join(" ") : "We couldn't save this episode draft."));
        return null;
      }
      if (!submit) {
        setSuccess("Episode draft saved. You can submit it for review once its declarations and agreement are complete.");
        return result.episodeId;
      }
      const missing: string[] = [];
      if (synopsis.trim().length < 20) missing.push("Synopsis must be at least 20 characters.");
      if (!runtimeMinutes) missing.push("Runtime is required.");
      if (!viewingUrl.trim()) missing.push("Viewing URL is required.");
      if (!thumbnailPath) missing.push("Thumbnail is required.");
      if (split(directors).length < 1) missing.push("At least one director credit is required.");
      if (!aiVisualUse) missing.push(AI_VISUAL_USE_REQUIRED_ERROR);
      if (!rightsDeclarationsComplete(rights)) missing.push("Confirm all required rights declarations.");
      if (!checkbox1 || !checkbox2) missing.push("Accept both YouTube distribution agreement checkboxes.");
      if (missing.length > 0) {
        setError(missing.join(" "));
        return result.episodeId;
      }
      const authResult = await recordWorkAuthorizationAction({
        workType: "episode",
        episodeId: result.episodeId,
        checkbox1,
        checkbox2,
        rights,
      });
      if (!authResult.ok) {
        setError(authResult.error ?? "We couldn't record the episode authorization.");
        return result.episodeId;
      }
      const submitResult = await submitEpisodeForReviewAction(result.episodeId);
      if (!submitResult.ok) {
        setError(submitResult.message ?? "We couldn't submit the episode for review.");
        return result.episodeId;
      }
      setSuccess("Episode authorized and submitted for review.");
      setTitle("");
      setSynopsis("");
      setRuntimeMinutes("");
      setReleaseDate("");
      setViewingUrl("");
      setDirectors("");
      setWriters("");
      setProducers("");
      setCast("");
      setThumbnailPath("");
      setThumbnailPreview(null);
      setRights({ ...EMPTY_RIGHTS_DECLARATIONS });
      setAiVisualUse("");
      setAiExplanation("");
      setCheckbox1(false);
      setCheckbox2(false);
      setEpisodeNumber((n) => n + 1);
      setDraftEpisodeId(undefined);
      return result.episodeId;
    } catch {
      setError("We couldn't save or submit this episode. Check your connection and try again.");
      return null;
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-foreground">Add an episode</h2>
          <p className="mt-1 text-xs text-secondary">Add episodes after launch. Each episode is moderated and published separately.</p>
        </div>
        <Plus className="h-4 w-4 text-muted" aria-hidden="true" />
      </div>
      {error ? <Alert tone="error" className="mt-4 text-xs">{error}</Alert> : null}
      {success ? <Alert tone="success" className="mt-4 text-xs">{success}</Alert> : null}
      <div className="mt-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Season" htmlFor="quick-ep-season">
            <NativeSelect disabled={Boolean(draftEpisodeId) || saving} id="quick-ep-season" value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
              {seasons.map((season) => <option key={season.id} value={season.id}>Season {season.seasonNumber}{season.title ? `: ${season.title}` : ""}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Episode #" htmlFor="quick-ep-number">
            <Input id="quick-ep-number" type="number" min={1} value={episodeNumber} onChange={(e) => setEpisodeNumber(Number(e.target.value))} />
          </Field>
          <Field label="Runtime (min)" htmlFor="quick-ep-runtime">
            <Input id="quick-ep-runtime" type="number" min={1} value={runtimeMinutes} onChange={(e) => setRuntimeMinutes(e.target.value)} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Episode title" htmlFor="quick-ep-title" required>
            <Input id="quick-ep-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} />
          </Field>
          <Field label="Release date" htmlFor="quick-ep-date" hint="Optional">
            <Input id="quick-ep-date" type="date" value={releaseDate} onChange={(e) => setReleaseDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Synopsis" htmlFor="quick-ep-synopsis" hint="At least 20 characters" required>
          <Textarea id="quick-ep-synopsis" rows={3} value={synopsis} onChange={(e) => setSynopsis(e.target.value)} maxLength={5000} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Video source URL" htmlFor="quick-ep-url" hint="https://" required>
            <Input id="quick-ep-url" type="url" value={viewingUrl} onChange={(e) => setViewingUrl(e.target.value)} maxLength={2048} />
          </Field>
          <div>
            <p className="text-[13px] font-medium text-foreground">Thumbnail</p>
            <div className="mt-2 flex items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-sm border border-border bg-elevated px-3 text-xs text-foreground">
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                {thumbnailPath ? "Replace thumbnail" : "Upload thumbnail"}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadThumbnail(file); e.target.value = ""; }} />
              </label>
              {thumbnailPreview ? (
                <img src={thumbnailPreview} alt="" className="h-10 w-16 rounded-xs object-cover" />
              ) : null}
            </div>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Director(s)" htmlFor="quick-ep-directors" hint="Comma-separated" required>
            <Input id="quick-ep-directors" value={directors} onChange={(e) => setDirectors(e.target.value)} />
          </Field>
          <Field label="Writer(s)" htmlFor="quick-ep-writers" hint="Comma-separated · optional">
            <Input id="quick-ep-writers" value={writers} onChange={(e) => setWriters(e.target.value)} />
          </Field>
          <Field label="Producer(s)" htmlFor="quick-ep-producers" hint="Comma-separated · optional">
            <Input id="quick-ep-producers" value={producers} onChange={(e) => setProducers(e.target.value)} />
          </Field>
          <Field label="Cast" htmlFor="quick-ep-cast" hint="Comma-separated · optional">
            <Input id="quick-ep-cast" value={cast} onChange={(e) => setCast(e.target.value)} />
          </Field>
        </div>

        <fieldset className="space-y-2 rounded-md border border-border-subtle bg-surface/50 p-4">
          <legend className="px-1 text-sm font-medium text-foreground">Rights declarations — required before submission</legend>
          {RIGHTS_DECLARATION_LABELS.map((item) => (
            <label key={item.key} className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-background/50 p-2.5">
              <Checkbox checked={rights[item.key]} onCheckedChange={(checked) => setRights((prev) => ({ ...prev, [item.key]: checked === true }))} />
              <span className="text-xs leading-relaxed text-secondary">{item.label}</span>
            </label>
          ))}
        </fieldset>

        <fieldset className="space-y-3 rounded-md border border-accent/30 bg-accent/[0.04] p-4">
          <legend className="px-1 text-sm font-medium text-foreground">Human-Created Film Policy — required</legend>
          <p className="text-xs text-foreground">{AI_VISUAL_USE_QUESTION}</p>
          {AI_VISUAL_USE_OPTIONS.map((option) => (
            <label key={option} className={`flex cursor-pointer items-start gap-3 rounded-sm border p-2.5 ${aiVisualUse === option ? "border-accent/60 bg-accent/10" : "border-border-subtle bg-surface/60"}`}>
              <input type="radio" name="quick-ep-ai" checked={aiVisualUse === option} onChange={() => { setAiVisualUse(option); if (option === "none") setAiExplanation(""); }} className="mt-1 h-4 w-4 accent-[#D4AF37]" />
              <span>
                <span className="block text-xs font-medium text-foreground">{AI_VISUAL_USE_LABELS[option]}</span>
                <span className="block text-[11px] text-secondary">{AI_VISUAL_USE_DESCRIPTIONS[option]}</span>
              </span>
            </label>
          ))}
          {aiVisualUse === "minor_supporting" || aiVisualUse === "substantial" ? (
            <Field label="AI use explanation" htmlFor="quick-ep-ai-exp" hint="Shared with moderators">
              <Textarea id="quick-ep-ai-exp" rows={2} value={aiExplanation} onChange={(e) => setAiExplanation(e.target.value)} maxLength={2000} />
            </Field>
          ) : null}
        </fieldset>

        <fieldset className="space-y-3 rounded-md border border-accent/35 bg-card p-4">
          <legend className="px-1 text-sm font-medium text-foreground">YouTube distribution agreement — required for submission</legend>
          <p className="text-xs leading-relaxed text-secondary">
            This acceptance applies only to this episode.{" "}
            <Link href={YOUTUBE_AGREEMENT_URL} target="_blank" className="text-foreground underline">Read the full agreement</Link>.
          </p>
          <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-surface/60 p-3">
            <Checkbox checked={checkbox1} onCheckedChange={(checked) => setCheckbox1(checked === true)} />
            <span className="text-xs leading-relaxed text-secondary">{YOUTUBE_CHECKBOX_1}</span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border-subtle bg-surface/60 p-3">
            <Checkbox checked={checkbox2} onCheckedChange={(checked) => setCheckbox2(checked === true)} />
            <span className="text-xs leading-relaxed text-secondary">{YOUTUBE_CHECKBOX_2}</span>
          </label>
        </fieldset>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => void saveEpisode(false)} disabled={uploading || saving}>
            {uploading || saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save episode draft
          </Button>
          <Button type="button" onClick={() => void saveEpisode(true)} disabled={uploading || saving}>
            {uploading || saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Authorize &amp; submit episode
          </Button>
        </div>
      </div>
    </Card>
  );
}

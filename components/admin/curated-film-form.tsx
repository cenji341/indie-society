"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-controls";
import { saveCuratedFilmAction, type CuratedFormState } from "@/lib/actions/curated";

export interface CuratedFilmFormDefaults {
  filmId: string;
  title: string;
  slug: string;
  tagline: string;
  synopsis: string;
  releaseYear: string;
  runtimeMinutes: string;
  runtimeSeconds: string;
  country: string;
  language: string;
  primaryGenreId: string;
  genreIds: string[];
  productionCompany: string;
  releaseInfo: string;
  posterPath: string;
  hasPoster: boolean;
  viewingUrl: string;
  trailerUrl: string;
  officialWebsiteUrl: string;
  director: string;
  writer: string;
  producer: string;
  cast: string;
  creatorName: string;
  productionStudio: string;
  licenseName: string;
  licenseUrl: string;
  requiredAttribution: string;
  copyrightNotice: string;
  licenseExceptions: string;
  modifications: string;
  originalSourceUrl: string;
  videoSourceUrl: string;
  videoSourceLabel: string;
  evidenceUrl: string;
  evidenceNotes: string;
  noAiEvidence: string;
  aiVisualUse: "none" | "minor_supporting" | "substantial";
  aiVisualUseExplanation: string;
  verifiedOn: string;
  posterSourceUrl: string;
  posterUsageNotes: string;
  stillSourcesJson: string;
  endCreditsNotes: string;
  playbackNotes: string;
  stillCount: number;
}

function fieldError(state: CuratedFormState, key: string): string | undefined {
  return state.fieldErrors?.[key]?.[0];
}

export function CuratedFilmForm({
  genres,
  defaults,
}: {
  genres: Array<{ id: string; name: string }>;
  defaults: CuratedFilmFormDefaults;
}) {
  const router = useRouter();
  const [state, setState] = useState<CuratedFormState>({});
  const [pending, startTransition] = useTransition();
  const isEdit = Boolean(defaults.filmId);

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const result = await saveCuratedFilmAction(state, formData);
      setState(result);
      if (result.ok && result.filmId) {
        if (result.filmId !== defaults.filmId) {
          router.push(`/admin/curated/${result.filmId}`);
        } else {
          router.refresh();
        }
      }
    });
  };

  return (
    <form method="post" onSubmit={onSubmit} encType="multipart/form-data" className="space-y-6">
      <input type="hidden" name="filmId" value={defaults.filmId} />
      <input type="hidden" name="existingPosterPath" value={defaults.posterPath} />

      {state.error ? <FormMessage message={state.error} /> : null}
      {state.ok && state.message ? <FormMessage tone="success" message={state.message} /> : null}

      <section className="rounded-md border border-border-subtle bg-card p-5 sm:p-6">
        <h2 className="font-display text-xl text-foreground">Film details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="title" className="text-[13px] font-medium text-foreground">Title *</label>
            <input id="title" name="title" defaultValue={defaults.title} maxLength={150} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" aria-invalid={Boolean(fieldError(state, "title"))} />
            {fieldError(state, "title") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "title")}</p> : null}
          </div>
          <div>
            <label htmlFor="slug" className="text-[13px] font-medium text-foreground">Slug (optional, auto-generated if blank)</label>
            <input id="slug" name="slug" defaultValue={defaults.slug} maxLength={80} className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
            {fieldError(state, "slug") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "slug")}</p> : null}
          </div>
          <div>
            <label htmlFor="tagline" className="text-[13px] font-medium text-foreground">Tagline</label>
            <input id="tagline" name="tagline" defaultValue={defaults.tagline} maxLength={200} className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="synopsis" className="text-[13px] font-medium text-foreground">Synopsis *</label>
            <textarea id="synopsis" name="synopsis" defaultValue={defaults.synopsis} rows={4} maxLength={5000} required className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm leading-relaxed text-foreground" />
            {fieldError(state, "synopsis") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "synopsis")}</p> : null}
          </div>
          <div>
            <label htmlFor="releaseYear" className="text-[13px] font-medium text-foreground">Release year *</label>
            <input id="releaseYear" name="releaseYear" type="number" min={1888} max={2100} defaultValue={defaults.releaseYear} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="runtimeMinutes" className="text-[13px] font-medium text-foreground">Runtime (minutes) *</label>
              <input id="runtimeMinutes" name="runtimeMinutes" type="number" min={1} max={600} defaultValue={defaults.runtimeMinutes} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
            </div>
            <div>
              <label htmlFor="runtimeSeconds" className="text-[13px] font-medium text-foreground">Exact seconds *</label>
              <input id="runtimeSeconds" name="runtimeSeconds" type="number" min={1} max={36000} defaultValue={defaults.runtimeSeconds} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
            </div>
          </div>
          {fieldError(state, "runtimeSeconds") ? <p role="alert" className="text-xs text-accent-hover sm:col-span-2">{fieldError(state, "runtimeSeconds")}</p> : null}
          <div>
            <label htmlFor="country" className="text-[13px] font-medium text-foreground">Country *</label>
            <input id="country" name="country" defaultValue={defaults.country} maxLength={80} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
          </div>
          <div>
            <label htmlFor="language" className="text-[13px] font-medium text-foreground">Language *</label>
            <input id="language" name="language" defaultValue={defaults.language} maxLength={80} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
          </div>
          <div>
            <label htmlFor="primaryGenreId" className="text-[13px] font-medium text-foreground">Primary genre *</label>
            <select id="primaryGenreId" name="primaryGenreId" defaultValue={defaults.primaryGenreId} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground">
              <option value="">Choose…</option>
              {genres.map((genre) => <option key={genre.id} value={genre.id}>{genre.name}</option>)}
            </select>
            {fieldError(state, "primaryGenreId") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "primaryGenreId")}</p> : null}
          </div>
          <fieldset className="sm:col-span-1">
            <legend className="text-[13px] font-medium text-foreground">Additional genres</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {genres.map((genre) => (
                <label key={genre.id} className="inline-flex items-center gap-1.5 rounded-xs border border-border px-2 py-1 text-xs text-secondary">
                  <input type="checkbox" name="genreIds" value={genre.id} defaultChecked={defaults.genreIds.includes(genre.id)} className="accent-[#D4AF37]" />
                  {genre.name}
                </label>
              ))}
            </div>
            {fieldError(state, "genreIds") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "genreIds")}</p> : null}
          </fieldset>
          <div>
            <label htmlFor="productionCompany" className="text-[13px] font-medium text-foreground">Production company on film record *</label>
            <input id="productionCompany" name="productionCompany" defaultValue={defaults.productionCompany} maxLength={150} className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
          </div>
          <div>
            <label htmlFor="releaseInfo" className="text-[13px] font-medium text-foreground">Release information</label>
            <input id="releaseInfo" name="releaseInfo" defaultValue={defaults.releaseInfo} maxLength={500} className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
          </div>
        </div>
      </section>

      <section className="rounded-md border border-border-subtle bg-card p-5 sm:p-6">
        <h2 className="font-display text-xl text-foreground">Media, playback &amp; links</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Poster and stills are private uploads; the existing publishing action copies them to public buckets only after staff approval and publication.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="viewingUrl" className="text-[13px] font-medium text-foreground">Verified full-film viewing URL * (YouTube / Vimeo / direct HTTPS video)</label>
            <input id="viewingUrl" name="viewingUrl" type="url" defaultValue={defaults.viewingUrl} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
            {fieldError(state, "viewingUrl") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "viewingUrl")}</p> : null}
          </div>
          <div>
            <label htmlFor="trailerUrl" className="text-[13px] font-medium text-foreground">Trailer URL (YouTube/Vimeo, optional)</label>
            <input id="trailerUrl" name="trailerUrl" type="url" defaultValue={defaults.trailerUrl} className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
          </div>
          <div>
            <label htmlFor="officialWebsiteUrl" className="text-[13px] font-medium text-foreground">Official website URL (optional; defaults to original source)</label>
            <input id="officialWebsiteUrl" name="officialWebsiteUrl" type="url" defaultValue={defaults.officialWebsiteUrl} className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
          </div>
          <div>
            <label htmlFor="posterFile" className="text-[13px] font-medium text-foreground">Poster image {defaults.hasPoster ? "(leave blank to keep existing)" : "*"}</label>
            <input id="posterFile" name="posterFile" type="file" accept="image/jpeg,image/png,image/webp" className="mt-1.5 block w-full text-xs text-secondary file:mr-3 file:rounded-sm file:border-0 file:bg-elevated file:px-3 file:py-2 file:text-xs file:text-foreground" />
            {defaults.hasPoster ? <p className="mt-1 text-[11px] text-muted">Current private poster: {defaults.posterPath}</p> : null}
            {fieldError(state, "posterFile") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "posterFile")}</p> : null}
          </div>
          <div>
            <label htmlFor="stillFiles" className="text-[13px] font-medium text-foreground">Film stills (up to 8; uploading replaces existing{defaults.stillCount > 0 ? `; ${defaults.stillCount} current` : ""})</label>
            <input id="stillFiles" name="stillFiles" type="file" accept="image/jpeg,image/png,image/webp" multiple className="mt-1.5 block w-full text-xs text-secondary file:mr-3 file:rounded-sm file:border-0 file:bg-elevated file:px-3 file:py-2 file:text-xs file:text-foreground" />
            {fieldError(state, "stillFiles") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "stillFiles")}</p> : null}
          </div>
        </div>
      </section>

      <section className="rounded-md border border-border-subtle bg-card p-5 sm:p-6">
        <h2 className="font-display text-xl text-foreground">Credits</h2>
        <p className="mt-1 text-xs text-muted">Separate multiple names with commas. Director is required.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {[
            ["director", "Director(s) *", defaults.director],
            ["writer", "Writer(s)", defaults.writer],
            ["producer", "Producer(s)", defaults.producer],
            ["cast", "Cast", defaults.cast],
          ].map(([name, label, value]) => (
            <div key={name}>
              <label htmlFor={name} className="text-[13px] font-medium text-foreground">{label}</label>
              <input id={name} name={name} defaultValue={value} required={name === "director"} className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
              {fieldError(state, name) ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, name)}</p> : null}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-md border border-border-subtle bg-card p-5 sm:p-6">
        <h2 className="font-display text-xl text-foreground">License, attribution &amp; provenance</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {[
            ["creatorName", "Original creator *", defaults.creatorName],
            ["productionStudio", "Production studio *", defaults.productionStudio],
            ["licenseName", "Exact license name/version *", defaults.licenseName],
            ["licenseUrl", "License URL *", defaults.licenseUrl],
            ["originalSourceUrl", "Original project/source URL *", defaults.originalSourceUrl],
            ["videoSourceUrl", "Verified full-film video source URL * (must match viewing URL)", defaults.videoSourceUrl],
            ["videoSourceLabel", "Video source label *", defaults.videoSourceLabel],
            ["evidenceUrl", "License evidence URL *", defaults.evidenceUrl],
            ["verifiedOn", "Date verified *", defaults.verifiedOn],
          ].map(([name, label, value]) => (
            <div key={name} className={name === "videoSourceUrl" || name === "videoSourceLabel" ? "sm:col-span-2" : undefined}>
              <label htmlFor={name} className="text-[13px] font-medium text-foreground">{label}</label>
              <input id={name} name={name} type={name === "verifiedOn" ? "date" : name.endsWith("Url") ? "url" : "text"} defaultValue={value} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
              {fieldError(state, name) ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, name)}</p> : null}
            </div>
          ))}
          <div className="sm:col-span-2">
            <label htmlFor="requiredAttribution" className="text-[13px] font-medium text-foreground">Required attribution wording *</label>
            <textarea id="requiredAttribution" name="requiredAttribution" defaultValue={defaults.requiredAttribution} rows={2} required className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground" />
            {fieldError(state, "requiredAttribution") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "requiredAttribution")}</p> : null}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="copyrightNotice" className="text-[13px] font-medium text-foreground">Copyright notice *</label>
            <input id="copyrightNotice" name="copyrightNotice" defaultValue={defaults.copyrightNotice} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
          </div>
          <div>
            <label htmlFor="licenseExceptions" className="text-[13px] font-medium text-foreground">License exceptions/exclusions</label>
            <textarea id="licenseExceptions" name="licenseExceptions" defaultValue={defaults.licenseExceptions} rows={3} className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground" />
          </div>
          <div>
            <label htmlFor="modifications" className="text-[13px] font-medium text-foreground">Modifications/disclosure</label>
            <textarea id="modifications" name="modifications" defaultValue={defaults.modifications} rows={3} className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="evidenceNotes" className="text-[13px] font-medium text-foreground">Evidence notes *</label>
            <textarea id="evidenceNotes" name="evidenceNotes" defaultValue={defaults.evidenceNotes} rows={3} required className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground" />
            {fieldError(state, "evidenceNotes") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "evidenceNotes")}</p> : null}
          </div>
        </div>
      </section>

      <section className="rounded-md border border-border-subtle bg-card p-5 sm:p-6">
        <h2 className="font-display text-xl text-foreground">Artwork sources, visual authorship &amp; verification</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="posterSourceUrl" className="text-[13px] font-medium text-foreground">Poster/backdrop source URL *</label>
            <input id="posterSourceUrl" name="posterSourceUrl" type="url" defaultValue={defaults.posterSourceUrl} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground" />
            {fieldError(state, "posterSourceUrl") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "posterSourceUrl")}</p> : null}
          </div>
          <div>
            <label htmlFor="posterUsageNotes" className="text-[13px] font-medium text-foreground">Poster/still usage &amp; modification notes *</label>
            <textarea id="posterUsageNotes" name="posterUsageNotes" defaultValue={defaults.posterUsageNotes} rows={2} required className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground" />
            {fieldError(state, "posterUsageNotes") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "posterUsageNotes")}</p> : null}
          </div>
          <div className="sm:col-span-2 rounded-sm border border-border-subtle bg-surface/50 p-3.5">
            <p className="text-[13px] font-medium text-foreground">Human-Created Film Policy disclosure</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Record what is known about generative AI in the film&apos;s visual elements. Do not block a film solely
              because exhaustive zero-AI proof is unavailable; record the available authorship information and
              evaluate the actual contribution of AI to the finished film.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="aiVisualUse" className="text-[13px] font-medium text-foreground">Generative AI in visual elements *</label>
                <select id="aiVisualUse" name="aiVisualUse" defaultValue={defaults.aiVisualUse} required className="mt-1.5 h-10 w-full rounded-sm border border-border bg-surface px-3 text-sm text-foreground">
                  <option value="none">No known AI-generated visual content</option>
                  <option value="minor_supporting">Minor supporting AI elements</option>
                  <option value="substantial">Substantial AI-generated visual content</option>
                </select>
                {fieldError(state, "aiVisualUse") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "aiVisualUse")}</p> : null}
              </div>
              <div>
                <label htmlFor="aiVisualUseExplanation" className="text-[13px] font-medium text-foreground">AI use explanation (optional)</label>
                <textarea id="aiVisualUseExplanation" name="aiVisualUseExplanation" defaultValue={defaults.aiVisualUseExplanation} rows={2} maxLength={2000} className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground" />
                {fieldError(state, "aiVisualUseExplanation") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "aiVisualUseExplanation")}</p> : null}
              </div>
            </div>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="noAiEvidence" className="text-[13px] font-medium text-foreground">Visual authorship &amp; AI disclosure notes *</label>
            <textarea id="noAiEvidence" name="noAiEvidence" defaultValue={defaults.noAiEvidence} rows={3} required placeholder="Available information about who made the visuals and how, and whether any generative AI was used. Note gaps or unknowns honestly." className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground" />
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Do not demand exhaustive proof of zero AI involvement. Still verify licensing, attribution and
              available information about visual authorship.
            </p>
            {fieldError(state, "noAiEvidence") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "noAiEvidence")}</p> : null}
          </div>
          <div>
            <label htmlFor="endCreditsNotes" className="text-[13px] font-medium text-foreground">End credits verification notes</label>
            <textarea id="endCreditsNotes" name="endCreditsNotes" defaultValue={defaults.endCreditsNotes} rows={2} className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground" />
          </div>
          <div>
            <label htmlFor="playbackNotes" className="text-[13px] font-medium text-foreground">Playback test notes (CORS, controls, seek, audio, mobile)</label>
            <textarea id="playbackNotes" name="playbackNotes" defaultValue={defaults.playbackNotes} rows={2} className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="stillSourcesJson" className="text-[13px] font-medium text-foreground">
              Still artwork sources JSON array (leave blank when editing to preserve existing)
            </label>
            <textarea id="stillSourcesJson" name="stillSourcesJson" defaultValue={defaults.stillSourcesJson} rows={4} className="mt-1.5 w-full rounded-sm border border-border bg-surface px-3 py-2 font-mono text-xs text-foreground" placeholder='[{"source_url":"https://...","usage_notes":"Official licensed still; resized for web."}]' />
            {fieldError(state, "stillSourcesJson") ? <p role="alert" className="mt-1 text-xs text-accent-hover">{fieldError(state, "stillSourcesJson")}</p> : null}
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          {pending ? "Saving curated record…" : isEdit ? "Save curated record" : "Create private curated draft"}
        </Button>
        <p className="text-xs leading-relaxed text-muted">
          Saving keeps the record private. After saving, an administrator must submit it for human moderation; approval and publication are separate logged actions.
        </p>
      </div>
    </form>
  );
}

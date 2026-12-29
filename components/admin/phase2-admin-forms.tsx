"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/form-controls";
import {
  moderateEpisodeAction,
  moderateSeriesAction,
  publishEpisodeAction,
  publishSeriesAction,
  resolveRemovalRequestAction,
  unpublishEpisodeAction,
  unpublishSeriesAction,
} from "@/lib/actions/admin-series";
import {
  completeManualYoutubeRemovalAction,
  completeYoutubeRemovalAction,
  disconnectYoutubeAction,
  initiateYoutubeUploadAction,
  linkManualYoutubeUploadAction,
  markYoutubeReadyAction,
  publishManualYoutubeUploadAction,
  publishYoutubeUploadAction,
  prepareManualYoutubeUploadAction,
  confirmManualYoutubeRightsAction,
  recordManualYoutubeQualityAction,
  queueManualYoutubeUploadAction,
  queueYoutubeUploadAction,
  refreshYoutubeDescriptionAction,
  saveYoutubeMetadataAction,
  unpublishManualYoutubeUploadAction,
  unpublishYoutubeUploadAction,
} from "@/lib/actions/youtube";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function useActionSubmission(action: (prev: any, formData: FormData) => Promise<any>) {
  const router = useRouter();
  const [state, setState] = useState<{ success?: string; error?: string; fieldErrors?: Record<string, string[]> }>({});
  const [pending, startTransition] = useTransition();
  const submit = (formData: FormData) => {
    setState({});
    startTransition(async () => {
      const result = await action({}, formData);
      setState(result ?? {});
      if (result?.success) router.refresh();
    });
  };
  return { state, pending, submit };
}

function Feedback({ state }: { state: { success?: string; error?: string } }) {
  if (state.error) return <Alert tone="error" className="mt-3 text-xs">{state.error}</Alert>;
  if (state.success) return <Alert tone="success" className="mt-3 text-xs">{state.success}</Alert>;
  return null;
}

export function SeriesModerationForm({ seriesId }: { seriesId: string }) {
  const { state, pending, submit } = useActionSubmission(moderateSeriesAction);
  return (
    <form
      method="post"
      onSubmit={(event) => { event.preventDefault(); submit(new FormData(event.currentTarget)); }}
      className="space-y-3"
    >
      <input type="hidden" name="seriesId" value={seriesId} />
      <Field label="Decision" htmlFor={`series-decision-${seriesId}`}>
        <NativeSelect id={`series-decision-${seriesId}`} name="decision" defaultValue="approved">
          <option value="approved">Approve series</option>
          <option value="changes_requested">Request changes</option>
          <option value="rejected">Reject</option>
        </NativeSelect>
      </Field>
      <Field label="Filmmaker feedback" htmlFor={`series-feedback-${seriesId}`} hint="Required for changes/rejection">
        <Textarea id={`series-feedback-${seriesId}`} name="filmmakerFeedback" rows={2} maxLength={4000} />
      </Field>
      <Field label="Private staff notes" htmlFor={`series-private-${seriesId}`} hint="Never shown to creators">
        <Textarea id={`series-private-${seriesId}`} name="privateNotes" rows={2} maxLength={4000} />
      </Field>
      <Field label="Reason" htmlFor={`series-reason-${seriesId}`} hint="Optional internal reason">
        <Input id={`series-reason-${seriesId}`} name="reason" maxLength={4000} />
      </Field>
      <Button type="submit" size="sm" disabled={pending}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Record series decision</Button>
      <Feedback state={state} />
    </form>
  );
}

export function EpisodeModerationForm({ episodeId }: { episodeId: string }) {
  const { state, pending, submit } = useActionSubmission(moderateEpisodeAction);
  return (
    <form
      method="post"
      onSubmit={(event) => { event.preventDefault(); submit(new FormData(event.currentTarget)); }}
      className="space-y-3"
    >
      <input type="hidden" name="episodeId" value={episodeId} />
      <Field label="Decision" htmlFor={`episode-decision-${episodeId}`}>
        <NativeSelect id={`episode-decision-${episodeId}`} name="decision" defaultValue="approved">
          <option value="approved">Approve episode</option>
          <option value="changes_requested">Request changes</option>
          <option value="rejected">Reject</option>
        </NativeSelect>
      </Field>
      <Field label="Filmmaker feedback" htmlFor={`episode-feedback-${episodeId}`}>
        <Textarea id={`episode-feedback-${episodeId}`} name="filmmakerFeedback" rows={2} maxLength={4000} />
      </Field>
      <Field label="Private notes" htmlFor={`episode-private-${episodeId}`}>
        <Textarea id={`episode-private-${episodeId}`} name="privateNotes" rows={2} maxLength={4000} />
      </Field>
      <Button type="submit" size="sm" disabled={pending}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Record episode decision</Button>
      <Feedback state={state} />
    </form>
  );
}

export function SeriesPublishButtons({ seriesId, moderationStatus, publicationStatus }: { seriesId: string; moderationStatus: string; publicationStatus: string }) {
  const publish = useActionSubmission(publishSeriesAction);
  const unpublish = useActionSubmission(unpublishSeriesAction);
  return (
    <div className="space-y-2">
      {moderationStatus === "approved" && publicationStatus === "unpublished" ? (
        <form method="post" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); publish.submit(fd); }}>
          <input type="hidden" name="seriesId" value={seriesId} />
          <Button type="submit" size="sm" disabled={publish.pending}>{publish.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Publish series</Button>
          <Feedback state={publish.state} />
        </form>
      ) : null}
      {publicationStatus === "published" ? (
        <form method="post" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); unpublish.submit(fd); }}>
          <input type="hidden" name="seriesId" value={seriesId} />
          <Button type="submit" size="sm" variant="secondary" disabled={unpublish.pending}>{unpublish.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Unpublish series</Button>
          <Feedback state={unpublish.state} />
        </form>
      ) : null}
    </div>
  );
}

export function EpisodePublishButtons({ episodeId, moderationStatus, publicationStatus, seriesPublished }: { episodeId: string; moderationStatus: string; publicationStatus: string; seriesPublished: boolean }) {
  const publish = useActionSubmission(publishEpisodeAction);
  const unpublish = useActionSubmission(unpublishEpisodeAction);
  return (
    <div className="space-y-2">
      {moderationStatus === "approved" && publicationStatus === "unpublished" && seriesPublished ? (
        <form method="post" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); publish.submit(fd); }}>
          <input type="hidden" name="episodeId" value={episodeId} />
          <Button type="submit" size="sm" disabled={publish.pending}>{publish.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Publish episode</Button>
          <Feedback state={publish.state} />
        </form>
      ) : null}
      {publicationStatus === "published" ? (
        <form method="post" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); unpublish.submit(fd); }}>
          <input type="hidden" name="episodeId" value={episodeId} />
          <Button type="submit" size="sm" variant="secondary" disabled={unpublish.pending}>{unpublish.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Unpublish episode</Button>
          <Feedback state={unpublish.state} />
        </form>
      ) : null}
    </div>
  );
}

export function RemovalResolveForm({ requestId, status }: { requestId: string; status: string }) {
  const { state, pending, submit } = useActionSubmission(resolveRemovalRequestAction);
  if (status !== "open" && status !== "under_review") return null;
  return (
    <form method="post" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }} className="space-y-2">
      <input type="hidden" name="requestId" value={requestId} />
      <Field label="Decision" htmlFor={`removal-status-${requestId}`}>
        <NativeSelect id={`removal-status-${requestId}`} name="status" defaultValue="approved">
          <option value="approved">Approve removal / withdrawal</option>
          <option value="denied">Deny request</option>
        </NativeSelect>
      </Field>
      <Field label="Staff notes" htmlFor={`removal-notes-${requestId}`}>
        <Textarea id={`removal-notes-${requestId}`} name="notes" rows={2} maxLength={4000} />
      </Field>
      <Button type="submit" size="sm" disabled={pending}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Resolve request</Button>
      <Feedback state={state} />
    </form>
  );
}

export interface QueueableYoutubeWork {
  workType: "film" | "episode";
  id: string;
  title: string;
  creatorUsername: string | null;
  sourceUrl?: string | null;
}

export function QueueYoutubeUploadForm({
  works,
  mode = "automatic",
}: {
  works: QueueableYoutubeWork[];
  mode?: "manual" | "automatic";
}) {
  const action = mode === "manual" ? queueManualYoutubeUploadAction : queueYoutubeUploadAction;
  const queue = useActionSubmission(action);
  const prepare = useActionSubmission(prepareManualYoutubeUploadAction);
  const selectId = mode === "manual" ? "youtube-manual-queue-work" : "youtube-queue-work";
  const pending = queue.pending || prepare.pending;
  const state = prepare.state.success || prepare.state.error ? prepare.state : queue.state;
  if (works.length === 0) {
    return (
      <p className="text-sm text-secondary">
        No approved works with current active YouTube authorization and no open dispute are waiting to be queued. Works
        with an active website-only exception are excluded from YouTube queueing.
      </p>
    );
  }
  const submitForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const intent = submitter?.getAttribute("data-intent") ?? "queue";
    if (mode === "manual" && intent === "prepare") {
      prepare.submit(formData);
    } else {
      queue.submit(formData);
    }
  };
  return (
    <div className="space-y-4">
      <form method="post" onSubmit={submitForm} className="space-y-3">
        <Field label="Approved &amp; authorized work" htmlFor={selectId}>
          <NativeSelect id={selectId} name="workSelect">
            {works.map((work) => (
              <option key={`${work.workType}:${work.id}`} value={`${work.workType}:${work.id}`}>
                {work.workType === "film" ? "Film" : "Episode"}: {work.title}{work.creatorUsername ? ` — @${work.creatorUsername}` : ""}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-border-subtle bg-surface/60 p-3 text-xs leading-relaxed text-secondary">
          <input type="checkbox" name="rightsConfirmed" className="mt-0.5 h-4 w-4 accent-[#D4AF37]" />
          <span>
            I reviewed the mandatory YouTube distribution authorization evidence and rights declarations for this work,
            and I approve it for {mode === "manual" ? "manual upload through YouTube Studio" : "automatic upload"}.
            {" "}This confirmation is required to queue a cleared upload; prepare-only leaves staff rights review pending.
          </span>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={pending} data-intent="queue">
            {queue.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{" "}
            {mode === "manual"
              ? "Queue manual upload with generated attribution"
              : "Queue automatic upload with generated attribution"}
          </Button>
          {mode === "manual" ? (
            <Button type="submit" size="sm" variant="outline" disabled={pending} data-intent="prepare">
              {prepare.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{" "}
              Prepare for manual upload (rights review pending)
            </Button>
          ) : null}
        </div>
        <Feedback state={state} />
      </form>
      <div className="rounded-sm border border-border-subtle bg-surface/40 p-3">
        <p className="text-[11px] uppercase tracking-[0.14em] text-muted">Authorized video source access</p>
        <ul className="mt-2 space-y-1.5 text-xs">
          {works.slice(0, 8).map((work) => (
            <li key={`${work.workType}:${work.id}`} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-secondary">
                {work.workType === "film" ? "Film" : "Episode"}: {work.title}
              </span>
              {work.sourceUrl ? (
                <a
                  href={work.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground underline underline-offset-2 hover:text-accent-hover"
                >
                  Open authorized source
                </a>
              ) : (
                <span className="text-muted">No source URL on record</span>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          Staff-only access to the creator-provided authorized viewing source for downloading or uploading through
          YouTube Studio. Never distribute or upload a work without valid authorization evidence and completed rights
          review.
        </p>
      </div>
    </div>
  );
}

export function CopyTextButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    setFailed(false);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
      setFailed(true);
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <Button type="button" size="sm" variant="secondary" onClick={() => void copy()}>
        {copied ? "Copied" : label}
      </Button>
      {failed ? <span className="text-[11px] text-accent-hover">Clipboard unavailable — select and copy manually.</span> : null}
    </span>
  );
}

export function ManualYoutubeLinkForm({ uploadId }: { uploadId: string }) {
  const { state, pending, submit } = useActionSubmission(linkManualYoutubeUploadAction);
  const inputId = `manual-youtube-url-${uploadId}`;
  return (
    <form method="post" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }} className="space-y-3">
      <input type="hidden" name="uploadId" value={uploadId} />
      <Field
        label="Official YouTube video URL"
        htmlFor={inputId}
        hint="Must be a video on the connected official Indie Society YouTube channel"
      >
        <Input
          id={inputId}
          name="url"
          type="url"
          inputMode="url"
          placeholder="https://www.youtube.com/watch?v=..."
          maxLength={2048}
          required
        />
      </Field>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Verify &amp; link official upload
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function ManualYoutubeRightsForm({ uploadId }: { uploadId: string }) {
  const { state, pending, submit } = useActionSubmission(confirmManualYoutubeRightsAction);
  return (
    <form
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
      className="mt-4 space-y-3 rounded-sm border border-warning/40 bg-warning/10 p-4"
    >
      <input type="hidden" name="uploadId" value={uploadId} />
      <div>
        <h4 className="text-sm font-medium text-foreground">Rights review pending</h4>
        <p className="mt-1 text-xs leading-relaxed text-secondary">
          This record was prepared for manual upload with title, description, credits and source access ready. Staff
          rights review has not been recorded, so verifying/linking a YouTube URL and publishing remain blocked until a
          staff member confirms the review below.
        </p>
      </div>
      <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-secondary">
        <input type="checkbox" name="rightsConfirmed" required className="mt-0.5 h-4 w-4 accent-[#D4AF37]" />
        <span>
          I reviewed the creator authorization evidence and rights declarations for this work, including third-party
          music, footage, artwork and performance permissions, and confirm staff rights review for manual YouTube
          distribution.
        </span>
      </label>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Confirm rights review &amp; queue
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function ManualYoutubeQualityForm({
  uploadId,
  sourceResolution,
  uploadedResolution,
  verifiedPlaybackResolution,
}: {
  uploadId: string;
  sourceResolution?: string | null;
  uploadedResolution?: string | null;
  verifiedPlaybackResolution?: string | null;
}) {
  const { state, pending, submit } = useActionSubmission(recordManualYoutubeQualityAction);
  return (
    <form
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
      className="mt-4 space-y-3 rounded-sm border border-border-subtle bg-surface/50 p-4"
    >
      <input type="hidden" name="uploadId" value={uploadId} />
      <div>
        <h4 className="text-sm font-medium text-foreground">Record quality verification before publishing</h4>
        <p className="mt-1 text-xs leading-relaxed text-secondary">
          Verify the downloaded file with FFprobe/FFmpeg, wait for YouTube processing, and confirm the highest playback
          resolution offered on YouTube. Publication is blocked until source, uploaded and verified playback resolutions
          are recorded. Do not upscale or claim a resolution that YouTube has not processed.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Source resolution" htmlFor={`yt-quality-source-${uploadId}`} hint="e.g. 1920x1080 @ 30fps">
          <Input
            id={`yt-quality-source-${uploadId}`}
            name="sourceResolution"
            defaultValue={sourceResolution ?? ""}
            placeholder="1920x1080 @ 30fps"
            maxLength={120}
            required
          />
        </Field>
        <Field label="Uploaded file resolution" htmlFor={`yt-quality-uploaded-${uploadId}`} hint="Actual uploaded file">
          <Input
            id={`yt-quality-uploaded-${uploadId}`}
            name="uploadedResolution"
            defaultValue={uploadedResolution ?? ""}
            placeholder="1920x1080 @ 30fps"
            maxLength={120}
            required
          />
        </Field>
        <Field label="Verified YouTube playback" htmlFor={`yt-quality-playback-${uploadId}`} hint="Highest playback quality">
          <Input
            id={`yt-quality-playback-${uploadId}`}
            name="verifiedPlaybackResolution"
            defaultValue={verifiedPlaybackResolution ?? ""}
            placeholder="1920x1080 @ 30fps"
            maxLength={120}
            required
          />
        </Field>
      </div>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Record quality verification
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function ManualYoutubeWorkflowButtons({
  uploadId,
  status,
  websiteOnly = false,
}: {
  uploadId: string;
  status: string;
  websiteOnly?: boolean;
}) {
  const publish = useActionSubmission(publishManualYoutubeUploadAction);
  const unpublish = useActionSubmission(unpublishManualYoutubeUploadAction);
  const removal = useActionSubmission(completeManualYoutubeRemovalAction);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {!websiteOnly && (status === "ready_for_publication" || status === "unpublished") ? (
          <Button
            type="button"
            size="sm"
            disabled={publish.pending}
            onClick={() => {
              const fd = new FormData();
              fd.set("uploadId", uploadId);
              publish.submit(fd);
            }}
          >
            {publish.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{" "}
            {status === "unpublished" ? "Republish official embed" : "Publish official embed"}
          </Button>
        ) : null}
        {status === "published" ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={unpublish.pending}
            onClick={() => {
              const fd = new FormData();
              fd.set("uploadId", uploadId);
              unpublish.submit(fd);
            }}
          >
            {unpublish.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Unpublish official embed
          </Button>
        ) : null}
        {status === "removal_requested" ? (
          <Button
            type="button"
            size="sm"
            disabled={removal.pending}
            onClick={() => {
              const fd = new FormData();
              fd.set("uploadId", uploadId);
              removal.submit(fd);
            }}
          >
            {removal.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Mark removed after YouTube Studio removal
          </Button>
        ) : null}
      </div>
      <Feedback state={publish.state} />
      <Feedback state={unpublish.state} />
      <Feedback state={removal.state} />
    </div>
  );
}

export function YoutubeMetadataForm({ uploadId, title, description }: { uploadId: string; title: string; description: string }) {
  const save = useActionSubmission(saveYoutubeMetadataAction);
  const refresh = useActionSubmission(refreshYoutubeDescriptionAction);
  return (
    <div className="space-y-3">
      <form method="post" onSubmit={(e) => { e.preventDefault(); save.submit(new FormData(e.currentTarget)); }} className="space-y-3">
        <input type="hidden" name="uploadId" value={uploadId} />
        <Field label="YouTube title" htmlFor={`yt-title-${uploadId}`}>
          <Input id={`yt-title-${uploadId}`} name="title" defaultValue={title} maxLength={200} />
        </Field>
        <Field label="YouTube description (preview & edit)" htmlFor={`yt-desc-${uploadId}`} hint="Mandatory creator name, profile link and work link cannot be removed">
          <Textarea id={`yt-desc-${uploadId}`} name="description" defaultValue={description} rows={16} maxLength={10000} className="font-mono text-xs" />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={save.pending}>{save.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save metadata</Button>
        </div>
        <Feedback state={save.state} />
      </form>
      <form method="post" onSubmit={(e) => { e.preventDefault(); refresh.submit(new FormData(e.currentTarget)); }}>
        <input type="hidden" name="uploadId" value={uploadId} />
        <Button type="submit" size="sm" variant="secondary" disabled={refresh.pending}>{refresh.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Regenerate from current credits &amp; creator links</Button>
        <Feedback state={refresh.state} />
      </form>
    </div>
  );
}

export function YoutubeWorkflowButtons({
  uploadId,
  status,
  websiteOnly = false,
}: {
  uploadId: string;
  status: string;
  websiteOnly?: boolean;
}) {
  const initiate = useActionSubmission(initiateYoutubeUploadAction);
  const ready = useActionSubmission(markYoutubeReadyAction);
  const publish = useActionSubmission(publishYoutubeUploadAction);
  const unpublish = useActionSubmission(unpublishYoutubeUploadAction);
  const removal = useActionSubmission(completeYoutubeRemovalAction);
  const button = (label: string, variant: "primary" | "secondary", pending: boolean, onClick: () => void) => (
    <Button type="button" size="sm" variant={variant} onClick={onClick} disabled={pending}>
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {label}
    </Button>
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {!websiteOnly && (status === "queued" || status === "failed") ? button(status === "failed" ? "Retry private upload" : "Start private upload", "primary", initiate.pending, () => { const fd = new FormData(); fd.set("uploadId", uploadId); initiate.submit(fd); }) : null}
        {!websiteOnly && status === "private_uploaded" ? button("Mark ready for publication", "primary", ready.pending, () => { const fd = new FormData(); fd.set("uploadId", uploadId); ready.submit(fd); }) : null}
        {!websiteOnly && status === "ready_for_publication" ? button("Publish on YouTube", "primary", publish.pending, () => { const fd = new FormData(); fd.set("uploadId", uploadId); publish.submit(fd); }) : null}
        {status === "published" ? button("Unpublish / make private", "secondary", unpublish.pending, () => { const fd = new FormData(); fd.set("uploadId", uploadId); unpublish.submit(fd); }) : null}
        {status === "removal_requested" ? button("Confirm YouTube removal (make private)", "primary", removal.pending, () => { const fd = new FormData(); fd.set("uploadId", uploadId); removal.submit(fd); }) : null}
      </div>
      <Feedback state={initiate.state} />
      <Feedback state={ready.state} />
      <Feedback state={publish.state} />
      <Feedback state={unpublish.state} />
      <Feedback state={removal.state} />
    </div>
  );
}

export function DisconnectYoutubeButton() {
  const { state, pending, submit } = useActionSubmission(disconnectYoutubeAction);
  return (
    <form method="post" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Disconnect channel &amp; revoke tokens</Button>
      <Feedback state={state} />
    </form>
  );
}

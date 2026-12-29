import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, EmptyState } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import {
  CopyTextButton,
  DisconnectYoutubeButton,
  ManualYoutubeLinkForm,
  ManualYoutubeQualityForm,
  ManualYoutubeRightsForm,
  ManualYoutubeWorkflowButtons,
  QueueYoutubeUploadForm,
  RemovalResolveForm,
  YoutubeMetadataForm,
  YoutubeWorkflowButtons,
} from "@/components/admin/phase2-admin-forms";
import { requireStaff } from "@/lib/auth/session";
import { canAdminister } from "@/lib/permissions/roles";
import { getYoutubeConnectionSummary } from "@/lib/youtube/credentials";
import { automaticYoutubeUploadsEnabled, youtubeConfigMissing } from "@/lib/youtube/config";
import {
  listQueueableWorksForStaff,
  listRemovalRequestsForStaff,
  listWebsiteOnlyExceptionsForStaff,
  listYoutubeUploadsForStaff,
} from "@/lib/queries/series";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "YouTube distribution" };

export default async function AdminYoutubePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { profile } = await requireStaff();
  const sp = await searchParams;
  const connected = sp.connected === "1";
  const error = typeof sp.error === "string" ? sp.error : null;
  const [summary, uploads, queueable, removalRequests, websiteOnlyExceptions] = await Promise.all([
    getYoutubeConnectionSummary(),
    listYoutubeUploadsForStaff(),
    listQueueableWorksForStaff(),
    listRemovalRequestsForStaff(),
    listWebsiteOnlyExceptionsForStaff(),
  ]);
  const websiteOnlyUploads = uploads.filter((upload) => upload.website_only);
  const missingConfig = youtubeConfigMissing();
  const automaticEnabled = automaticYoutubeUploadsEnabled();
  const successfulPrivateUploads = uploads.filter(
    (upload) => upload.uploaded_at && (upload.upload_method !== "manual" || upload.channel_verified),
  );
  const successfulPublications = uploads.filter((upload) => upload.published_at && upload.status === "published");
  const uploadCapability = successfulPrivateUploads.length > 0
    ? `Verified — ${successfulPrivateUploads[0].upload_method === "manual" ? "manual official upload verified" : "private upload succeeded"} ${formatDateTime(successfulPrivateUploads[0].uploaded_at as string)}`
    : "Not yet verified — requires a real official upload using content owned/authorized by the operator";
  const publicationCapability = successfulPublications.length > 0
    ? `Verified — public publication succeeded ${formatDateTime(successfulPublications[0].published_at as string)}`
    : "Not yet verified — public publication remains blocked if Google verification or YouTube API upload restrictions prevent it";
  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl text-foreground">YouTube distribution</h2>
        <p className="mt-1 max-w-3xl text-sm text-secondary">
          Staff-controlled private upload, explicit publication and removal workflow for the official Indie Society YouTube channel. Uploads require current active authorization evidence, approved work and no open dispute; newly uploaded videos are always private until explicit staff publication.
        </p>
      </div>

      {connected ? <Alert tone="success">Official YouTube channel connected.</Alert> : null}
      {error ? <Alert tone="error">YouTube connection error: {error}</Alert> : null}
      {missingConfig.length > 0 ? (
        <Alert tone="warning">
          <strong className="font-medium">YouTube OAuth configuration incomplete.</strong> Missing server environment values: {missingConfig.join(", ")}. Add them in Netlify production environment and redeploy. Uploads remain safely blocked until configuration and official channel connection are complete.
        </Alert>
      ) : null}

      <Alert tone="info">
        <strong className="font-medium">Launch workflow: manual YouTube uploads are the default.</strong> Approved works
        with current active YouTube distribution authorization can be prepared here, downloaded/opened through the
        staff-only source link, uploaded through YouTube Studio using the generated title and description, and then
        linked by pasting the official Indie Society YouTube URL. Linking and publication require verified ownership on
        the connected official channel. Automatic uploads remain implemented but are{" "}
        <strong>{automaticEnabled ? "enabled" : "disabled"}</strong> by{" "}
        <code>YOUTUBE_AUTOMATIC_UPLOADS_ENABLED={automaticEnabled ? "true" : "false"}</code>. Both workflows share the
        same authorization evidence, staff rights approval, moderation approval, attribution checks, upload records,
        publication view and removal handling.
      </Alert>

      <Alert tone="warning">
        <strong className="font-medium">Google verification and YouTube API restrictions.</strong> The Google OAuth
        application is configured for External audience and In production status in the Indie Society Google Cloud
        project, with the redirect URI <code className="break-all">https://indiesociety.online/admin/youtube/oauth/callback</code>. The
        scopes <code>https://www.googleapis.com/auth/youtube</code> and{" "}
        <code>https://www.googleapis.com/auth/youtube.upload</code> are classified as sensitive by Google and require
        OAuth verification (branding verification + data access verification with a demonstration video). Verification
        completion is only confirmed by Google; Indie Society does not claim verification is complete until Google
        approves it. Verification does not automatically guarantee unrestricted uploads — Google may restrict uploads or
        reject publication under YouTube API audit/compliance rules. Manual uploads remain available; automatic
        publication is attempted only after explicit staff action and is marked successful only when YouTube confirms.
      </Alert>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-xl text-foreground">Official channel</h3>
            {summary.connected ? (
              <>
                <p className="mt-2 text-sm text-foreground">{summary.channelTitle}</p>
                {summary.channelHandle ? (
                  <p className="mt-1 text-xs text-secondary">
                    Handle:{" "}
                    <a href={summary.channelUrl ?? `https://www.youtube.com/${summary.channelHandle}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                      {summary.channelHandle}
                    </a>
                  </p>
                ) : null}
                {summary.channelUrl ? (
                  <p className="mt-1 break-all text-xs text-secondary">
                    Channel URL:{" "}
                    <a href={summary.channelUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                      {summary.channelUrl}
                    </a>
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-muted">Channel ID: {summary.channelId} · Connected {summary.connectedAt ? formatDateTime(summary.connectedAt) : "—"}</p>
                <p className="mt-1 text-[11px] text-muted">Scopes: {summary.scopes.join(", ") || "—"}</p>
              </>
            ) : summary.officialChannelConfigured ? (
              <>
                <p className="mt-2 text-sm text-foreground">{summary.channelTitle ?? "Indie Society"}</p>
                {summary.channelHandle ? (
                  <p className="mt-1 text-xs text-secondary">
                    Handle:{" "}
                    <a href={summary.channelUrl ?? `https://www.youtube.com/${summary.channelHandle}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                      {summary.channelHandle}
                    </a>
                  </p>
                ) : null}
                {summary.channelUrl ? (
                  <p className="mt-1 break-all text-xs text-secondary">
                    Channel URL:{" "}
                    <a href={summary.channelUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                      {summary.channelUrl}
                    </a>
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-muted">Channel ID: {summary.channelId}</p>
                <p className="mt-2 max-w-2xl text-xs leading-relaxed text-secondary">
                  Official channel configured for the manual-first workflow. Staff can prepare uploads, copy title/description/credits and access the authorized source without OAuth. Connecting the official channel with Google OAuth is still required before live YouTube URL ownership verification and linking can run.
                </p>
              </>
            ) : (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-secondary">
                No official YouTube channel is connected. Use Google OAuth as an administrator to authorize the official Indie Society brand channel. Do not connect a personal channel; if the Google account manages multiple channels, select the official brand channel during consent and ensure only one channel is returned.
              </p>
            )}
            {summary.lastError ? <p className="mt-2 text-xs text-accent-hover">Last connection error: {summary.lastError}</p> : null}
          </div>
          <div className="flex flex-col gap-2">
            {missingConfig.length === 0 ? (
              <Button asChild size="sm">
                <a href="/admin/youtube/connect">{summary.connected ? "Reconnect official channel" : "Connect official channel"}</a>
              </Button>
            ) : (
              <Button size="sm" disabled>Connect official channel</Button>
            )}
            {summary.connected && canAdminister(profile.role) ? <DisconnectYoutubeButton /> : null}
          </div>
        </div>
        {!canAdminister(profile.role) ? <p className="mt-3 text-xs text-muted">Channel OAuth connection and disconnect require an administrator account.</p> : null}
      </Card>

      <Card className="p-5">
        <h3 className="font-display text-xl text-foreground">Connection health &amp; capability monitoring</h3>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">OAuth connection status</dt>
            <dd className="mt-1 text-foreground">{summary.connected ? "Connected (active)" : summary.status === "revoked" ? "Reconnect required (revoked/invalid)" : "Not connected"}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Official channel name</dt>
            <dd className="mt-1 text-foreground">{summary.channelTitle ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Channel handle</dt>
            <dd className="mt-1 text-foreground">
              {summary.channelHandle && summary.channelUrl ? (
                <a href={summary.channelUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-accent-hover">
                  {summary.channelHandle}
                </a>
              ) : summary.channelHandle ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Channel URL</dt>
            <dd className="mt-1 break-all text-xs text-secondary">
              {summary.channelUrl ? (
                <a href={summary.channelUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                  {summary.channelUrl}
                </a>
              ) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Channel ID</dt>
            <dd className="mt-1 break-all font-mono text-xs text-secondary">{summary.channelId ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Last successful token refresh</dt>
            <dd className="mt-1 text-secondary">{summary.lastTokenRefreshAt ? formatDateTime(summary.lastTokenRefreshAt) : "No refresh yet"} {summary.tokenRefreshCount > 0 ? `(${summary.tokenRefreshCount} refresh${summary.tokenRefreshCount === 1 ? "" : "es"})` : ""}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Last successful API request</dt>
            <dd className="mt-1 text-secondary">{summary.lastApiSuccessAt ? `${formatDateTime(summary.lastApiSuccessAt)}${summary.lastApiOperation ? ` · ${summary.lastApiOperation}` : ""}` : "None recorded"}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Current authorization error</dt>
            <dd className="mt-1 break-words text-xs text-accent-hover">{summary.lastApiError ?? summary.lastError ?? "None"}{summary.lastApiErrorAt ? ` · ${formatDateTime(summary.lastApiErrorAt)}` : ""}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Upload capability</dt>
            <dd className="mt-1 text-secondary">{uploadCapability}</dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Publication capability</dt>
            <dd className="mt-1 text-secondary">{publicationCapability}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          Refresh tokens are encrypted at rest with <code>YOUTUBE_TOKEN_ENCRYPTION_KEY</code> in a server-only table
          that browser sessions cannot read. Access tokens refresh automatically before expiry; refresh-token rotation
          is supported when Google issues a replacement, and temporary network failures keep the connection active for
          automatic retry. Manual reconnection is only required when Google rejects/revokes authorization or the
          credential is missing/undecryptable.
        </p>
      </Card>

      <Alert tone="warning">
        <strong className="font-medium">Manual upload quality checklist (required before publishing):</strong>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">
          <li>Confirm active creator YouTube upload authorization for this exact work and no open dispute/removal request before downloading or uploading.</li>
          <li>Use the filmmaker&rsquo;s original file when available; otherwise download the creator-approved source at the highest available resolution/frame rate/quality (do not accept a downloader&rsquo;s low default). Merge high-quality video/audio correctly without unnecessary re-encoding.</li>
          <li>Verify the local file&rsquo;s actual width/height, frame rate, duration, video/audio tracks, playback and synchronization before uploading; do not upscale or claim an unverified resolution.</li>
          <li>Wait for YouTube HD/4K processing to finish, check the actual highest playback quality available, copyright checks/claims and other restrictions (never file a false dispute or bypass a restriction), and verify the public URL and matching Indie Society film page.</li>
          <li>Record any genuine source-quality limitation. For replacements, keep the old upload public until the new upload and page link are verified, then make the old duplicate unlisted (never delete it) and record the old and new URLs.</li>
        </ul>
      </Alert>

      {websiteOnlyExceptions.length > 0 ? (
        <Card className="p-5">
          <h3 className="font-display text-xl text-foreground">Website-only exceptions (admin-managed)</h3>
          <p className="mt-1 max-w-4xl text-xs leading-relaxed text-secondary">
            Works with an active website-only exception are excluded from both manual and automatic YouTube queueing.
            YouTube queue, prepare, rights-confirm, link, verify, publish and automatic upload paths are blocked
            server-side for these works (episodes inherit their series restriction). Existing upload records and
            publication history are preserved and are never changed or unpublished automatically.
          </p>
          {websiteOnlyUploads.length > 0 ? (
            <Alert tone="warning" className="mt-4">
              <strong className="font-medium">
                Existing YouTube channel upload record{websiteOnlyUploads.length === 1 ? "" : "s"} for website-only
                work{websiteOnlyUploads.length === 1 ? "" : "s"}:
              </strong>{" "}
              These records were not modified or unpublished automatically. Further upload/verify/publish actions are
              blocked. If a published official YouTube embed should be hidden from the public work page, manually
              unpublish it using the workflow controls below (where available) or in YouTube Studio.
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">
                {websiteOnlyUploads.slice(0, 20).map((upload) => (
                  <li key={upload.id}>
                    {upload.work_type === "film" ? "Film" : "Episode"}: {upload.title} ·{" "}
                    {upload.upload_method === "manual" ? "manual" : "automatic"} · status{" "}
                    <span className="font-medium">{upload.status}</span>
                    {upload.video_id ? ` · video ${upload.video_id}` : ""}
                    {upload.published_at ? ` · published ${formatDateTime(upload.published_at)}` : ""}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}
          <ul className="mt-4 space-y-3">
            {websiteOnlyExceptions.map((item) => (
              <li key={item.id} className="rounded-sm border border-border-subtle bg-surface/50 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-foreground">
                    {item.workType === "film" ? "Film" : "Series"}: {item.title}
                  </p>
                  <Link
                    href={item.workType === "film" ? `/admin/submissions/${item.workId}` : `/admin/series/${item.workId}`}
                    className="text-secondary underline underline-offset-2 hover:text-foreground"
                  >
                    Open admin work page
                  </Link>
                </div>
                <p className="mt-1 text-secondary">Internal note: {item.internalNote}</p>
                <p className="mt-1 text-muted">
                  Permission documented: {item.websitePermissionDetails}
                  {item.permissionReference ? ` · Reference: ${item.permissionReference}` : ""}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  Updated {formatDateTime(item.updatedAt)}
                  {item.updatedByName ? ` · ${item.updatedByName}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <section aria-labelledby="queue-heading" className="grid min-w-0 gap-6 lg:grid-cols-2">
        <Card className="min-w-0 p-5">
          <h3 id="queue-heading" className="font-display text-xl text-foreground">Manual YouTube Studio upload (default)</h3>
          <p className="mt-1 text-xs leading-relaxed text-secondary">
            Queue an approved, authorized work, access/download its authorized source at the highest available quality,
            verify the local file, upload it in YouTube Studio using the generated title, description, credits and
            creator links, wait for HD/4K processing, check quality/restrictions, then paste the official YouTube URL
            below to verify official channel ownership and link it for Indie Society playback.
          </p>
          <div className="mt-4"><QueueYoutubeUploadForm works={queueable} mode="manual" /></div>
        </Card>
        <Card className="min-w-0 p-5">
          <h3 className="font-display text-xl text-foreground">Removal &amp; dispute requests</h3>
          {removalRequests.length === 0 ? <p className="mt-2 text-xs text-secondary">No removal or dispute requests.</p> : (
            <ul className="mt-3 space-y-4">
              {removalRequests.slice(0, 20).map((request) => (
                <li key={request.id} className="rounded-sm border border-border-subtle bg-surface/50 p-3 text-xs">
                  <p className="font-medium text-foreground">{request.work_title} · {request.scope.replace(/_/g, " ")} · {request.reason.replace(/_/g, " ")} · {request.status}</p>
                  <p className="mt-1 text-muted">{request.requester_name ?? "Creator"} (@{request.requester_username ?? "unknown"}) · {formatDateTime(request.created_at)}</p>
                  {request.details ? <p className="mt-1 text-secondary">{request.details}</p> : null}
                  {request.staff_notes ? <p className="mt-1 text-secondary">Staff notes: {request.staff_notes}</p> : null}
                  <div className="mt-3"><RemovalResolveForm requestId={request.id} status={request.status} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {automaticEnabled ? (
        <Card className="p-5">
          <h3 className="font-display text-xl text-foreground">Automatic upload queue (enabled by server flag)</h3>
          <p className="mt-1 text-xs leading-relaxed text-secondary">
            Automatic uploads create a private YouTube video through the API and require an additional explicit staff
            publication step. Manual uploads remain available alongside automatic uploads.
          </p>
          <div className="mt-4"><QueueYoutubeUploadForm works={queueable} mode="automatic" /></div>
        </Card>
      ) : null}

      <section aria-labelledby="uploads-heading" className="space-y-4">
        <h3 id="uploads-heading" className="font-display text-2xl text-foreground">Upload queue &amp; history</h3>
        {uploads.length === 0 ? (
          <EmptyState title="No YouTube uploads queued" description="Queue an approved work with active YouTube distribution authorization to create the first upload record." />
        ) : (
          uploads.map((upload) => {
            const rightsApproved = Boolean(upload.rights_approved_by && upload.rights_approved_at);
            return (
            <Card key={upload.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-display text-xl text-foreground">{upload.title}</p>
                  <p className="mt-1 text-xs text-muted">
                    {upload.work_type === "film" ? "Film" : "Episode"} · Creator {upload.creator_display_name ?? "Unknown"} (@{upload.creator_username ?? "unknown"}) · Upload {upload.id}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-accent-hover">
                      Method: {upload.upload_method === "manual" ? "Manual YouTube Studio" : "Automatic API"}
                    </span>
                    <span className="rounded-xs border border-border bg-elevated px-2 py-0.5 text-foreground">Status: {upload.status}</span>
                    <span className="rounded-xs border border-border bg-elevated px-2 py-0.5 text-secondary">Visibility: {upload.visibility}</span>
                    <span className="rounded-xs border border-border bg-elevated px-2 py-0.5 text-secondary">Attempts: {upload.attempts}</span>
                    {upload.upload_method === "manual" ? (
                      <span className={`rounded-xs border px-2 py-0.5 ${upload.channel_verified ? "border-success/40 bg-success/10 text-success" : "border-warning/40 bg-warning/10 text-warning"}`}>
                        Official channel: {upload.channel_verified ? "verified" : "not verified"}
                      </span>
                    ) : null}
                    {upload.upload_method === "manual" ? (
                      <span className={`rounded-xs border px-2 py-0.5 ${rightsApproved ? "border-success/40 bg-success/10 text-success" : "border-warning/40 bg-warning/10 text-warning"}`}>
                        Rights review: {rightsApproved ? "confirmed" : "pending"}
                      </span>
                    ) : null}
                    {upload.youtube_privacy_status ? (
                      <span className="rounded-xs border border-border bg-elevated px-2 py-0.5 text-secondary">
                        YouTube privacy: {upload.youtube_privacy_status}
                      </span>
                    ) : null}
                    {upload.quality_recorded_at ? (
                      <span className="rounded-xs border border-success/40 bg-success/10 px-2 py-0.5 text-success">
                        Quality verified: {upload.verified_playback_resolution}
                      </span>
                    ) : upload.upload_method === "manual" && rightsApproved ? (
                      <span className="rounded-xs border border-warning/40 bg-warning/10 px-2 py-0.5 text-warning">
                        Quality verification pending
                      </span>
                    ) : null}
                    {upload.removal_open ? <span className="rounded-xs border border-warning/40 bg-warning/10 px-2 py-0.5 text-warning">Open dispute/removal request</span> : null}
                    {upload.website_only ? (
                      <span className="rounded-xs border border-accent/40 bg-accent/10 px-2 py-0.5 text-accent-hover">
                        Website-only exception — YouTube actions blocked; history preserved
                      </span>
                    ) : null}
                    {upload.video_id ? (
                      <a href={upload.video_url ?? `https://www.youtube.com/watch?v=${upload.video_id}`} target="_blank" rel="noopener noreferrer" className="text-secondary underline underline-offset-2 hover:text-foreground">YouTube video {upload.video_id}</a>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    Rights review approved: {upload.rights_approved_at ? formatDateTime(upload.rights_approved_at) : "Not recorded"}
                    {upload.channel_verified_at ? ` · Channel verified: ${formatDateTime(upload.channel_verified_at)}` : ""}
                    {upload.quality_recorded_at ? ` · Quality recorded: ${formatDateTime(upload.quality_recorded_at)}` : ""}
                  </p>
                  {upload.quality_recorded_at ? (
                    <p className="mt-1 text-[11px] text-secondary">
                      Source: {upload.source_resolution} · Uploaded: {upload.uploaded_resolution} · YouTube playback verified: {upload.verified_playback_resolution}
                    </p>
                  ) : null}
                  {upload.upload_error ? <p className="mt-2 text-xs text-accent-hover">Error: {upload.upload_error}</p> : null}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <CopyTextButton text={upload.title} label="Copy Title" />
                    <CopyTextButton text={upload.description} label="Copy Description" />
                    {upload.source_url ? <CopyTextButton text={upload.source_url} label="Copy Source URL" /> : null}
                    {upload.source_url ? (
                      <a
                        href={upload.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-secondary underline underline-offset-2 hover:text-foreground"
                      >
                        Open authorized source
                      </a>
                    ) : (
                      <span className="text-[11px] text-muted">No authorized source URL on record</span>
                    )}
                  </div>
                  {upload.approved_thumbnail_url ? (
                    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-sm border border-border-subtle bg-surface/40 p-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={upload.approved_thumbnail_url}
                        alt="Approved public thumbnail artwork"
                        className="h-14 w-10 rounded-xs border border-border-subtle object-cover"
                      />
                      <div>
                        <p className="text-[11px] uppercase tracking-[0.14em] text-muted">Approved public thumbnail</p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <a
                            href={upload.approved_thumbnail_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-secondary underline underline-offset-2 hover:text-foreground"
                          >
                            Open approved thumbnail
                          </a>
                          <CopyTextButton text={upload.approved_thumbnail_url} label="Copy Thumbnail URL" />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-3 text-[11px] text-muted">No approved public thumbnail artwork on record.</p>
                  )}
                  {upload.authorization_id ? <Link href={`/admin/authorizations/${upload.authorization_id}`} className="mt-2 inline-block text-xs text-secondary underline underline-offset-2 hover:text-foreground">View authorization evidence</Link> : null}
                </div>
                {upload.upload_method === "automatic" ? (
                  automaticEnabled ? (
                    <YoutubeWorkflowButtons uploadId={upload.id} status={upload.status} websiteOnly={upload.website_only} />
                  ) : (
                    <p className="max-w-xs text-xs text-muted">
                      Automatic upload actions are hidden because <code>YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false</code>.
                    </p>
                  )
                ) : (
                  <ManualYoutubeWorkflowButtons uploadId={upload.id} status={upload.status} websiteOnly={upload.website_only} />
                )}
              </div>
              {upload.website_only ? (
                <Alert tone="warning" className="mt-4 text-xs">
                  This work has an active website-only exception. The upload record and publication history are
                  preserved and were not changed automatically. New upload, preparation, rights confirmation, linking,
                  verification and publication actions are blocked server-side; only existing unpublish/removal
                  controls remain available. If the official embed is still published on the public page, manually
                  unpublish it below where available.
                </Alert>
              ) : null}
              {!upload.website_only && upload.upload_method === "manual" && upload.status === "queued" && !rightsApproved ? (
                <ManualYoutubeRightsForm uploadId={upload.id} />
              ) : null}
              {!upload.website_only &&
              upload.upload_method === "manual" &&
              rightsApproved &&
              ["queued", "failed", "ready_for_publication", "unpublished"].includes(upload.status) ? (
                <div className="mt-5 rounded-sm border border-border-subtle bg-surface/50 p-4">
                  <h4 className="text-sm font-medium text-foreground">
                    {upload.status === "queued" || upload.status === "failed"
                      ? "Paste the official YouTube URL after uploading in YouTube Studio"
                      : "Replace or re-verify the official YouTube URL"}
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-secondary">
                    Upload the authorized source to the official Indie Society YouTube channel, apply the generated
                    title and description, then paste the video URL here. Ownership is verified through the connected
                    official channel before the video can be linked or published.
                  </p>
                  <div className="mt-3">
                    <ManualYoutubeLinkForm uploadId={upload.id} />
                  </div>
                </div>
              ) : null}
              {!upload.website_only &&
              upload.upload_method === "manual" &&
              rightsApproved &&
              ["ready_for_publication", "unpublished"].includes(upload.status) &&
              !upload.quality_recorded_at ? (
                <ManualYoutubeQualityForm
                  uploadId={upload.id}
                  sourceResolution={upload.source_resolution}
                  uploadedResolution={upload.uploaded_resolution}
                  verifiedPlaybackResolution={upload.verified_playback_resolution}
                />
              ) : null}
              {upload.status !== "uploading" && upload.status !== "publishing" && upload.status !== "removed" ? (
                <div className="mt-5 border-t border-border-subtle pt-4">
                  <YoutubeMetadataForm uploadId={upload.id} title={upload.title} description={upload.description} />
                </div>
              ) : null}
              {upload.source_url ? <p className="mt-3 break-all text-[11px] text-muted">Source URL: {upload.source_url}</p> : null}
            </Card>
            );
          })
        )}
      </section>
    </div>
  );
}

# Indie Society Phase 2.0 — Series, Mandatory YouTube Authorization and Manual-First YouTube Distribution

Last updated: 24 December 2026

## 1. Launch strategy

Indie Society launches with **manual YouTube uploads through YouTube Studio as the default**. The complete automated YouTube integration (Google OAuth, encrypted token storage, automatic token refresh, upload queue, private uploads, explicit publication, metadata/attribution updates, API error handling and removal support) remains implemented and preserved behind a server-side feature flag:

```env
YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false
```

Automatic upload actions are not exposed and server actions reject them unless this flag is explicitly `true`. Manual uploads remain available whether automatic uploads are enabled or disabled. Both workflows use the same work approval, mandatory authorization evidence, staff rights approval, attribution generator, `youtube_uploads` records, `published_youtube_uploads` public view, publication/removal rules and audit logs.

### Legal review notice

The **Indie Society YouTube Distribution Agreement** is flagged for review by a qualified attorney before Indie Society distributes third-party works on YouTube. It records creator consent and declarations; it does not independently verify every third-party right and is not a guarantee of copyright clearance. Do not upload real third-party films or episodes to YouTube until legal review and rights verification are complete. A private test upload may only use content the operator owns or is explicitly authorised to use.

## 2. Implemented features

### 2.1 Films and episodic series

- Existing `films` catalogue preserved (8 published curated films, `Hands` remains an unpublished draft at `/films/hands` → 404).
- New additive tables: `series`, `series_seasons`, `series_episodes`, `series_credits`, `episode_credits`, `series_genres`, `series_moderation_reviews`, `user_series_favorites`, `user_episode_progress`.
- Creator workflow: `/submit` project-type chooser; `/submit?type=film`; `/submit?type=series`; `/submit/series/[id]`; `/dashboard/series/[id]` with season/episode management, mandatory per-episode authorization, draft saving, submission and removal requests.
- Staff workflow: `/admin/series`, `/admin/series/[id]` for series/episode moderation, approval, publication/unpublication; public `/series`, `/series/[slug]`, `/series/[slug]/season/[seasonNumber]/episode/[episodeNumber]`, `/browse`, and series favorites/episode progress.
- Series are visible publicly only when approved and published with at least one approved published episode; drafts, pending/rejected episodes and unpublished series are protected by RLS and public views.

### 2.2 Mandatory YouTube distribution authorization

- Required for every **new creator film** and **every series episode**. Existing pre-Phase-2 films are grandfathered (`youtube_authorization_required = false`).
- Drafts may be saved without acceptance; final submission is blocked server-side without:
  - both affirmative checkboxes (never pre-checked),
  - all five rights declarations (music, footage, artwork, performances, other third-party material),
  - acceptance of the current agreement version.
- Each episode requires its own separate acceptance; accepting one episode does not authorize another.
- Exact acceptance evidence stored in `distribution_authorizations` and `distribution_authorization_events`:
  - authenticated account ID and account email at acceptance,
  - exact work identity/title and film/episode/series links,
  - agreement version, exact agreement text and SHA-256 hash,
  - UTC acceptance timestamp, both checkbox values, rights declarations,
  - IP address and user-agent when collected,
  - status/event history (active, superseded, disputed, withdrawn, revoked and resolution events).
- Original acceptance fields are immutable by database trigger and client writes are not granted; evidence is visible only to the owning creator and staff (RLS). Staff can review evidence at `/admin/authorizations` and `/admin/authorizations/[id]`, download the JSON evidence report, and view record history.
- Agreement versions are stored in `distribution_agreement_versions`. Version `2026-12-24.1` is preserved for historical records; current version **`2026-12-24.2`** (SHA-256 `c5d206bb73371b848a47ef943808e581013e65152c9620893d7dacca5d9eea5d`) clarifies manual YouTube Studio uploads as the launch default and automated API uploads, official channel verification, attribution and removal handling. Canonical text lives in `lib/policy/youtube-distribution.ts` and is seeded by `supabase/migrations/20261224010800_phase2_agreement_v2.sql`.
- Removal/dispute requests (`distribution_removal_requests`) block new YouTube uploads while open/under review (YouTube scope or both). Staff resolve requests; approved YouTube/both requests withdraw authorization, hide the official embed (upload moves to `removal_requested`), and can unpublish website distribution for website/both scope.

### 2.3 Manual YouTube Studio workflow (launch default)

Staff path at `/admin/youtube`. Follow the mandatory **[YouTube film upload quality checklist](YOUTUBE_UPLOAD_QUALITY_CHECKLIST.md)** for every upload and replacement:

1. **Queue an approved, authorized work** from the manual upload card. The server requires:
   - staff account (`moderator`/`admin`),
   - approved work with current active authorization and no open YouTube dispute,
   - explicit staff confirmation that authorization evidence and rights declarations were reviewed (recorded as `rights_approved_by` / `rights_approved_at`),
   - an authorized `https://` video source URL.
2. **Securely access/download the authorized source** from the staff-only queue list and upload record (`Open authorized source`, copy source URL). The source URL is never placed in public pages beyond the creator-provided work viewing link. Prefer the filmmaker's original file when available; otherwise download the creator-approved source at the **highest available resolution, frame rate and quality** (never accept a downloader's low default), merge separate high-quality video/audio with stream copy when needed, and do not upscale or claim unverified resolution. If the best authorized source is genuinely limited (for example 360p/720p only), keep the best available version and record the limitation for the operator/filmmaker.
3. **Verify the downloaded file before upload** — check actual width/height, frame rate, duration, video and audio tracks, playback at start/middle/end and audio/video synchronization; confirm it is the correct full film and not an error page or partial download. Keep the source file until the replacement/upload is verified.
4. **Generate complete YouTube title/description** automatically from work metadata, creator/filmmaker profile, principal credits, production company, Indie Society work/profile links and approved public website/social links. Description validation prevents removing mandatory creator attribution/profile/work links.
5. **Copy Title** and **Copy Description** buttons for pasting into YouTube Studio; staff can edit and save the preview in the dashboard before or after upload. Preserve creator credits, required attribution, title, description, thumbnail and Indie Society page link on any replacement upload.
6. Upload the video to the official Indie Society YouTube channel in YouTube Studio using the generated metadata, then paste the resulting official URL into the dashboard. Supported URL formats: `https://www.youtube.com/watch?v=…`, `https://youtu.be/…`, `/shorts/…`, `/live/…`, `/embed/…`.
7. **Wait for processing and check quality/restrictions** — allow YouTube HD/4K processing to finish before judging playback quality; verify the actual uploaded file details and the highest playable quality offered on the official upload (for example with YouTube Studio / YouTube Data API `fileDetails` and playback format checks). Check copyright claims/restrictions; never file a false dispute or bypass a restriction. If an issue prevents normal release, leave the replacement unpublished and report it. Verify title, description, credits, thumbnail, audience/settings and public URL.
8. **Validate URL/video ID and verify official channel ownership** using the connected official channel OAuth token and YouTube Data API `videos.list` (`snippet.channelId`, `snippet.channelTitle`, `status.privacyStatus`). The database additionally verifies the returned channel ID matches the stored official channel ID. A video from any other channel or a missing/unverifiable video is rejected.
9. **Link & publish**
   - Linking stores video ID, canonical URL, verified channel ID, verification timestamp and YouTube privacy status; upload status becomes `ready_for_publication`.
   - If the YouTube video is not Public, publication is blocked with an instruction to change visibility in YouTube Studio and re-verify.
   - **Publish official embed** re-verifies ownership and `public` privacy through the API, then marks the upload `published` in `youtube_uploads`. The public view `published_youtube_uploads` is used by film and episode pages as the preferred official playback source (falling back to the creator source when no official upload is published).
   - Verify the public YouTube link and the matching Indie Society film page before reporting completion. For replacements, keep the old upload public and the page working until the verified replacement is public and linked; then set the old duplicate to **Unlisted** in YouTube Studio (never delete it) and record the old and new URLs.
10. **Tracking** — `youtube_uploads`, `youtube_publication_events` and `moderation_audit_logs` track upload method (`manual`/`automatic`), staff rights approval, verification, status, visibility, video metadata, and publication/unpublication/removal actions.
11. **Unpublish / removal** — staff can hide the official embed (`Unpublish official embed`). For approved removal requests, staff remove/private the video in YouTube Studio and confirm **Mark removed after YouTube Studio removal**, which moves status to `removed` and records audit/events.

### 2.3.1 Rights-review-pending preparation and official channel metadata

- The official channel identity is stored in `site_settings.youtube_channel` using the existing shape (`channel_id`, `channel_title`, `status`, `connected_at`) plus optional `channel_handle` and `channel_url` metadata. `/admin/youtube` displays the official channel name, handle, URL and ID from this configuration even when OAuth is not connected, while keeping OAuth connection status separate.
- If a configured channel ID exists, the OAuth callback refuses to connect a different channel, preventing accidental connection of a personal channel.
- `prepare_manual_youtube_upload` (staff-only) creates a manual upload record with generated title/description/credits and authorized source access while leaving `rights_approved_by`/`rights_approved_at` null. It records a `prepared` event and `youtube_prepared` audit entry; duplicate active uploads for the same work remain blocked.
- `confirm_manual_youtube_rights` (staff-only, explicit UI confirmation) records the staff rights review later and emits a `rights_confirmed` event. Linking and publication remain blocked until that confirmation exists; `link_manual_youtube_upload` also verifies the configured official channel ID.
- Manual upload records show approved public artwork/thumbnail references from existing published poster/thumbnail paths for staff reference in YouTube Studio (private storage paths are never exposed).
- Existing automatic failure states/retry paths and manual retry from `queued`/`failed` remain intact.

### 2.3.2 Automated quality verification and publication gate

- `youtube_uploads` stores `source_resolution`, `uploaded_resolution`, `verified_playback_resolution`,
  `quality_metadata`, `quality_recorded_by` and `quality_recorded_at` (migration
  `20261229020000_youtube_upload_quality.sql`).
- Staff record the verified source/uploaded/YouTube playback resolutions through the admin
  YouTube dashboard or the staff-only `record_youtube_upload_quality` RPC. The manual
  `publish_manual_youtube_upload` RPC refuses publication until this quality record exists.
- Pure validation rules live in `lib/youtube/quality.ts` (unit tested in
  `tests/unit/youtube-quality.test.ts`): highest-quality source stream selection, source vs
  downloaded resolution/fps/aspect/duration/audio/integrity checks, YouTube processed metadata
  checks, playback-resolution checks, duplicate-upload detection and publish-readiness checks.
- `scripts/youtube-quality-gate.mjs` is the reusable local gate for future uploads. It compares
  the downloaded file against the highest available source stream (via yt-dlp) and FFmpeg full
  decode checks, and can verify the processed YouTube playback resolution before publication.
- `/api/youtube-feed` emits a YouTube-compatible Atom feed from the official channel's public
  uploads using the existing connected OAuth token. It is used as a reliable fallback for
  Discord notifications (MonitoRSS) when YouTube's own RSS endpoint returns HTTP 503.

### 2.4 Automatic upload infrastructure (preserved, disabled by default)

All automatic components remain in place:

- Google OAuth (External, In production) with `youtube` and `youtube.upload` scopes, admin-only connect/callback at `/admin/youtube/connect` and `/admin/youtube/oauth/callback`.
- Server-only `youtube_oauth_credentials` table (RLS enabled, all grants revoked from anon/authenticated, service-role access only), AES-256-GCM encryption using `YOUTUBE_TOKEN_ENCRYPTION_KEY`, refresh-token rotation preservation, automatic access-token refresh, graceful revocation, temporary-failure retention.
- Queue (`queue_youtube_upload`), private resumable uploads, explicit publication (`publishYoutubeUploadAction`), unpublish, removal completion via YouTube API, metadata/description update, monitoring fields (last successful refresh, refresh count, last API success/operation/time, last error/time, upload/publication capability indicators).
- Automatic actions (`queueYoutubeUploadAction`, `initiateYoutubeUploadAction`, `markYoutubeReadyAction`, `publishYoutubeUploadAction`, `unpublishYoutubeUploadAction`, `completeYoutubeRemovalAction`) require `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=true`; the automatic queue card and workflow buttons are hidden when disabled.
- Future activation: after Google OAuth verification and any required YouTube API compliance audit are complete, an administrator can set `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=true` in Netlify and redeploy. No database redesign is required. Manual workflow remains available when automatic uploads are enabled.

## 3. Database migrations (Phase 2.0)

Applied through `pnpm db:push` to Supabase project `npxhpftsogmnwakgfrkz`:

| Migration | Purpose |
| --- | --- |
| `20261224010000_phase2_series_authorization.sql` | Series/seasons/episodes, credits, moderation reviews, favorites/progress, agreement versions, authorization evidence/events, removal requests, YouTube uploads/events, RLS/grants, public views, storage bucket `series-media`, creator/moderation/publication/removal RPCs, mandatory film submission enforcement |
| `20261224010100_phase2_youtube_integration.sql` | Server-only `youtube_oauth_credentials`, `work_youtube_upload_allowed`, automatic queue/update/mark-state RPCs |
| `20261224010200_phase2_owner_feedback.sql` | Initial owner feedback policy (superseded by privacy fix) |
| `20261224010300_phase2_staff_series_alerts.sql` | Staff in-app/email alerts for series and episode submissions |
| `20261224010400_phase2_youtube_monitoring.sql` | OAuth monitoring fields and safe rollback from failed publication |
| `20261224010500_phase2_series_feedback_privacy.sql` | Keeps `series_moderation_reviews` staff-only and exposes `my_series_feedback` view without private staff notes |
| `20261224010600_phase2_public_series_view_permissions.sql` | Grants `owns_series()` execute to anon so published series/episode views work under RLS |
| `20261224010700_phase2_manual_youtube_uploads.sql` | Manual upload method, staff rights approval, channel verification fields, manual queue/link/verify/publish RPCs, event type `manual_linked`, updated automatic queue RPC requiring rights confirmation |
| `20261224010800_phase2_agreement_v2.sql` | Adds current agreement version `2026-12-24.2`; preserves `2026-12-24.1` |
| `20261224010900_phase2_audit_fk_cleanup_fix.sql` | Fixes audit-log immutability trigger so FK ON DELETE SET NULL maintenance is allowed while audit content stays immutable |
| `20261224011000_phase2_audit_delete_immutability.sql` | Restores strict DELETE immutability for audit logs including service_role APIs |

All Phase 2 migrations are additive; no production reset is performed. Take/verify an encrypted backup before applying future migrations.

## 4. Environment variables

| Variable | Scope | Notes |
| --- | --- | --- |
| `YOUTUBE_CLIENT_ID` | Server-only Netlify env | Google Cloud OAuth 2.0 Web client `Indie Society Production` |
| `YOUTUBE_CLIENT_SECRET` | Server-only Netlify env | Never expose/commit/log |
| `YOUTUBE_TOKEN_ENCRYPTION_KEY` | Server-only Netlify env | 64 hex chars (32 bytes) for AES-256-GCM token encryption; local copy `.local/youtube-token.key` (gitignored) |
| `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED` | Server-only Netlify env | Default/launch `false`; set `true` only after Google verification/API compliance approval |

Google Cloud project: `poised-trail-518701-h4` (account AJ Holland `indiesocietyapp@gmail.com`), OAuth client `Indie Society Production`, redirect URI `https://indiesociety.online/admin/youtube/oauth/callback`, OAuth app audience External, publishing status **In production**. Verification status and API audit restrictions must be confirmed in Google Auth Platform; do not claim verification is complete until Google confirms approval. Never submit Google verification without owner approval; demo video links/justifications must accurately reflect the deployed application.

**Observed Google Auth Platform status (24 December 2026):** Branding verification reports a prior issue: "Your branding is not being shown to users. Resolve the following issues and verify again." The branding issues dialog states the home page URL `https://indiesociety.online` is "not registered to you" and requires the owner to verify ownership of the home page in Google Search Console, then wait **24 hours** before retrying branding verification. The Verification Center shows Data Access verification is required for sensitive scopes but "Prepare for verification" is disabled until branding is verified and published. No verification submission has been completed or approved. Owner action is required for Search Console ownership verification (DNS TXT at Porkbun or Search Console HTML file on the site) and the 24-hour wait before retrying branding verification; demo video/Data Access submission follows after branding verification.

## 5. Testing and verification

- Unit tests (`tests/unit/phase2.test.ts`): agreement hash/text, rights declarations, removal validation, description attribution generator and tamper detection, token encryption/tamper rejection, OAuth state signing, Google token refresh/error handling, description updates/deletion, resumable upload privacy, manual YouTube URL parsing, automatic feature flag default, `videos.list` ownership metadata, series/episode validation and playback progress.
- DB tests (`tests/db/phase2.test.ts`): agreement seed/current version, mandatory film/episode authorization, immutable evidence and RLS, evidence visibility, superseding, series/episode RLS/visibility/privacy feedback view, series publishing, favorites/progress, removal/dispute blocking and resolution, automatic state machine with rollback/public view, manual workflow with rights approval/channel verification/publication/removal, server-only OAuth credentials table.
- E2E (`e2e/phase1.spec.ts`, `e2e/phase2.spec.ts`, `e2e/navigation.spec.ts`): public catalogue/pages, film submission mandatory authorization UI, series submission/seasons/episodes/per-episode agreement, staff moderation/publication, evidence view/export, YouTube dashboard manual queue/metadata/copy controls, removal request UI, public series/episode playback, and shared desktop/mobile navigation plus unsaved-submission confirmation (see [docs/NAVIGATION.md](NAVIGATION.md)).
- Commands: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:db`, `pnpm build`, `pnpm test:e2e`.

Local verification: TypeScript 0 errors, ESLint 0 errors/warnings, unit tests 137/137 (9 files), DB tests 49/49 (6 files), production build passed, E2E 21/21 (phase1 14, phase2 3, navigation 4). Exact production verification results are recorded in `docs/PHASE_2_0_FINAL_REPORT.md` and updated in `docs/PRODUCTION_OPERATIONS.md`.

## 6. Production verification checklist (manual-first launch)

- [ ] Deploy verified implementation to production; confirm existing 8 films/`Hands` 404/auth/contact.
- [ ] Confirm production DB migrations applied and pre-deploy backup verified.
- [ ] Complete owner-approved Google OAuth consent as administrator on `/admin/youtube` selecting the official Indie Society brand channel (not a personal channel).
- [ ] Confirm encrypted token persistence and automatic refresh monitoring (no tokens exposed/logged).
- [ ] Create an approved, authorized **owned/authorized test work** (never a real third-party film) with all rights declarations and agreement evidence.
- [ ] Manual workflow: queue → access source → copy title/description → private/unlisted test upload in YouTube Studio → paste URL → verify official channel ownership → confirm non-public/private visibility handling → set Public/verify → publish official embed → confirm Indie Society playback uses official YouTube video.
- [ ] Verify metadata edit/description attribution and Copy Title/Copy Description controls.
- [ ] Verify removal request blocks new uploads, staff resolution hides embed/unpublishes, and removal completes.
- [ ] Verify automatic upload controls remain hidden with flag `false`.
- [ ] **Owner action:** Verify ownership of `https://indiesociety.online` in Google Search Console under the `indiesocietyapp@gmail.com` account (DNS TXT at Porkbun or Search Console HTML file), wait 24 hours, then retry branding verification in Google Auth Platform. Data Access verification is disabled until branding verification is published; prepare the truthful demo video afterwards and do not fabricate submission.
- [ ] Complete Google branding verification and prepare/submit Data Access verification only when owner-approved and demo materials are accurate; verification is not complete until Google confirms approval.

## 7. Remaining owner / legal actions

- **Legal review required:** qualified attorney review of the YouTube Distribution Agreement, Privacy Policy, Terms and Submission Guidelines before distributing third-party works on YouTube.
- **Google verification:** owner approved proceeding; branding verification and Data Access verification require a truthful demonstration video of the deployed app (owner approval before public upload of demo if Google requires a public link) and Google approval; verification is not complete until Google says so.
- **YouTube API compliance/audit:** if Google restricts uploads/publication pending API audit, comply with Google's process; do not bypass restrictions. Manual workflow remains available.
- **Channel connection:** owner/administrator Google login, MFA/consent and selection of the official Indie Society brand channel is required; use `OWNER ACTION REQUIRED` if blocked.
- **Test content rights:** use only content owned/authorised by the operator for test uploads.

# Indie Society Phase 2.0 Final Report

Date: 24 December 2026

Status legend: **Implemented/Verified** · **Blocked** · **Not implemented** · **Owner action required** · **Legal review required**

## Navigation consistency fix (included in Phase 2.0 release)

- **Implemented/Verified:** One shared `SiteShell` now wraps public, dashboard/submission, settings/watchlist, creator and staff routes; the Classic Darkroom 64px desktop rail and mobile top-bar drawer remain present across homepage, films, series, episode playback, discovery/search, filmmaker profiles, watchlist, dashboard, submission workflows, account settings and moderation/staff pages. Logo and Home always link to `/`. Active states, staff-only visibility, mobile access to Home/Discover/Films/Series/Watchlist/Dashboard, form width, and unsaved film/series confirmation (cleared after successful draft save) are covered by `e2e/navigation.spec.ts` and existing responsive E2E checks. See `docs/NAVIGATION.md`.
- **Not applicable:** No duplicate global header/banner is rendered; auth pages keep their focused sign-in layout with a home logo. Safari/Firefox remain unverified on this Windows environment (Chromium/Playwright).

## A. Films and episodic series

- **Implemented/Verified:** Existing 8 published curated films preserved; `Hands` remains an unpublished draft (`/films/hands` 404). Additive series/seasons/episodes/credits/genres/moderation reviews/favorites/episode progress tables, creator series submission wizard and management dashboard, public `/series`, series detail, episode playback, `/browse`, series watchlist and episode progress/Continue Watching, staff `/admin/series` moderation and publication, public RLS views, and series-media storage policies.
- **Verification:** Unit, DB tests (`tests/db/phase2.test.ts`), Phase 2 E2E, and production smoke results will be recorded below after deployment.

## B. Mandatory YouTube distribution authorization

- **Implemented/Verified:** Required for every new creator film and every series episode separately; drafts save without acceptance; final submission blocked server-side until all five rights declarations and both affirmative (never pre-checked) checkboxes are accepted. Exact agreement version/text/SHA-256, account/email, work identity/title, UTC timestamp, checkbox values, rights declarations, IP/user-agent evidence, status and event history are stored; original acceptance fields are immutable; evidence is staff-only with viewer and downloadable report. Removal/dispute workflow blocks new uploads while open and supports withdrawal/unpublishing.
- **Agreement versions:** `2026-12-24.1` preserved; current `2026-12-24.2`, SHA-256 `c5d206bb73371b848a47ef943808e581013e65152c9620893d7dacca5d9eea5d`, clarifies manual YouTube Studio uploads (launch default), automated API uploads, official channel verification, attribution and removal.
- **Legal review required:** Agreement and updated Privacy/Terms/Submission Guidelines are flagged for qualified attorney review before actual third-party YouTube distribution; they do not independently verify third-party rights or guarantee copyright clearance.

## C. YouTube integration (manual-first launch)

- **Implemented/Verified:** Staff `/admin/youtube` manual workflow: approved/authorized work queue with explicit staff rights confirmation, secure authorized source access/download links, generated title/description with mandatory filmmaker attribution and approved links, Copy Title/Copy Description/Copy Source URL buttons, YouTube URL/video-ID validation, official channel ownership verification through YouTube Data API `videos.list`, explicit official embed publication/unpublishing/removal tracking. Shared upload records/events/audit/publication view.
- **Preserved automatic integration:** Google OAuth, encrypted server-only token storage (`youtube_oauth_credentials`, AES-256-GCM via `YOUTUBE_TOKEN_ENCRYPTION_KEY`), refresh-token rotation/preservation, automatic access-token refresh, queue, private resumable upload, explicit publication, metadata updates, error handling, monitoring, removal. Feature flag `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false` set in Netlify production; automatic UI/actions hidden and rejected server-side while disabled; manual uploads stay available if enabled later.
- **OAuth verification status:** Google Cloud project `poised-trail-518701-h4`, OAuth client `Indie Society Production`, redirect URI `https://indiesociety.online/admin/youtube/oauth/callback`, External audience + In production, scopes `youtube` and `youtube.upload`, branding/justification fields saved. **Verification is NOT complete until Google approves it; submission status and any owner/Google actions are recorded below.**
- **Owner action required / pending:** Official Indie Society brand channel Google consent/channel selection; live OAuth callback/token persistence/refresh verification; private test upload using owned/authorized content; demonstration video and Data Access verification submission once accurate and owner-approved; any YouTube API compliance audit restrictions must be respected (never bypassed).
- **Not implemented (by design):** Automatic uploads are not enabled in production at launch; no real third-party uploads before legal review/rights verification.

## D. Filmmaker attribution

- **Implemented/Verified:** Generated YouTube descriptions include work title/series-season-episode context, creator/director display name, principal credits, production company, Indie Society profile link, work page link, approved website and public social links, and rights/attribution notice; empty optional sections omitted; mandatory creator name/profile/work links validated before saving/uploading so staff cannot silently remove attribution. Filmmaker attribution/filmography preserved on public profiles and work pages.

## E. Security, privacy and testing

- **Implemented/Verified:** Server-only encrypted OAuth credentials with no browser grants/RLS; API failures/revocation handled; temporary failures retained; tokens never logged/exposed. Mandatory acceptance records immutable; audit-log FK cleanup trigger fix and strict API-role delete immutability; series moderation private notes isolated from creator feedback; public series/episode views fixed under RLS. Updated Privacy/Terms/Submission Guidelines for authorization evidence, IP/user-agent, manual/automated YouTube use, Google API Limited Use statement, retention and removal rights.
- **Test results (local, verified):** `pnpm typecheck` 0 errors; `pnpm lint` 0 errors/warnings; `pnpm test` 137/137 unit tests (9 files); `pnpm test:db` 49/49 DB tests (6 files); `pnpm build` passed; E2E 21/21 passed across `e2e/phase1.spec.ts` (14), `e2e/phase2.spec.ts` (3) and `e2e/navigation.spec.ts` (4), Chromium against the local production build. Browser coverage: Chromium only; Firefox/Safari not installed/verified.

## F. Deployment and production verification

- **Production:** `https://indiesociety.online` (Netlify Free, GitHub Actions CI/CD from `cenji341/indie-society` `main`, Supabase `npxhpftsogmnwakgfrkz`). Phase 2.0 migrations applied additively (`20261224010000`–`20261224011000`); pre-release backup and isolated restore verified.
- **Deployment/verification results:** Recorded below after final test/cleanup/commit/deploy and production smoke.

## Remaining owner actions / blockers

- **OWNER ACTION REQUIRED** items and exact instructions are listed in the final delivery message.

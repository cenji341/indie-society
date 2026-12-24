# Phase 1.8 — Filmmaker Accounts, Portfolios and Submissions

Date: 24 December 2026

## 1. Existing foundation preserved

The Phase 1.5 account model was reused (no duplicate accounts): `profiles` roles `member | filmmaker | moderator | admin`, `filmmaker_profiles` self-service activation, 5-step submission wizard, private `submission-media`, revisions, moderation queue/review/feedback/private notes, publish/unpublish, notifications and append-only audit log. All permissions remain enforced by RLS/RPCs and server-side checks.

## 2. Filmmaker onboarding and profile improvements

- Flow unchanged and verified: register → verify email (Supabase Auth) → sign in → dashboard → activate filmmaker profile (no admin approval; role becomes filmmaker) → edit bio/location/website/social links/IMDb → submit film → track review → respond to changes → published film appears on public portfolio.
- Added optional **IMDb profile URL** (`filmmaker_profiles.imdb_url`, migration `20261223130000_engagement_and_beta.sql`, exposed via updated `filmmaker_directory` view in `20261223130100_filmmaker_imdb_view.sql`): HTTPS-only, `imdb.com` host validation in Zod + DB check constraint, own-row column grants/RLS, displayed publicly as "IMDb ↗" and included in Person JSON-LD `sameAs` alongside website/social links.
- Public portfolio `/filmmakers/[username]`: professional name, avatar (real upload or initials), username/member link, voluntary location, join date, biography, website/social links + IMDb, Report action, published filmography grid, additional film credits, Person JSON-LD, canonical/OG metadata, noindex until published work exists.
- Directory `/filmmakers`: lists only active filmmaker-role profiles with search by professional/display name/username and pagination; no fake profiles; curated film creators are not listed as members. Empty state is honest while no real filmmaker has joined.
- Profile editing remains owner-only via RLS and server actions; avatar uploads now additionally verified server-side by magic bytes (`verifyUploadedImageAction`) before saving the path.

## 3. Film submissions, rights, AI disclosure and status tracking

- 5-step wizard preserved: basic details, credits, media uploads, rights/declarations/AI disclosure, review & submit; drafts saved/resumed; editing after changes requested; revisions for approved films.
- **Human-Created Film Policy** disclosure preserved exactly: "Was generative AI used to create any visual elements in this film?" with three never-preselected options (No / Yes, minor supporting elements with optional explanation / Yes, substantial visual content with warning); conventional CGI/VFX/animation not treated as generative AI; substantial AI visuals not eligible; minor AI reviewed by a human; policy version `2026-12-23.2` persisted in Zod/actions/DB triggers/RPCs.
- Rights declarations preserved (original work/ownership or distribution authority, publicly available, artwork permission, public viewing link, content labels, guidelines acceptance, creative process notes for staff).
- Upload security improved: poster/still uploads to private `submission-media` are verified after upload by a server action that downloads with the owner's session (storage RLS), checks file size and real image signature (JPEG/PNG/WebP magic bytes) against the path extension, and deletes mismatched objects; browser MIME is never trusted alone. Curated admin uploads now also check magic bytes before writing to storage. SVG/HTML/executable payloads are rejected; bucket MIME/size limits and owner-folder storage RLS remain.
- Status model unchanged: Draft → Submitted/Pending review → Changes requested / Approved / Rejected → Published; filmmaker dashboard shows counts, status badges, feedback (shown via `my_film_feedback` view) and revision state; private moderator notes remain inaccessible to filmmakers.
- Public film pages continue to label curated films separately from filmmaker submissions and never fabricate filmmaker accounts.

## 4. Staff moderation improvements and credit/curation separation

- Moderation workflow preserved: queue filters, full metadata/rights/AI disclosure/source evidence view, request changes (required feedback), approve with optional feedback, reject with policy reason/category, publish/unpublish, feature placement, revision approval/rejection, curated licensing/provenance card, audit log.
- New staff surfaces:
  - `/admin/feedback`: public feedback/takedown/bug/playback/metadata reports with status filters (open/reviewing/resolved/dismissed), film/page context, optional reply email, internal notes and staff handler attribution. Server action enforces `canModerate` + RLS staff-only update.
  - `/admin/users`: existing role/spotlight management plus **account deletion requests** (pending/completed/declined), admin-only resolution form calling `admin_resolve_account_deletion` RPC which records actor/time/notes and writes an audit entry (`account_deletion_resolved`).
  - `/admin/analytics`: admin-only 7/30-day aggregate product analytics.
- Curated vs filmmaker separation preserved: `source_type`, `owner_id NULL` constraint for curated records, creator attribution and license evidence on curated pages, no automatic ownership assignment to new accounts; claiming curated works requires staff verification (not automated).

## 5. Reporting and takedown

- Public `/feedback` page works without an account: topics include bug, playback, mobile, account, feature, metadata correction, copyright/takedown, incorrect attribution, unauthorized upload, misleading creator claim, policy violation (including AI disclosure), private security report and other. Optional reply email; film context resolved server-side only for published slugs; honeypot field; plain-language explanation that reports are human-reviewed and do not auto-remove content, while staff may unpublish disputed content while reviewing it.
- Authenticated members retain the per-film/per-profile Report dialog (moderation queue `/admin/reports`, AI disclosure reason, rate limited and duplicate-protected by DB triggers).
- Feedback transport hardened (`20261223130000_engagement_and_beta.sql` + `20261223130200_harden_feedback_inserts.sql`): direct client INSERT grants/policies removed; the validated server action writes via the server-only key after computing a salted SHA-256 submitter hash (raw IP never stored); DB trigger validates published film linkage, ownership and throttles 5/hour per submitter hash and 8/hour per account. Staff read/update only; users can read only their own rows via RLS.
- Contact/privacy/terms pages updated to describe the feedback/takedown route and account deletion request flow; legal drafts remain flagged for owner/legal review.

## 6. Account deletion request workflow (actual behavior)

- Signed-in member submits a request in `/dashboard/settings` (optional reason + confirmation checkbox). Stored in `account_deletion_requests` (RLS: own insert/select, staff select; one pending request per user via partial unique index).
- Admin sees pending requests in `/admin/users`, verifies identity out-of-band, unpublishes/handles any published films, removes the Auth user via Supabase admin tooling, then records resolution (`completed`/`declined`) with notes → audited.
- **Recording resolution does not automatically delete data.** Actual data removal is a staff-run operation; published films are not silently destroyed; moderation/audit/licensing records may be retained; feedback rows have `user_id` set null on profile removal. This is documented in the UI, Privacy Policy and Terms.

## 7. Database changes

- `filmmaker_profiles.imdb_url` + HTTPS IMDb constraint (`20261223130000_engagement_and_beta.sql`); directory view updated (`20261223130100_filmmaker_imdb_view.sql`).
- `feedback_submissions` + trigger/throttling + RLS (`20261223130000_engagement_and_beta.sql`); client insert grants/policy revoked (`20261223130200_harden_feedback_inserts.sql`).
- `account_deletion_requests` + partial unique pending index + `admin_resolve_account_deletion` audited RPC.
- Existing tables/policies/data preserved; no resets; no production data removed.

## 8. Security policies

- New tables have RLS enabled, explicit grants and least-privilege policies; ownership checks enforced (profiles/feedback/progress/deletion).
- Staff checks use `is_moderator()`/`is_admin()` from DB, never client-controlled role fields.
- Service-role key remains server-only; feedback insert uses it only server-side after Zod/honeypot validation.
- No client INSERT/UPDATE/Delete grants on feedback or analytics; progress own-only and published-film-only; deletion resolution admin-only RPC with audit.
- Upload magic-byte verification added; file size/MIME/extension/path ownership rules preserved; no executable/SVG uploads.

## 9. Verification

- Unit: profile IMDb validation (valid https IMDb, rejects http/evil host), feedback validation categories/honeypot/detail requirements, search/profile tests.
- DB: `tests/db/engagement.test.ts` (IMDb update/constraint/directory view, feedback direct-insert denial/staff triage/rate limit/draft-film rejection, deletion request isolation/admin-only resolution/audit).
- E2E: existing Workflows A–F (registration, onboarding, submission/uploads, moderation changes/resubmit/approve/publish, AI policy rejection), new Phase 1.7–1.9 test (anonymous copyright report + staff triage, progress, deletion request + admin resolution, non-staff denial).
- Production browser smoke: temp member signed in, activated filmmaker profile via real UI, public portfolio showed IMDb link and bio, submission wizard loaded with policy; temp user removed afterwards.

## 10. Remaining limitations

- Real signup verification email depends on Supabase SMTP configuration (built-in sender rate-limited; not verified to a real inbox).
- Public feedback rate limiting is hash-based per hour and can be evaded by distributed sources; no CAPTCHA/paid anti-spam service was added. Monitor `/admin/feedback` and logs.
- Account deletion is a staff-processed request, not instant self-service deletion.
- No real filmmaker account/film submission exists in production yet (directory honestly shows none); first real filmmaker onboarding remains an owner/beta activity.

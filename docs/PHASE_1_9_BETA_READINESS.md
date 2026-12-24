# Phase 1.9 — Public Beta Readiness

Date: 24 December 2026

## 1. Security audit

### Reviewed and verified

- **Authentication:** Supabase Auth SSR cookie sessions validated with `auth.getUser()`; `proxy.ts` optimistic redirects only — layouts/pages/actions/RLS authoritative. Production Site URL and path-scoped redirect allow list configured; `mailer_autoconfirm=false`; password min length 8. Sign in/sign out/session refresh/safe redirect handling covered by unit/E2E and production sign-in smoke.
- **Authorization & RLS:** all public tables have RLS enabled and explicit column/table grants. New tables:
  - `user_film_progress`: own-only select/insert/update/delete; insert/update additionally require the film to be approved+published; no staff read; anon has no grants.
  - `feedback_submissions`: no client INSERT/UPDATE/DELETE grants for anon/authenticated; only staff/own SELECT and staff UPDATE policies; writes go through the validated server action using the server-only key. Trigger validates published film linkage, ownership, and throttles per submitter hash/account.
  - `account_deletion_requests`: own insert/select + staff select only; admin-only `admin_resolve_account_deletion` security-definer RPC checks `is_admin()`, enforces pending status/valid input and writes an audit row.
  - `platform_events`: no direct DML grants; public insert only via `record_platform_event` security-definer RPC with allow-listed event names, published-film validation, sanitised metadata whitelist and no IP/user id; staff-only SELECT RLS.
- **Storage permissions:** buckets unchanged (`avatars` public, `film-posters`/`film-stills` public staff-write only, `submission-media` private owner/staff-read only); path ownership/extension policies remain. Upload content is now verified by magic bytes on client uploads and curated admin uploads, with automatic deletion of mismatched objects. No SVG/executable uploads.
- **API & server actions:** Zod validation on new routes/actions; `/api/progress` requires verified session + own published film; `/api/events` validates strict allow-listed schema and rejects unexpected metadata keys; `/api/client-errors` validates lengths/path and logs redacted fields only; `/api/cron/email` constant-time Bearer auth preserved; feedback server action validates length/email/path/category/honeypot and returns friendly errors without leaking internals.
- **Open redirects/CSRF:** auth redirects use canonical `getSiteUrl()` + `safeRedirectPath`; Next server actions enforce same-origin; forms use POST/server actions; no new redirect inputs added.
- **Secrets:** no secrets committed; `.env*`/`.local`/`.netlify` gitignored; service key imports `server-only`; production env split between browser-safe `NEXT_PUBLIC_*` and server-only secrets; GitHub Actions secrets masked.
- **Private content:** unpublished/rejected/unknown slugs return 404 from the `published_films` view (Hands 404 on production); public search/filters/sitemap/structured data use `published_films`/`filmmaker_directory` only; private `submission-media` not exposed; analytics film ids validated against published films.
- **Headers/CSP:** per-request nonce CSP (`strict-dynamic`, no production unsafe-eval, allow-listed Supabase/YouTube nocookie/Vimeo), frame-ancestors none, nosniff, frame DENY, referrer policy, permissions policy, COOP, HSTS; `X-Powered-By` absent; verified on production.
- **Error handling:** production errors return generic messages; structured logger redacts keys/tokens/emails/private notes/stacks; server error instrumentation logs redacted route/method/path/digest; client error boundary reports sanitised message only.
- **Rate limiting:** Supabase Auth provider limits; DB triggers throttle reports; new DB trigger throttles feedback per submitter hash (salted IP hash, 5/hour) and per account (8/hour); error endpoints/public analytics are bounded by schema/size but have no dedicated app-layer limiter (residual).
- **Account deletion/session handling:** request workflow audited; sign out clears Supabase session and redirects home; protected routes redirect unauthenticated users; non-staff admin redirects to `/dashboard?error=forbidden`.

### Fixes made in this phase

1. Revoked direct client INSERT grants/policy on `feedback_submissions` and moved writes to the server-only validated server action with salted-IP throttling (`20261223130200_harden_feedback_inserts.sql`).
2. Added server-side magic-byte verification for avatar/poster/still uploads and curated admin uploads; deleted mismatched objects.
3. Updated `published_films` view `search_text`/`credit_names` safely with `security_invoker` and published-only filter.
4. Added strict Zod schema for analytics metadata (`.strict()`) and DB whitelist to drop unexpected keys; no raw search strings/IPs/user ids stored.
5. Added DB constraints for IMDb URL (HTTPS + imdb.com host), feedback/deletion/progress bounds, published-film checks in feedback trigger, and own/admin RLS policies.
6. Hardened `proxy.ts` nonce generation with web-standard `btoa` (removes Node `Buffer` dependency for Netlify Edge runtime).
7. Added `eslint` ignores for generated `.netlify`/`.vercel` output so local build artifacts are never linted.
8. **Fixed pre-hydration credential/query-string leak found during production smoke:** client-rendered forms with `<form onSubmit>` and no `method` default to GET if submitted before hydration, which put the entered email/password (login) or other form fields into the URL query string. All client forms in `components/auth/*`, settings, feedback, report dialog, filmmaker profile, curated form and moderation controls now set `method="post"` (server-rendered action forms already POST). Verified no `<form onSubmit>` without `method="post"` remains.

### Residual risks (documented, not blocking limited beta)

- No malware/AV scanning for uploads; magic-byte/size/MIME/extension checks limit formats to JPEG/PNG/WebP but a polyglot image could still be served from public image buckets (served with image content types, not executed in page context due CSP).
- Public `/api/events` and `/api/client-errors` have no per-IP rate limiter/CAPTCHA; schema/size limits and log redaction apply. Monitor hosting logs and purge analytics rows if abused.
- Feedback throttling hash relies on `FEEDBACK_RATE_LIMIT_SALT` (set in production) and `x-forwarded-for`; distributed abuse would need edge/WAF rules or a CAPTCHA service (not purchased).
- CSP keeps `style-src 'unsafe-inline'` (React inline styles/Next font styles) and `'strict-dynamic'`; Netlify Free's injected `/.netlify/scripts/hud?variant=public` badge script is blocked by CSP (console-only noise).
- No backups/PITR verified (see Operations); no transactional email/SMTP configured; legal drafts not attorney-reviewed; no account self-service instant deletion.
- Staff resolution of account deletion does not itself delete Auth records (manual Supabase operation documented).

## 2. Upload security

- Browser uploads go directly to Supabase Storage under the user's own `{userId}/...` folder with bucket MIME allow-list (JPEG/PNG/WebP) and size limits (5 MB avatars, 10 MB submission-media), extension/path validation in server actions, and post-upload server magic-byte verification (`verifyUploadedImageAction`).
- Curated admin form reads bytes server-side, verifies signature matches extension before upload, stores only under `{adminId}/curated/...` private bucket, and cleans up uploaded files if validation/RPC fails.
- Generated UUID filenames prevent overwrite/collision; upsert disabled; storage RLS prevents writing into other users' folders.
- No executable/SVG/HTML uploads accepted; public buckets only staff-writable for approved film media; unpublish removes public copies per existing workflow.
- Malware scanning unavailable/not purchased → documented limitation with compensating controls above.

## 3. Performance optimization (actual measurements)

Measurements on production `https://indiesociety.online` via Playwright Chromium (scripts in `.local/`, gitignored):

- **Cold first desktop load** (first Netlify Free function invocation): TTFB ~3.08 s, DOMContentLoaded ~10.48 s, load ~11.03 s, LCP ~11.06 s, **CLS 0**, 50 resources / 589 KB.
- **Warm measurements (repeated production runs):** desktop 1440×900 TTFB 231–351 ms, DOMContentLoaded 783–874 ms, load 911–1297 ms, **LCP 960–1328 ms, CLS 0**, ~502 KB transfer; mobile 390×844 TTFB 124–262 ms, DOMContentLoaded 706–788 ms, load 867–895 ms, **LCP 784–896 ms, CLS 0**, ~490–508 KB; film detail desktop TTFB 726 ms, load 1024 ms, LCP 1044 ms, CLS 0, 471 KB.
- Homepage payload uses real Supabase images through `next/image` (responsive sizes, priority only for hero/first cards, lazy below fold); all 22 homepage images loaded on desktop smoke; 8/8 film detail images loaded. Fonts self-hosted via `next/font` (`display=swap`). No client-side data libraries beyond Supabase/React/Radix/Lucide/React Hook Form/Zod already present.
- Improvements made: removed duplicate homepage rows/queries; single published-films query feeds recent/short/genre rows; `continue-watching` and progress queries are indexed and parallelized; `published_films` search uses a single computed column; poster alt/lazy loading; skeleton loading routes preserved.
- Recommendation: Netlify Free cold starts are the dominant first-visit latency; warm responses are sub-second. Keep-alive scheduling or a paid plan is not enabled (cost approval required). Monitor bandwidth/credits.

## 4. SEO and sharing

- Unique titles/descriptions/canonicals on home, catalogue, film pages, filmmaker pages, feedback, legal pages; root metadataBase from canonical `NEXT_PUBLIC_SITE_URL`; production canonical URLs verified as `https://indiesociety.online/...`.
- Open Graph/Twitter metadata for films (real poster only), filmmaker profiles (real avatar if present), home/static pages; `Movie` JSON-LD uses verified metadata only (name, description, url, real image, year, runtime/duration, genre, director, country, license/creator/studio/creditText for curated films, real video embed/content URL only); filmmaker `Person` JSON-LD with sameAs website/socials/IMDb; home `WebSite` + `SearchAction`.
- `sitemap.xml` dynamic: static routes (incl. `/feedback`) + only published film URLs + filmmaker pages with published work; **Hands absent**; production sitemap verified listing exactly 8 film slugs.
- `robots.txt`: allows public, disallows `/admin`, `/dashboard`, `/submit`, `/auth`, auth pages, `/api/`, `/feedback?`; sitemap/host set to canonical domain. Private route metadata noindex; 404 page noindex.
- No structured data or previews exist for unpublished films; production `/films/hands` is 404 with noindex meta.

## 5. Legal and policy pages

- Public pages verified/updated to match implementation: Privacy Policy (account/profile/submission data, viewing progress, feedback/takedown submissions with optional email + salted IP hash, account deletion requests, aggregate cookieless analytics, error logging, providers incl. Supabase/Vercel/YouTube/Vimeo/Wikimedia/Resend-when-configured, retention), Terms of Use (Human-Created Film Policy, reports/copyright/takedown, account deletion requests), Community Guidelines, Submission Guidelines (incl. `/submission-guidelines#human-created-films`), About (public beta messaging, feedback, real features), Contact (feedback channel, honest operator-contact notice), `/feedback` (reporting process, copyright/takedown, no automatic removal).
- No legal entity, physical address, attorney review or fake contact details invented. Draft notices still flag owner/legal review; `NEXT_PUBLIC_CONTACT_EMAIL` remains unset until a real monitored inbox is configured.

## 6. Account and data controls

- Settings: public profile editing (display name, username, bio, location, website, social links, email notification preference), avatar upload/remove, password change via reset email, sign out, account deletion request status/form.
- Password reset flow implemented (server action + Supabase email); real-inbox delivery blocked on SMTP configuration.
- Account deletion: recorded request → staff identity verification → manual Auth/data removal with published-film handling → audited resolution. Documented in UI/Privacy/Terms.
- Privacy controls: authenticated watchlist/progress owned by user; feedback anonymous allowed with optional email; no third-party analytics/trackers/cookies added; analytics can be removed by clearing `platform_events`.

## 7. Error monitoring

- `instrumentation.ts` exports `onRequestError`, logging redacted structured JSON (`server_request_error`) with message, digest, path without query string, method, route path/type, router kind/render source. No headers/cookies/stacks/tokens/emails logged (logger redacts patterns/keys).
- Client error boundaries (`app/error.tsx`, `app/global-error.tsx`) POST sanitised message/digest/path to `/api/client-errors`, which validates with Zod and logs `client_error` via the same redacted logger; user sees a calm branded error page with retry/home actions, never stack traces.
- Logs are collected in Netlify function/runtime logs (and Vercel if ever used). No paid monitoring SaaS account created; no secrets/PII logged. Server actions continue to return friendly user errors.

## 8. Analytics (privacy-conscious, first-party)

- New `platform_events` table + `record_platform_event` RPC + `/api/events` route + `SiteAnalytics`/`AnalyticsEvent` client components:
  - Events: `page_view`, `film_view`, `playback_start`, `playback_error`, `playback_complete`, `search`, `submission_start`, `submission_complete`.
  - Stored: event type, optional published film id, site-relative path, whitelisted metadata (query_length, result_count, seconds, provider, reason), timestamp. **No IP, user id, cookies, raw search text, or ad identifiers.** Private prefixes (`/admin`, `/dashboard`, `/submit`, `/auth`, login/signup/reset/verify) excluded. Local dev/test hostnames excluded to avoid polluting production metrics.
  - Admin `/admin/analytics`: 7-day/30-day totals, counts by event type, per-film page views/playback starts/completions.
  - No consent banner added because no cookies/tracking identifiers are used; the Privacy Policy explains the aggregate cookieless events. Owner/legal review should confirm applicable requirements.
  - No paid analytics service enabled.

## 9. Public beta messaging and feedback

- Subtle beta labeling in footer ("Public beta — the catalogue is growing"), About page Public beta section explaining the growing curated catalogue and inviting filmmakers to join/submit; no exaggerated claims, fake statistics, or invented features.
- Public feedback form at `/feedback` (linked in footer, mobile drawer, contact page and film pages) covers bugs, playback, mobile layout, account problems, feature suggestions, metadata corrections, copyright/takedown, attribution, unauthorized uploads, misleading creator claims, policy/AI concerns, security reports and other; honeypot + DB throttling; optional email; staff triage at `/admin/feedback`.

## 10. Launch checklist

See `docs/LAUNCH_CHECKLIST.md` for the current status matrix (completed / blocked / unverified) covering infrastructure, streaming, filmmakers, security, UX, and public launch.

## 11. Real browser testing

- Production (real domain): Chromium desktop 1920/1440/1024, tablet 768, mobile 390/320; home, catalogue, film detail, feedback; no horizontal overflow; playback/seek verified; mobile drawer verified; 22/22 images loaded; screenshots saved `.local/screenshots/prod-*.png`.
- Local production-build E2E: Chromium desktop + viewports 320–1920 across public, auth, dashboard, submission wizard, admin and legal routes with screenshots.
- Firefox and WebKit/Safari were **not** installed/run; no claim is made for those browsers.

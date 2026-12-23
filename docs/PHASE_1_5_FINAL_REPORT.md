# Indie Society — Phase 1.5 Final Report

Date: 23 December 2026
Repository: `C:\Users\bellc\indie-society` (branch `main`, local only, no remote)
Hosted Supabase project: `npxhpftsogmnwakgfrkz` (indie-society, us-west-2, PostgreSQL 17.12)

> **Final verdict: NOT READY FOR PUBLIC LAUNCH YET** — all application, design, security, email infrastructure, curated-film preparation and automated checks are implemented and passing locally, but owner-controlled external items remain (production deployment/domain, real SMTP/Resend verification with real inbox, legal/contact approval, backup strategy and first real administrator). See Section 13/15 and `docs/LAUNCH_CHECKLIST.md`.

---

## 1. Starting Git / environment state

- Starting history: clean `main` at `8944b38` with local commits `600a612`, `84e4c8d`, `701d88a`, `8944b38`; no remote configured; `.env.local` present and gitignored.
- **Secret incident found and remediated:** three root-level tracked files had **Supabase key values as filenames** (legacy anon JWT, publishable key, `sb_secret_…` key); their contents were not key values. Local-only history was rewritten with `git filter-branch`, reflogs expired, backup refs removed and aggressive GC run. No reachable Git object contains key-like paths or current secret values. Rewritten baseline commits: `8fcc0e4` → `197d8d5` → `d2c315e` → `cf88365`.
- **Exposed secret key rotated:** created replacement Supabase secret key `indie_society_server` via Management API, updated `.env.local`/`.local/keys.json` without printing values, deleted exposed default secret key; verified old key HTTP **401**, new key HTTP **200** (REST + service-role claim RPC). No secret values committed.
- Environment: Windows 11, Node 26.14.0, pnpm 12.30.1, Git 2.51.0; no Docker/WSL, so linked hosted Supabase is used for DB/E2E verification. Hosted DB baseline was clean (10 genres, empty spotlight setting, zero users/films/media/storage/audit).
- Hosted Auth settings verified: `mailer_autoconfirm=false`, `password_min_length=8`, redirect allow-list localhost only (production URLs still owner action).

## 2. Exact changes

### A. Security, deployment prep & observability
- `proxy.ts` rebuilds a per-request nonce CSP (`strict-dynamic`, no production `unsafe-eval`, frame-src only YouTube nocookie/Vimeo, Supabase connect/img allow-list, `frame-ancestors 'none'`, `object-src 'none'`, `form-action 'self'`, `upgrade-insecure-requests` on HTTPS); adds HSTS on HTTPS, nosniff, Referrer-Policy, X-Frame-Options, Permissions-Policy, COOP, X-DNS-Prefetch-Control. Logic moved to testable `lib/security/csp.ts`. `next.config.ts` disables `X-Powered-By` and limits image remote patterns.
- Auth layouts render dynamically for nonce compatibility; auth email redirects use canonical `getSiteUrl()` (not request Origin); `safeRedirectPath` rejects backslashes; `getSiteUrl()` validates URLs/credentials and falls back to local.
- Public `/api/health` returns coarse status only (app/db/site URL/email provider/cron auth/canonical origin; 503 if DB unavailable). `lib/observability/logger.ts` redacts sensitive keys, bearer/JWT/Supabase keys and email addresses, truncates, omits stacks.
- `vercel.json` cron `*/5 * * * *` for `/api/cron/email`; `scripts/email-worker.mjs` (`pnpm email:worker`); `.env.example` cleaned/updated; `.gitignore` verified.
- Residual documented allowance: CSP `style-src 'unsafe-inline'` (React style attributes/Next font styles); backups/PITR not guaranteed (see `docs/SECURITY_CHECKLIST.md`).

### B. Transactional email delivery (Stage 3)
- Migration `supabase/migrations/20261223100000_email_outbox.sql`: `profiles.email_notifications_enabled` default true; `email_outbox` table; `notifications_enqueue_email` trigger (skips opted-out, idempotent per notification, no private notes); service-role RPCs `claim_email_outbox`, `mark_email_outbox_sent`, `mark_email_outbox_failed` (retry/backoff/stale locks); admin-only `admin_requeue_email` audited as `email_requeued`; RLS admin-only read / no client writes.
- `lib/email/templates.ts` (escaped HTML + text, brand palette, safe relative links, no private data), `lib/email/provider.ts` (Resend HTTP adapter, idempotency key, timeout/retry classification), `lib/email/worker.ts` (claims/sends/marks/retries/fails with injected dependencies), `lib/supabase/admin.ts` (server-only).
- `app/api/cron/email/route.ts` GET/POST with timing-safe Bearer `CRON_SECRET`; 401 unauth/wrong; 503 unconfigured; 400 invalid limit; no-store.
- Admin `/admin/emails` page + nav + requeue button (masked recipient addresses, counts, provider/worker warnings); settings email preference checkbox wired through Zod/action/DB; profile session types updated.

### C. Curated open-licensed film import (new requirement)
- Migration `supabase/migrations/20261223110000_curated_open_films.sql`: `films.source_type`, nullable `owner_id` with consistency constraint (`curated_open_license` ⇒ `owner_id NULL`); `curated_film_metadata` table + RLS (public only when parent approved+published; staff drafts; server-only writes); `published_films` view updated to left-join owner/metadata and expose `source_type`, null filmmaker identity for curated records; admin RPCs `admin_save_curated_film` / `admin_submit_curated_film`; `moderate_film`/`set_film_publication` updated to safely skip notifications for owner-less curated records and disallow `changes_requested`; curation audit actions.
- Admin UI `/admin/curated`, `/admin/curated/new`, `/admin/curated/[id]`: list, full metadata/credits/license/provenance/No-AI form, private poster/stills uploads, **private staff playback/end-credits preview**, submit-for-review action, links to existing staff review/publication. Admin nav link added.
- Staff review `/admin/submissions/[id]` shows curated licensing/provenance card, clear "not filmmaker-submitted" labeling and curated review copy (no changes-requested option); existing approval + publication controls retained.
- Public film page: **Curated Open-Licensed Film** badge (exact label), no fake filmmaker profile link, sidebar "Curated Open Film" card with original creator/studio + original source/license links, full **Film credits & licensing** section (creator, studio, license + link, attribution, copyright, original source, verified video source, evidence URL/date, exceptions, modifications/artwork notes, No AI evidence, end-credits/playback notes, review evidence notes); exact seconds runtime display; JSON-LD adds license/creator/productionCompany/creditText; film cards/hero/sidebar widgets label curated entries without fake filmmaker identity.
- `scripts/prepare-curated-films.mjs` + `scripts/data/curated-films.json`; `pnpm curated:prepare`. Five verified private drafts created (IDs in `docs/CURATED_OPEN_FILMS.md`); no large video uploads/paid hosting—official Blender/Blender Studio YouTube embeds; 15 private artwork objects (~1MB total) in `submission-media/curated/...`.
- Docs `docs/CURATED_OPEN_FILMS.md` with per-film sources, licenses, attribution, exceptions, artwork provenance, No-AI evidence, playback/credit tests, private-draft status and owner publication steps.

### D. Classic Darkroom palette + film-first public redesign (superseding earlier design)
- Exact tokens in `app/globals.css`: bg `#0E0E0D`, card `#181816`, text `#F2EFE9`, muted `#8F8C84`, primary gold `#D4AF37`, secondary gold `#C9A44C`; dark `#0E0E0D` text on gold buttons; removed old red `#D64A43` etc across ~25 files; Fraunces/Inter and original wordmark retained.
- Desktop (≥1024) fixed left navigation rail (`SideRail`) with Indie Society mark, Home, Discover, Films A–Z, Filmmakers, Watchlist, Submit Film, account/dashboard; Lucide icons, aria labels/current, hover/focus tooltips, gold active indicator; mobile/tablet top bar + drawer; global rounded search in upper bar (all widths) wired to existing `/films?q=`.
- Homepage `app/(public)/(home)/page.tsx` + `loading.tsx`: when published films exist → near-full-width **film-first hero** (real still backdrop or real poster fallback via server-fetched `film_media`, title/synopsis/year/runtime/genre/creator, Watch Film/Details/Watchlist, selectable thumbnail stack + dots for up to 4 featured films, no autoplay); compact horizontal poster rows (Featured Films/Staff Picks, Recently Added, Short Films under 20m, real genre rows incl. Documentaries), 2:3 posters, arrows with disabled states, See All, native scroll/keyboard/touch; right discovery column with Staff Picks, Featured Filmmakers (real profiles with published work) and dismissible Discord community card + footer Discord icon/link using verified default invite `https://discord.gg/qPZKWvzjXE` (`lib/config/community.ts`, host/path allow-list, localStorage dismissal). No rankings/ratings/reviews/view stats.
- **Empty catalogue correction:** when zero films are published, homepage shows an original audience-first typographic/CSS/SVG hero (`A screening room for stories outside the mainstream.`), primary Explore the catalogue + Meet the filmmakers CTAs, quiet secondary filmmaker policy link, honest programme panel and real genre links — no submission-process panel/buttons, no giant "Independent cinema deserves to be seen" submission hero, no nonfunctional Watch button, no fake art/listings. Submission CTA band removed from homepage; Digital Darkroom copy relocated to `/about`; filmmaker spotlight shown only when admin selects one. Film-first hero automatically replaces empty state once real films are published.
- Film cards/rows/detail polished; dashboard/admin/auth/settings/legal pages updated to palette; reduced-motion global rules; no fabricated metadata.
- Legal/SEO/trust audit: legal drafts remain flagged for owner/legal review; `/contact` honestly warns while operator contact missing; sitemap/robots zero-film safe; real-media-only JSON-LD; 404 for unpublished films preserved (removed a streaming loading boundary that would soft-200 notFound).

### E. Documentation & tests
- Docs added/updated: `README.md`, `.env.example`, `docs/PHASE_1_5_AUDIT.md`, `docs/PHASE_1_5_FINAL_REPORT.md`, `docs/LAUNCH_CHECKLIST.md`, `docs/EMAIL_SETUP.md`, `docs/SECURITY_CHECKLIST.md`, `docs/CURATED_OPEN_FILMS.md`, `docs/DEPLOYMENT.md`, `docs/ADMIN_SETUP.md`, `docs/DEVELOPMENT_HANDOFF.md`.
- Tests updated/added: unit security/logger/CSP/invite (`tests/unit/security.test.ts`), email templates/provider/worker (`tests/unit/email.test.ts`), component tests for trust badges/community dismissal (`tests/unit/components.test.tsx`), DB email outbox (`tests/db/email-outbox.test.ts`), DB curated films (`tests/db/curated-films.test.ts`), E2E expanded to 12 tests incl. zero-film/empty state, public film hero/badges/carousel/sidebar/search/navigation/hero multi-slide/Discord invite & dismissal/settings preference/admin outbox/cron auth/CSP/health/curated drafts/responsive 8 widths and 19 screens.
- `vitest.config.mts` `fileParallelism: false` to keep hosted DB tests deterministic.

## 3. Preserved features

- Supabase Auth signup/login/email verification/password reset/sign out, SSR cookie sessions, protected routes; role protection and last-admin protection.
- Filmmaker onboarding, 5-step submission wizard, private uploads, drafts, resubmission, revisions, human moderation queue/review, feedback/private notes, approval/rejection/publish/unpublish, featured placement, spotlight, reports, audit log, watchlist, notifications, profile/settings.
- RLS, column grants, security-definer RPCs, storage isolation, append-only audit log (with FK maintenance), report rate limits/duplicate guards, upload MIME/extension/size checks, path ownership checks.
- Embedded playback: YouTube nocookie/Vimeo click-to-load, native HTML5 direct MP4/WebM/OGV, external fallback; trailers; stills; related films; real-media-only structured data.
- **No AI-Generated Visuals policy** version `2026-12-23.1`, exact declaration, unchecked default, server+DB enforcement in submission/approval/publication/revision/curation, human-only moderation, violation category, private reports. No AI-generated visual assets anywhere.
- SEO metadata/canonical/robots/sitemap; 404s for unpublished/rejected/unknown films; legal draft notices; contact honesty.

## 4. Security / policy verification

- Secret cleanup + key rotation verified (old key 401, new key 200); no secret values in working tree or Git objects; `.env*`/`.local` ignored.
- CSP header checked in E2E (different nonce per request, no `unsafe-eval`, strict-dynamic, frame-ancestors none); no CSP console violations on home/film detail; security headers/HSTS logic present; `X-Powered-By` absent.
- Open redirect tests; RLS/privilege escalation/private storage/audit immutability/No AI declaration tests pass; report throttling & duplicate handling remain DB-enforced.
- Email outbox: non-admin/member/anon cannot read or write; service-role-only claim/mark RPCs; admin requeue audited; templates escaped/no private notes; cron endpoint 401 without/wrong secret, 503 unconfigured; no unauthenticated send.
- Curated workflow: non-admin save/submit denied in DB tests (member/moderator/anon); private drafts invisible to public; fake owner insert rejected; approval/publication RPCs audited; no owner notifications; public metadata/attribution exposed only after publication; no fake filmmaker profile link; public curated layout verified mobile/desktop with no overflow.
- No-AI policy verified by unit/DB/E2E tests; original end credits preserved in embedded official uploads; derivative artwork uses licensed film frames without excluded logos.
- Known residuals: CSP style-src inline; no app-level rate limiter beyond Supabase Auth/report DB throttle; no webhook/bounce tracking; backups not configured; legal drafts; production SMTP/Resend unverified.

## 5. Email configuration / delivery status

- **Provider not configured:** no `RESEND_API_KEY`/`EMAIL_FROM` in production/local; Supabase Auth custom SMTP not configured. `RESEND_API_KEY` absent; local gitignored `CRON_SECRET` exists for endpoint auth tests; `/api/health` reports email_provider `not_configured` and worker auth `configured` locally.
- **No outbound transactional email has been sent or verified.** Queued outbox rows remain queued; worker returns 503 honestly when provider missing; admin page shows warning.
- Tested in unit/DB/E2E: trigger enqueue, preference opt-out/in, idempotency, retry/backoff/permanent failure, RLS/grants, admin requeue audit, recipient masking, endpoint auth. Real-inbox verification requires owner per `docs/EMAIL_SETUP.md` §8 (Resend verified domain/API key, DNS SPF/DKIM/DMARC, Supabase Auth custom SMTP, env vars, real notification → sent status → actual inbox delivery).
- Backups: Management API reports `walg_enabled=true`, `pitr_enabled=false`, `backups=[]`; schedule endpoint HTTP 402 (Enterprise required). Do not claim automated backups/PITR.

## 6. Deployment configuration / public URL status

- Not deployed; no remote/GitHub repository, Vercel project, custom domain or production DNS created (owner approval required). Public URL remains local `http://localhost:3000`.
- Prepared: `vercel.json` cron (`*/5 * * * *`; check plan limits/external scheduler fallback), `.env.example`, `docs/DEPLOYMENT.md`, `/api/health`, security headers, canonical URL normalization. Required production env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL=https://…`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` (optional), `CRON_SECRET`, server-only `SUPABASE_SECRET_KEY` (or legacy service role for worker), optional contact/social/Discord URLs.
- Owner steps: create remote/import Vercel (Node 22 LTS), apply migrations/seed if new project, set env, configure domain + Supabase Auth Site/Redirect URLs + SMTP, run production smoke checks and real email test. See `docs/DEPLOYMENT.md`.

## 7. Admin setup status

- **No administrator account exists** (hosted DB users = 0 before and after cleanup). No default/first-signup admin; no fake admin retained. Admin must be created after owner signup + verified email via `pnpm admin:grant --email …` (or `--user-id`).
- `/admin/curated` and `/admin/emails` are admin-only; moderators can review submissions but cannot access users/curated/emails admin pages. `/admin/emails` masks recipients and allows requeue of failed rows. All curated drafts await a real admin's human review/submission for review/publication.

## 8. Tests — exact counts and results

| Command | Result |
| --- | --- |
| `pnpm exec tsc --noEmit` | PASS — 0 errors |
| `pnpm exec eslint .` | PASS — 0 errors, 0 warnings |
| `pnpm test` | PASS — **95 tests / 6 files** |
| `pnpm test:db` | PASS — **29 tests / 3 files** (20 RLS/storage/policy + 5 email outbox + 4 curated films) |
| `pnpm build` | PASS — production build compiled |
| `pnpm test:e2e` | PASS — **12 tests / 1 spec file** (Chromium, production server, serial, 0 retries) |
| Curated browser playback (Windows browser MCP) | PASS — all 5 films played in-app; duration/audio/controls/seek confirmed; credit rolls visually verified (Sintel 14:32, Tears of Steel 10:01 credits / 12:06 final scene, Big Buck Bunny 9:30, Spring 7:28, Elephants Dream 10:38) |
| Curated mobile/desktop layout | PASS — 390px + 1440px layouts, no horizontal overflow; admin form/list preview and public curated licensing page verified |
| Live actual-site browser check | PASS — in-app browser MCP opened `http://localhost:3000`, verified rail links, search visibility, palette body colors, empty-state rendering |
| Real email delivery | **NOT VERIFIED — BLOCKED** (no provider/SMTP credentials; no outbound email sent) |
| Production deployment smoke | **NOT VERIFIED — BLOCKED** (not deployed) |

Test teardown removes test users/films/filestore objects; test-generated audit rows are purged via owner SQL maintenance with immutability trigger re-enabled during final cleanup (not an application path). Hosted DB at handoff: 5 private curated drafts, 0 users, 0 published films, 15 private curated storage objects.

## 9. Screens / viewports visually checked

- E2E responsive loop captures 19 routes × 8 widths = 152 screenshots + mobile nav drawer at 390px = **153 fresh screenshots** in `.local/screenshots` (plus curated manual evidence in `.local/curated-evidence`).
- Widths: **320, 375, 390, 430, 768, 1024, 1440, 1920 px** (heights 640/812/844/932/1024/768/900/1080).
- Routes: Home (empty state and film-first), Films catalogue, Film detail, Filmmakers directory, Filmmaker profile, Submission guidelines, Community guidelines, About, Contact, Privacy, Terms, Login, Signup; private Dashboard, Submission wizard revision, My films, Admin dashboard, Admin review, Admin emails. Additional inspected: `/admin/curated` list, `/admin/curated/new`, curated edit pages at 390/1440 with player, public curated licensing page at 390/1440.
- Visual inspection confirmed: Classic Darkroom palette/gold accents, desktop rail + tooltips, film hero thumbnails/dots, compact poster rows, right discovery sidebar/Discord invite card + footer icon, mobile drawer, no horizontal overflow, film-first layout when published, audience-first empty hero when no published films, curated licensing layout, accessible focus/active states.

## 10. Database / storage changes

- Migration `20261223100000_email_outbox.sql` (applied): `profiles.email_notifications_enabled`; `email_outbox` table/RLS/trigger; service-role RPCs; `admin_requeue_email`; grants.
- Migration `20261223110000_curated_open_films.sql` (applied): `films.source_type`, `owner_id` nullable + consistency constraint; `curated_film_metadata` table + RLS; updated `published_films` view; `admin_save_curated_film`, `admin_submit_curated_film`; updated `moderate_film` & `set_film_publication` for owner-less curated records.
- Hosted DB records: 5 curated private drafts (`owner_id NULL`, `draft` / `unpublished`), metadata/credits/genres/media populated, `no_ai_policy_version=2026-12-23.1`; 15 poster/still objects in private `submission-media/curated/<slug>/...`; no public copies; 0 users/profiles/published films/outbox/notifications; all test films/users/public copies removed; audit test rows purged via owner maintenance SQL.
- Storage: no large video files uploaded; no paid infrastructure created; public buckets unchanged.

## 11. Git commits / remote

- Rewritten baseline commits (after secret-filename history cleanup): `8fcc0e4` (foundation), `197d8d5` (policy/playback/hardening), `d2c315e` (docs), `cf88365` (verification state).
- Phase 1.5 commits on local `main`:
  - `36b4e4a` — `feat(platform): harden security and add transactional email outbox`
  - `7df8d7f` — `feat(curated): add audited open-licensed film import and prepare five private drafts`
  - `68fd502` — `feat(design): ship Classic Darkroom palette and film-first public experience`
  - `7271b6a` — `test(e2e): cover film-first UI, email/curated workflows and eight viewports`
  - Final docs commit (`docs: record Phase 1.5 launch readiness, audit and handoff`, HEAD at handoff) — contains README, audit, final report, launch checklist, email/security/curated setup, deployment, admin setup and handoff docs.
- Remote: **none configured**; nothing pushed/deployed. No secrets committed.

## 12. Remaining owner actions (exact steps)

1. **Legal/content:** have qualified counsel review `/privacy`, `/terms`, `/guidelines`, `/submission-guidelines`, `/about`; replace operator legal entity/address/contact placeholders; set `NEXT_PUBLIC_CONTACT_EMAIL` to a real monitored inbox (working contact form/email delivery required; `/contact` currently warns).
2. **Git remote & deployment:** create remote and push with owner approval; import into Vercel (Next.js, Node 22 LTS, `pnpm install --frozen-lockfile`, `pnpm build`); connect domain/DNS; set canonical `NEXT_PUBLIC_SITE_URL=https://…`.
3. **Supabase Auth:** set Site URL/Redirect URLs to production; configure Custom SMTP (`smtp.resend.com`: 465/587, user `resend`, API key, verified sender); keep confirm-email on; test real verification/reset emails.
4. **Transactional email:** create Resend API key on a verified domain (SPF/DKIM/DMARC); add `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `CRON_SECRET`, server-only `SUPABASE_SECRET_KEY` (or service-role) in Vercel; redeploy; trigger real notification for a test account; confirm `/admin/emails` reaches `sent` with provider id and real inbox receipt; test opt-out and requeue (`docs/EMAIL_SETUP.md` §8). Do not claim email works before this.
5. **Backups:** upgrade Supabase plan for PITR/backups or set up encrypted scheduled `pg_dump` + Storage export; test restore; record schedule.
6. **First real admin:** owner signs up/verifies email; run `pnpm admin:grant --email owner@example.com`; sign in and confirm `/admin` + `/admin/curated`.
7. **Publish curated films:** as real admin, `/admin/curated` → edit/review each of five private drafts → Submit for review → `/admin/submissions/[id]` approve → Publish; optionally feature. Confirm public film pages/licensing/player/end credits and homepage automatically switches to film-first hero/rows. If any official source/embed changes, leave that film unpublished/replace with verified official source.
8. **First real filmmaker onboarding:** invite a real filmmaker to sign up → verify email → activate filmmaker profile → submit film with No AI declaration/real artwork → moderator review/feedback/approve/publish; monitor `/admin/emails`, `/api/health`, reports/audit; run production smoke pass and update `docs/LAUNCH_CHECKLIST.md`.

## 13. Launch gate table

| Area | Status |
| --- | --- |
| TypeScript / ESLint / production build | PASS |
| Unit tests (95) / DB tests (29) / E2E tests (12) | PASS |
| Classic Darkroom palette + film-first design + empty-state audience-first correction | PASS |
| Desktop rail/search/hero/rows/sidebar/Discord invite/footer | PASS |
| Responsive 320–1920 + browser visual/playback checks | PASS |
| No AI-Generated Visuals policy preserved/enforced | PASS |
| Secret cleanup + Supabase key rotation | PASS |
| CSP/headers/redirect/RLS/storage/audit hardening | PASS |
| Email outbox/worker/admin/preferences code + tests | PASS |
| Real transactional email delivery + SMTP | BLOCKED / NOT VERIFIED |
| Backups/PITR or tested recovery | BLOCKED |
| Production host/domain/canonical URL | BLOCKED |
| Legal review / operator contact | BLOCKED |
| First real administrator | BLOCKED |
| Curated films prepared/verified | PASS (private drafts, playable in staff preview) |
| Curated films published / public film-first homepage live | BLOCKED on real admin review/publication |

## 14. Recommended first real filmmaker onboarding

Use a real filmmaker (not a test account): send invite to `/signup`; verify email; open Dashboard → Filmmaker profile and complete real name/biography/links; read `/submission-guidelines`; start submission, upload real licensed poster/stills with alt text, synopsis/credits/genres/runtime/year, embedded full-film video link (YouTube/Vimeo or direct MP4/WebM/OGV), confirm untouched No AI-Generated Visuals declaration (never preselect); save draft → submit; moderator watches briefly, checks rights/artwork/No AI process notes and approves with optional feedback; publish through moderation controls; verify public film page, player/end credits, search/catalogue, watchlist, filmmaker profile, sitemap/JSON-LD and that the homepage film-first hero/rows automatically appear. Keep the 5 curated films live alongside real submissions once reviewed; monitor admin emails/audit/health.

## 15. Verdict

**NOT READY FOR PUBLIC LAUNCH YET.** (Status updated in the Streaming Redesign Addendum at the end of this document: the owner's verified account `cenji` is now the first real administrator and all five curated films are published. Original Phase 1.5 findings below are retained as history.) Indie Society is technically and visually ready for staging/owner acceptance: the film-first redesigned public experience, Classic Darkroom palette, empty-catalogue state, security hardening, transactional email architecture, curated-film import and five legally reusable films are implemented and verified locally. It is not launch-ready only because owner-controlled production requirements are still open: no production deployment/domain, no real SMTP/Resend configuration or verified inbox delivery, legal/operator-contact review outstanding, no backup/PITR strategy verified, no real administrator account, and curated films awaiting that real admin's human review/publication. Closing Sections 12–13 items allows a controlled public launch; do not claim email delivery, backups, legal approval, deployment or curated publication until actually completed.

---

## Streaming Redesign & Catalogue Activation Addendum (23 December 2026)

### Why
Owner review found the first Phase 1.5 public layout still felt like a submission-oriented editorial site: the homepage hero was a centered editorial panel, `/films` was a large search form, and the right column repeated a "New on Indie Society" widget. The owner had also published the five curated films using their verified real administrator account.

### Changes
- **Real administrator & catalogue activation:** owner account `cenji` was bootstrapped as administrator with the existing audited `pnpm admin:grant` flow, then all five curated films (Sintel, Tears of Steel, Big Buck Bunny, Spring, Elephants Dream) were approved and published. All five public pages return 200 with real backdrops/posters, embedded official videos and complete **Film credits & licensing** sections. No draft was duplicated or fake account created.
- **Streaming-style homepage:** full-bleed hero using a real film still/backdrop (poster fallback) with left-aligned title/metadata/synopsis, Watch Film / More info / Watchlist, dots and a selectable right-side thumbnail stack when multiple real films exist. When no film is admin-featured the hero uses the newest published films (up to four); hero height is 600px at 1920×1080 and the first poster row begins at ~681px, visible in the first viewport. Dense poster rows use real published films only (Featured Films only when admin-featured, Recently Added, Short Films, real genre rows).
- **Removed out-of-place sidebar widget:** the "New on Indie Society" section was removed from the right discovery column; new arrivals live in the Recently Added row and the Discover catalogue. The right column now appears only when real data exists (Staff Picks from admin-featured films, Featured Filmmakers from real profiles).
- **Discord invite relocated:** the Discord community invitation is now a Discord icon in the fixed left rail, directly above the profile/account icon (with tooltip and verified allow-listed invite `https://discord.gg/qPZKWvzjXE`), plus a link in the mobile drawer and footer. The dismissible sidebar card was removed from the homepage.
- **Compact 64px rail and 56px top bar:** rail icons/tooltips/active gold indicator preserved; top bar holds the global search, Submit Film and account/login actions, mobile menu and search affordance.
- **Poster-first Discover (`/films`):** compact heading and count, genre chips, auto-submitting URL-persisted filters (search, genre, year, runtime, sort), active-filter chips, dense responsive 2:3 grid (2→3→4→5→6 columns; grid visible in the first 1920×1080 viewport), pagination and matching loading skeleton.
- **Cinematic film detail:** large real backdrop hero with poster at right, badges/title/tagline/meta/genre chips/actions on the left, in-page player immediately below the hero, compact synopsis/credits/stills/licensing sections, sticky details/watchlist/report sidebar and related films. Curated creator/license links and no-fake-filmmaker-profile rule preserved.
- **Compact empty-catalogue fallback:** when zero films are published, the homepage shows a short audience-first CSS/typography hero (not the old ~919px editorial panel or programme card), with Browse Films / Meet Filmmakers actions and genre chips. Covered by a unit component test.

### Verification
- `pnpm exec tsc --noEmit`: PASS (0 errors). `pnpm exec eslint .`: PASS (0 errors/warnings). `pnpm build`: PASS.
- `pnpm test`: **96 unit/component tests / 6 files passed** (adds compact empty-catalogue hero test; existing component tests for badges/community card remain).
- `pnpm test:db`: **29 DB tests / 3 files passed** (RLS, email outbox, curated workflow).
- `pnpm test:e2e`: **13 serial Playwright tests passed** against the production server, including a dedicated streaming-layout test (rail width 64px, hero 500–650px, poster row top <760px at 1920×1080, loaded real hero image and 4 real preview thumbnails, Discover grid ≥5 columns and top <320px, film detail loaded images/player, 390px no overflow, mobile drawer Discord link), updated published curated-film licensing/admin checks, and 19 routes × 8 viewports responsive screenshots.
- Manual Chromium captures at 1920, 1440, 1024, 768, 390 and 320 px for homepage, Discover and film detail; no horizontal overflow measured at any width. Existing real-browser playback/end-credit checks for all five films remain valid.

### Remaining blockers (unchanged external items)
- Production hosting/domain/remote repository and canonical HTTPS URL are still not created (owner authorization required).
- Real transactional email delivery/SMTP/Resend/inbox test is still not verified (provider unconfigured).
- Backups/PITR are still not configured/verified.
- Legal/Privacy/Terms/Guidelines review and operator contact details are still owner actions.
- Featured placement is still unset for the five curated films, so the homepage currently shows real newest-film hero previews and rows with no Staff Picks sidebar until the admin features films. No real filmmaker submission/account exists yet; curated films are explicitly not filmmaker submissions.

**Verdict:** the requested streaming UI redesign and curated catalogue activation are implemented and verified. **Public launch remains NOT READY** until the owner-controlled external blockers above are closed.


---

## Human-Created Film Policy Update (23 December 2026)

### What changed
- Replaced strict **No AI-Generated Visuals (v2026-12-23.1)** with the **Human-Created Film Policy (v2026-12-23.2)**:
  - Official statement: "Indie Society is a platform dedicated to human creativity and independent filmmaking. We welcome films that use AI as a minor supporting tool, but we do not accept films where AI-generated visuals make up a substantial part of the creative work. Our focus is on celebrating real filmmakers, original storytelling, and human artistic expression."
  - Allowed: traditional filmmaking/animation; human-created digital art/VFX; AI-assisted editing, restoration, cleanup; AI-powered audio cleanup/technical enhancements; minor AI-generated VFX; small incidental AI-generated background imagery; AI-assisted production tools not replacing primary creative work.
  - Not accepted: primarily AI-generated films; substantial AI-generated scenes/sequences; AI-generated imagery as main visual identity; largely AI-generated animation presented as human-created; misrepresented AI use.
- Submission form Step 4 replaces the strict checkbox with the never-preselected question **"Was generative AI used to create any visual elements in this film?"** and options **No. / Yes, for minor supporting elements. / Yes, for substantial visual content.** Minor reveals an optional explanation field; substantial shows a "may not qualify" warning; neither is auto-rejected. Draft/submission/revision schemas, server actions and database triggers/RPCs persist `ai_visual_use`, explanation, canonical policy version and confirmation timestamp. Legacy `no_ai_*` columns are kept in sync for compatibility.
- Moderation now distinguishes human-created, human-created with minor AI assistance, and primarily/substantially AI-generated films. Minor AI assistance does not automatically prevent approval; human reviewers judge the actual contribution. No automated AI-detection score decides anything. Violation category internal value `ai_generated_visuals` retained with label "Primarily or substantially AI-generated visuals"; notifications/audit metadata updated.
- Website wording updated across homepage badges/heroes, About, Submission Guidelines, Community Guidelines, Terms, Privacy, submission wizard, report dialog, moderation dashboard, curated form/review, email template footer and film metadata labels. Public badge is now **Human-Created Film**. Copyright/licensing verification unchanged (CC BY obligations still enforced; free-to-watch is not permission to host).
- Migration `20261223120000_human_created_film_policy.sql` + fix `20261223120100_fix_human_created_trigger_sync.sql` applied to hosted Supabase. Existing five published curated films mapped to `ai_visual_use='none'` under v2026-12-23.2; new `curated_film_metadata.visual_authorship_notes` stores available authorship/AI notes (legacy `no_ai_evidence` kept in sync); admin-only `admin_set_curated_ai_disclosure` records curated AI disclosure.
- **Four Wikimedia Commons imports reviewed under the policy:** Travelling Light (2017, Alok Utsav), The Day I Helped Save the World (2012, Gary Mirabelle) and Breakfast at the Bodega (2022, Marina Elise Barham / Marina Elise) are verified CC BY 3.0 uploads with recorded license reviews (Breakfast at the Bodega has a human LicenseReview dated 2025-08-09); licensing, attribution, artwork-frame rights, credits/third-party assets and available visual-authorship information were verified. They qualify under the updated policy (two hand-made stop-motion works plus a named-cast/crew 4K live-action short with original score and conventional VFX; no evidence of generative AI visual content) and are **approved and published** through the real administrator's staff workflow (public pages `/films/travelling-light`, `/films/the-day-i-helped-save-the-world`, `/films/breakfast-at-the-bodega`). Hands (2009, Ramin Mazur) remains an unpublished **blocked draft** with an unanswered AI disclosure (`ai_visual_use = NULL`) because soundtrack/third-party rights and visual-creation evidence are unresolved; it cannot be submitted/approved/published until a human resolves them. See `docs/WIKIMEDIA_FILMS.md`.
- Tests updated: unit/component **101 passed / 7 files** (includes `tests/unit/wikimedia-films.test.ts`); database **29 passed / 3 files**; E2E **13 passed** plus focused re-run for public catalogue/curated-film licensing after publishing Breakfast at the Bodega. Final counts and commit hashes are in the handoff/commit log.

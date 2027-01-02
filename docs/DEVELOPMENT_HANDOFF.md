# Indie Society — Development Handoff

> **1 Jan 2027 reliability fix:** series/episode draft saves no longer schedule
> cache/KV revalidation (which caused Workers KV 429 errors to surface as
> failed saves after ~11 rapid writes), and the Cloudflare KV cache adapter now
> degrades gracefully on KV rate/daily limits. See
> `docs/RESOURCE_RELIABILITY.md` §7.

> **24 Dec 2026 workflow update:** development/testing now uses isolated Supabase
> dev project `uyjtemlieyigayejfjkh` with separated env files and a local email
> catcher; production deployment is approval-only after the prepared PR is
> merged. Read [DEVELOPMENT_WORKFLOW.md](DEVELOPMENT_WORKFLOW.md) first. Older
> details below reference `.env.local`/`pnpm db:push` legacy flows.

Updated: 24 December 2026 (Phases 1.6–1.9 — production beta)

## Current status (24 December 2026)

**Production is live at https://indiesociety.online** on **Netlify Free** (project `indie-society`, site id `3fad2a3e-a991-4bae-851d-cee4324fbf90`) with GitHub Actions CI/CD from `https://github.com/cenji341/indie-society` (`main`), Porkbun DNS (`A @ 75.2.60.5`, `CNAME www indie-society.netlify.app`), Let's Encrypt TLS + forced HTTPS, www→apex 301, and Supabase Auth production URLs configured. Supabase hosted project `npxhpftsogmnwakgfrkz` has **16 migrations applied** (new: `20261223130000_engagement_and_beta.sql`, `20261223130100_filmmaker_imdb_view.sql`, `20261223130200_harden_feedback_inserts.sql`). Catalogue state preserved: 8 curated films published (5 Blender + 3 Wikimedia Commons), Hands unpublished draft (404), owner admin `cenji`. New features: playback progress/Continue Watching, richer search + country/language filters, deduplicated homepage rows, player error/speed/keyboard/resume handling, IMDb profile link, public feedback/takedown reporting + `/admin/feedback`, account deletion request workflow + admin resolution audit, upload magic-byte verification, cookieless first-party analytics + `/admin/analytics`, redacted error monitoring (`instrumentation.ts` + `/api/client-errors`), updated policies/SEO/beta messaging. **Vercel** account/team exists but deployment is blocked by email identity verification; **Netlify Free** is the active host (300 credits/month; deploy=15 credits). Remaining owner blockers: custom SMTP/real auth email verification, Resend + scheduler for `/api/cron/email` (Vercel cron not active on Netlify), backups/PITR + restore drill, legal/operator contact review, first real filmmaker onboarding. See `docs/LAUNCH_CHECKLIST.md`, `docs/PRODUCTION_OPERATIONS.md`, and `docs/PHASE_1_6_DEPLOYMENT.md` … `docs/PHASE_1_9_BETA_READINESS.md`. Verification: typecheck 0, lint 0, unit 115/8 files, DB 36/4 files, E2E 14 (run after build), production build passes, production HTTP + Chromium smoke passed (playback/seek, auth, feedback, responsive 320–1920).

## Historical status (23 December 2026 — Phase 1.5)

Phase 1.5 is implemented locally and verified against the linked hosted Supabase project. The app is production-buildable and tested (unit/component, DB security/outbox/curated, Playwright E2E, responsive screenshots and real-browser playback). The public experience now uses a streaming-style layout: full-bleed hero, dense poster rows, poster-first Discover page, compact 64px rail with a Discord invite icon above the account icon, and a cinematic film detail page. **The owner's real account `cenji` is the first administrator and all five curated films are published.** **No remote, Vercel deployment, production domain, Resend/SMTP credentials or production email delivery exists yet** — owner actions remain and are listed in `docs/LAUNCH_CHECKLIST.md`.

- Branch: `main` (local only; no remote configured; nothing pushed/deployed)
- Baseline history after Phase 1.5 secret cleanup was rewritten locally to remove three tracked files with secret-key **filenames**: `8fcc0e4` → `197d8d5` → `d2c315e` → `cf88365`. The exposed Supabase default secret key was rotated/deleted and the replacement `indie_society_server` key works while the old key returns 401.
- Phase 1.5 work is committed on `main` (`36b4e4a`, `7df8d7f`, `68fd502`, `7271b6a`, `0c8f0c0`, followed by the streaming-redesign commits); run `git log --oneline` for exact hashes. `docs/PHASE_1_5_FINAL_REPORT.md` records the final state and redesign addendum.
- Stack: Next.js 16.5.3 (App Router, Turbopack), React 19.3.1, TypeScript 5 strict, Tailwind CSS 4.3.3, Supabase JS 2.121.0 + SSR 0.12.7, Zod 4.6.7, React Hook Form 7.94.0, Vitest 5.1.2, Playwright 1.66.1, pnpm 12.30.1. Node 26.14.0 locally (Node 22 LTS recommended for Vercel).
- Hosted Supabase project: `npxhpftsogmnwakgfrkz` (`indie-society`, us-west-2, PostgreSQL 17.12). Migrations applied: 11 (`supabase/migrations/`, latest `20261223110000_curated_open_films.sql`).
- Hosted database state at handoff: 10 genres; 1 real admin profile (`cenji`, owner-verified account); **8 curated films approved & published (`owner_id NULL`, `source_type=curated_open_license`)** — five Blender open movies plus Travelling Light, The Day I Helped Save the World and Breakfast at the Bodega — with public poster/stills copies; **1 unpublished blocked curated draft** (Hands, `ai_visual_use = NULL`, missing evidence); 27 private curated source image objects in `submission-media/curated/...`; 0 test users/notifications/email_outbox rows. Test-generated accounts/films/audit rows are removed in teardown/maintenance. No fake filmmaker accounts or invented films/ratings exist.

## What changed in Phase 1.5

1. **Security & incident remediation**
   - Removed exposed secret-named files from local Git history; rotated Supabase secret key; verified old key 401/new key 200; no secret values tracked.
   - Per-request nonce CSP + security headers in `proxy.ts`/`lib/security/csp.ts`, HSTS on HTTPS, no `X-Powered-By`; canonical auth redirect origin; `safeRedirectPath` hardened; public `/api/health` coarse status; redacted structured logger.
   - `.env.example`, `.gitignore`, deployment instructions updated.
2. **Transactional email outbox**
   - Migration `20261223100000_email_outbox.sql`: `email_outbox`, `profiles.email_notifications_enabled`, notification trigger, service-role claim/sent/failed RPCs, admin requeue audited, RLS.
   - Templates/Resend adapter/worker; authenticated `/api/cron/email` (Bearer `CRON_SECRET`); `pnpm email:worker`; `/admin/emails` admin page (masked recipients, counts, requeue); settings preference checkbox; `vercel.json` cron.
   - **Provider not configured / no real email sent**; see `docs/EMAIL_SETUP.md`.
3. **Classic Darkroom redesign (gold palette) + film-first homepage**
   - Palette tokens `#0E0E0D/#181816/#F2EFE9/#8F8C84/#D4AF37/#C9A44C`; dark text on gold buttons; reduced-motion support; Fraunces/Inter and original wordmark.
   - Streaming-style public redesign (latest): compact fixed 64px desktop rail (`SideRail`) with Home/Discover/Films A–Z/Filmmakers/Watchlist/Submit Film, Discord invite icon above the profile/account icon, and account; compact 56px top bar with global search; mobile top bar + drawer (with Discord link).
   - Homepage: full-bleed cinematic hero using a real published film still/backdrop (real poster fallback) with left-aligned title/metadata/synopsis, Watch Film/More info/Watchlist and selectable thumbnail stack + dots when multiple real films exist; dense horizontal poster rows (Featured Films when admin-featured, Recently Added, Short Films, real genre collections); right discovery column only when real data exists (Staff Picks from admin-featured films + Featured Filmmakers from real profiles). Removed the out-of-place "New on Indie Society" sidebar widget; new arrivals live in Recently Added and `/films`. Verified Discord invite `https://discord.gg/qPZKWvzjXE` is shown as a rail icon above the account icon, in the mobile drawer and footer. Audience-first compact empty-catalogue hero remains for zero films.
   - Discover `/films`: compact heading, genre chips, auto-submitting URL-persisted filters, active chips, dense responsive 2:3 poster grid (2→6 columns, visible in the first desktop viewport), pagination and loading skeleton.
   - Film detail preserved/refined: large real backdrop hero with poster, actions (Watch Film/Watchlist/trailer/website), in-page player directly below, synopsis, credits, stills, licensing, related films, watchlist/report, truthful badges.
4. **Curated open-licensed film import workflow**
   - Migration `20261223110000_curated_open_films.sql`: `source_type`, nullable `owner_id` with consistency constraint, `curated_film_metadata` RLS, updated `published_films` view, admin-only save/submit RPCs, curated-safe `moderate_film`/`set_film_publication` (skip fake-owner notifications, disallow changes_requested for curated).
   - Admin UI `/admin/curated`, `/admin/curated/new`, `/admin/curated/[id]` with private playback/end-credit preview; staff review page shows licensing/provenance card; public curated film page shows Curated Open-Licensed Film badge, creator/studio, license links, required attribution and full **Film credits & licensing** section; JSON-LD adds license/creator/credit text; no fake filmmaker profile.
   - `scripts/prepare-curated-films.mjs` + `scripts/data/curated-films.json`; nine curated films: five published Blender open movies + four Wikimedia Commons imports (Travelling Light, The Day I Helped Save the World and Breakfast at the Bodega published; Hands remains a private blocked draft). Official Blender/Blender Studio YouTube embeds and Wikimedia Commons WebM transcodes (no large uploads/paid hosting); real film-frame posters/stills; original credits rolls; visual-authorship/AI notes. Full details and playback verification in `docs/CURATED_OPEN_FILMS.md` and `docs/WIKIMEDIA_FILMS.md`.
   - **Eight films are approved and published** in the hosted catalogue: the five Blender open movies plus Travelling Light, The Day I Helped Save the World and Breakfast at the Bodega. The owner's verified account `cenji` was granted administrator via `pnpm admin:grant`; publication went through the existing staff review/publication workflow. Hands remains an unpublished draft pending missing evidence.
5. **Docs/tests**
   - Docs: `PHASE_1_5_AUDIT.md`, `PHASE_1_5_FINAL_REPORT.md`, `LAUNCH_CHECKLIST.md`, `EMAIL_SETUP.md`, `SECURITY_CHECKLIST.md`, `CURATED_OPEN_FILMS.md`, updated README/DEPLOYMENT/ADMIN_SETUP/DEVELOPMENT_HANDOFF.
   - Tests: 101 unit/component tests / 7 files, 29 DB tests / 3 files, 13 E2E tests (see final report for exact results); screenshots saved in `.local/screenshots` (gitignored) with curated evidence in `.local/curated-evidence`.

## Human-Created Film Policy update (23 December 2026, v2026-12-23.2)

- Replaced strict No AI-Generated Visuals with the Human-Created Film Policy: AI as a minor supporting tool allowed; primarily/substantially AI-generated visuals and misrepresentation not accepted. Submission asks "Was generative AI used to create any visual elements in this film?" with No. / Yes, for minor supporting elements. (optional explanation) / Yes, for substantial visual content. (warning); never preselected; human moderators evaluate the actual contribution, minor AI does not auto-block.
- Migration `20261223120000_human_created_film_policy.sql` (+ `20261223120100_fix_human_created_trigger_sync.sql`) adds AI disclosure fields/constraints/triggers/RPC updates; legacy `no_ai_*` columns kept in sync for compatibility. New `curated_film_metadata.visual_authorship_notes` stores available authorship/AI info; curated drafts use `admin_set_curated_ai_disclosure`.
- Four CC BY 3.0 Commons imports were reviewed: Travelling Light (2017 / Alok Utsav), The Day I Helped Save the World (2012 / Gary Mirabelle) and Breakfast at the Bodega (2022 / Marina Elise Barham / Marina Elise) passed available license/attribution/credits/visual-authorship checks and were approved and published through the existing staff workflow on 23 December 2026 (public pages and homepage rows live). Hands (2009 / Ramin Mazur) remains an unpublished blocked draft with an unanswered AI disclosure (`ai_visual_use = null`) because soundtrack/third-party rights and visual-creation evidence are unresolved. Full verification: `docs/WIKIMEDIA_FILMS.md`.
- Updated docs: `docs/AI_VISUALS_POLICY.md`, README, launch checklist, curated film record. Copyright/licensing verification unchanged.

## Commands

```bash
pnpm install
pnpm dev                  # local dev
pnpm typecheck && pnpm lint
pnpm test                 # unit/components
pnpm test:db              # linked hosted DB (cleanup in test teardown; audit rows need owner SQL maintenance)
pnpm test:e2e             # requires `pnpm build && pnpm start --port 3000` (Playwright reuseExistingServer)
pnpm build
pnpm admin:grant --email owner@example.com
pnpm email:worker [limit]
pnpm curated:prepare --dry-run   # or node scripts/prepare-curated-films.mjs --dry-run
```

## Key files

- Security: `proxy.ts`, `lib/security/csp.ts`, `next.config.ts`, `lib/observability/logger.ts`, `app/api/health/route.ts`.
- Email: `supabase/migrations/20261223100000_email_outbox.sql`, `lib/email/*`, `lib/actions/email.ts`, `app/api/cron/email/route.ts`, `app/admin/emails/page.tsx`, `components/admin/email-requeue-button.tsx`, `components/dashboard/settings-forms.tsx`.
- Curated import: `supabase/migrations/20261223110000_curated_open_films.sql`, `lib/actions/curated.ts`, `lib/validation/curated.ts`, `lib/queries/curated-admin.ts`, `app/admin/curated/**`, `components/admin/curated-film-form.tsx`, `components/admin/curated-submit-button.tsx`, `app/(public)/films/[slug]/page.tsx`, `components/films/trust-badges.tsx`, `scripts/prepare-curated-films.mjs`, `scripts/data/curated-films.json`, `docs/CURATED_OPEN_FILMS.md`.
- Design/public: `app/globals.css`, `app/(public)/(home)/page.tsx`, `app/(public)/(home)/loading.tsx`, `components/home/*`, `components/layout/side-rail.tsx`, `site-shell.tsx`, `site-header.tsx`, `mobile-nav.tsx`, `site-footer.tsx`, `components/films/**`, `lib/config/community.ts`.
- Tests: `tests/unit/*` (6 files), `tests/db/{rls,email-outbox,curated-films}.test.ts`, `e2e/phase1.spec.ts`.

## Immediate next steps for the owner

1. Read `docs/LAUNCH_CHECKLIST.md` and close BLOCKED/NOT VERIFIED items (legal/contact, hosting/domain, SMTP/Resend real-inbox test, backups/PITR or manual dump).
2. Sign in as the real administrator `cenji` and optionally feature selected curated films in `/admin/curated` or `/admin/films` to populate Staff Picks and the Featured Films row (Featured placement is still empty).
3. Deploy only after owner approval; re-verify official Blender/Blender Studio embed availability and licensing pages on the production domain.
4. Never commit `.env.local`, `.local/`, or secrets; do not push/deploy without owner authorization.

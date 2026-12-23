# Indie Society — Development Handoff

Updated: 23 December 2026 (Phase 1.5 + curated open-film import)

## Current status

Phase 1.5 is implemented locally and verified against the linked hosted Supabase project. The app is production-buildable and tested (unit/component, DB security/outbox/curated, Playwright E2E, responsive screenshots and real-browser playback). **No remote, Vercel deployment, production domain, Resend/SMTP credentials, real admin account or production email delivery exists yet** — owner actions remain and are listed in `docs/LAUNCH_CHECKLIST.md`.

- Branch: `main` (local only; no remote configured; nothing pushed/deployed)
- Baseline history after Phase 1.5 secret cleanup was rewritten locally to remove three tracked files with secret-key **filenames**: `8fcc0e4` → `197d8d5` → `d2c315e` → `cf88365`. The exposed Supabase default secret key was rotated/deleted and the replacement `indie_society_server` key works while the old key returns 401.
- Phase 1.5 work is committed on `main` (`36b4e4a`, `7df8d7f`, `68fd502`, `7271b6a`, followed by the docs commit); run `git log --oneline` for exact hashes. `docs/PHASE_1_5_FINAL_REPORT.md` records the final state.
- Stack: Next.js 16.5.3 (App Router, Turbopack), React 19.3.1, TypeScript 5 strict, Tailwind CSS 4.3.3, Supabase JS 2.121.0 + SSR 0.12.7, Zod 4.6.7, React Hook Form 7.94.0, Vitest 5.1.2, Playwright 1.66.1, pnpm 12.30.1. Node 26.14.0 locally (Node 22 LTS recommended for Vercel).
- Hosted Supabase project: `npxhpftsogmnwakgfrkz` (`indie-society`, us-west-2, PostgreSQL 17.12). Migrations applied: 11 (`supabase/migrations/`, latest `20261223110000_curated_open_films.sql`).
- Hosted database state at handoff: 10 genres; 0 users/profiles; **5 private curated film drafts (unpublished, `owner_id NULL`, `source_type=curated_open_license`)**; 15 private curated image objects in `submission-media/curated/...`; 0 published films/notifications/email_outbox rows; test-generated audit rows purged via owner SQL maintenance with the immutability trigger re-enabled (not an application feature). No public films are seeded/faked.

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
   - Desktop fixed left rail (`SideRail`) with Home/Discover/Films A–Z/Filmmakers/Watchlist/Submit Film/account; top global search; mobile top bar + drawer.
   - Homepage: film-first cinematic hero from real published film/still/poster with selectable thumbnail stack/dots for multiple featured films, Watch Film/Details/Watchlist; horizontal poster rows (Featured, Recently Added, Short Films, Documentaries/genre collections); right discovery column (Staff Picks, Featured Filmmakers, dismissible Discord card using verified invite `https://discord.gg/qPZKWvzjXE` with Discord icon; footer link too); audience-first empty-catalogue hero for zero films; no submission CTA band; filmmaker spotlight only when admin-selected.
   - Film detail preserved/refined: backdrop, badges, player (YouTube nocookie/Vimeo/direct HTML5/external fallback), structured info, credits, stills, related, watchlist, truthful badges.
4. **Curated open-licensed film import workflow**
   - Migration `20261223110000_curated_open_films.sql`: `source_type`, nullable `owner_id` with consistency constraint, `curated_film_metadata` RLS, updated `published_films` view, admin-only save/submit RPCs, curated-safe `moderate_film`/`set_film_publication` (skip fake-owner notifications, disallow changes_requested for curated).
   - Admin UI `/admin/curated`, `/admin/curated/new`, `/admin/curated/[id]` with private playback/end-credit preview; staff review page shows licensing/provenance card; public curated film page shows Curated Open-Licensed Film badge, creator/studio, license links, required attribution and full **Film credits & licensing** section; JSON-LD adds license/creator/credit text; no fake filmmaker profile.
   - `scripts/prepare-curated-films.mjs` + `scripts/data/curated-films.json`; five verified private drafts prepared: **Sintel, Tears of Steel, Big Buck Bunny, Spring, Elephants Dream**. Official Blender/Blender Studio YouTube embeds (no large uploads/paid hosting); licensed film-frame posters/stills; original credits roll; No AI evidence. Full details and playback verification in `docs/CURATED_OPEN_FILMS.md`.
   - **None of the five is published**; a real administrator must review, approve and publish them (no real admin account exists yet).
5. **Docs/tests**
   - Docs: `PHASE_1_5_AUDIT.md`, `PHASE_1_5_FINAL_REPORT.md`, `LAUNCH_CHECKLIST.md`, `EMAIL_SETUP.md`, `SECURITY_CHECKLIST.md`, `CURATED_OPEN_FILMS.md`, updated README/DEPLOYMENT/ADMIN_SETUP/DEVELOPMENT_HANDOFF.
   - Tests: 95 unit/component tests, 29 DB tests, 12 E2E tests (see final report for exact results); screenshots saved in `.local/screenshots` (gitignored) with curated evidence in `.local/curated-evidence`.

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

1. Read `docs/LAUNCH_CHECKLIST.md` and close BLOCKED/NOT VERIFIED items (legal/contact, hosting/domain, SMTP/Resend real-inbox test, backups/PITR or manual dump, first real admin).
2. Create the real admin after signup/verification (`pnpm admin:grant --email …`).
3. In `/admin/curated`, review the five private curated drafts, **Submit for review**, approve on `/admin/submissions/[id]`, then **Publish**; optionally feature; verify public film pages and automatically populated film-first homepage.
4. Never commit `.env.local`, `.local/`, or secrets; do not push/deploy without owner authorization.

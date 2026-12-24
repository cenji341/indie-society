# Indie Society — Public Beta (Phases 1.6–1.9 + Phase 2.0)

**Independent cinema deserves to be seen — and watched.**

Indie Society is a production-deployed platform for discovering and watching independent films, with filmmaker portfolios, human-reviewed submissions and moderation. Built with **Next.js 16.5.3 (App Router)**, **React 19.3.1**, **TypeScript strict**, **Tailwind CSS 4**, **Supabase (Postgres, Auth, Storage, RLS)** and Radix/Lucide primitives. Visual system: **Classic Darkroom — Warm Charcoal & Champagne Gold**.

> **Production:** https://indiesociety.online (www redirects 301 to canonical). Hosted on **Netlify Free** with GitHub Actions CI/CD (`cenji341/indie-society`, `main`); DNS at Porkbun; Supabase project `npxhpftsogmnwakgfrkz`. **Phase 2.0 launch model:** films + episodic series/seasons/episodes, mandatory per-work YouTube distribution authorization with immutable evidence, and **manual YouTube Studio uploads as the default** staff workflow; the complete automatic YouTube API integration is preserved behind server-side `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false` until Google verification and any required YouTube API compliance audit are approved. Remaining owner/legal blockers: qualified legal review of the YouTube Distribution Agreement and policies, Google OAuth verification/demo completion (not submitted as complete until Google confirms), official channel connection/consent, and operator/legal-entity review. See [docs/PHASE_2_0_YOUTUBE.md](docs/PHASE_2_0_YOUTUBE.md), [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) and [docs/PRODUCTION_OPERATIONS.md](docs/PRODUCTION_OPERATIONS.md).

## Official palette (Classic Darkroom)

| Token | Hex | Use |
| --- | --- | --- |
| Background | `#0E0E0D` | Warm obsidian page background |
| Surface / cards | `#181816` | Cards, panels, rails |
| Primary text | `#F2EFE9` | Headlines, body, controls |
| Muted text | `#8F8C84` | Secondary metadata |
| Primary gold | `#D4AF37` | Primary CTAs, active indicator, official selection |
| Secondary gold | `#C9A44C` | Hover/emphasis accents |

Gold is used sparingly; text on gold buttons is dark `#0E0E0D`. Fraunces (display) + Inter (UI), real artwork only — no AI-generated posters, stills or portraits.

## Catalogue

**8 published curated open-licensed films** (`source_type = curated_open_license`, no fake filmmaker accounts):

- Blender open movies (CC BY): Sintel (2010), Tears of Steel (2012), Big Buck Bunny (2008), Spring (2019), Elephants Dream (2006) — official Blender/Blender Studio YouTube nocookie embeds.
- Wikimedia Commons (CC BY 3.0): Travelling Light (2017), The Day I Helped Save the World (2012), Breakfast at the Bodega (2022) — direct Wikimedia WebM playback.
- **Hands (2009)** remains an unpublished blocked draft (public `/films/hands` returns 404; absent from search/sitemap/homepage) pending soundtrack/third-party rights and visual-creation evidence.

Human-Created Film Policy (v2026-12-23.2) applies to all submissions: films primarily/substantially composed of AI-generated visuals are not eligible; minor AI use is disclosed and human-reviewed; conventional CGI/VFX/animation is not automatically generative AI. See [docs/AI_VISUALS_POLICY.md](docs/AI_VISUALS_POLICY.md).

## What is implemented (Phases 1.6–1.9 and Phase 2.0)

### Phase 2.0 — Series, mandatory YouTube authorization and manual-first YouTube distribution
- Episodic series/seasons/episodes: creator submission wizard and dashboard management, public `/series`, series detail and season/episode playback pages, `/browse` films + series discovery, series watchlist favorites, episode progress/Continue Watching, staff series/episode moderation and publication queues, public views with RLS isolation.
- Mandatory YouTube Distribution Agreement acceptance for every new creator film and every episode separately: exact agreement text/version/SHA-256, account/email, work identity/title, UTC timestamp, both affirmative checkboxes, five rights declarations, IP/user-agent evidence, immutable acceptance history, staff-only evidence viewer/export, withdrawal/dispute/removal workflow that blocks new uploads. Current agreement version `2026-12-24.2` (version `.1` preserved for historical evidence); flagged for qualified legal review.
- Staff `/admin/youtube` dashboard with **manual YouTube Studio upload workflow as the launch default**: secure authorized-source access, generated YouTube title/description with filmmaker credits and links, Copy Title / Copy Description / Copy Source URL controls, YouTube URL/video-ID validation, official channel ownership verification via YouTube Data API using the connected official channel OAuth token, explicit official embed publication, unpublishing, removal tracking and full audit history.
- Preserved automatic YouTube integration behind `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false` by default: Google OAuth (admin-only, encrypted server-only token storage, automatic refresh/rotation, revocation handling), upload queue, private resumable upload, explicit publication, metadata updates, monitoring and removal. Automatic actions remain hidden/rejected while disabled; manual uploads stay available if enabled later.
- Filmmaker attribution: generated YouTube descriptions include creator display name, Indie Society profile link, work link, principal credits, production company and approved website/social links; mandatory attribution cannot be removed when editing.
- Technical hardening: `series_moderation_reviews` remains staff-only with creators reading `my_series_feedback` (no private notes leak); public series/episode views run under RLS with anon-safe helper permissions; OAuth credentials table is service-role only.
- **Consistent global navigation:** shared Classic Darkroom side rail and mobile drawer across public, dashboard, submission, settings and staff pages; logo/Home always return to `/`; staff-only links hidden from unauthorised users; accessible active states; unsaved film/series submission confirmation without warnings after draft save. See [docs/NAVIGATION.md](docs/NAVIGATION.md).
- See [docs/PHASE_2_0_YOUTUBE.md](docs/PHASE_2_0_YOUTUBE.md) for full migration list, OAuth/Google Cloud configuration, manual and automatic workflow details, verification status and owner/legal actions.

### Production deployment (Phase 1.6)
- Live at `https://indiesociety.online`; Netlify Free (site `indie-society`, public visitor access enabled, Let's Encrypt TLS, `force_ssl`), Porkbun DNS `A @ 75.2.60.5` + `CNAME www indie-society.netlify.app`.
- GitHub repo `cenji341/indie-society`; `.github/workflows/deploy.yml` runs typecheck/lint/unit tests and Netlify production deploy on push to `main`.
- Supabase Auth production Site URL/path-scoped redirect allow list configured; env vars split public/server-only in Netlify/GitHub secrets.
- Vercel account created but deployment blocked on email identity verification; no duplicate Vercel deployment.
- Health endpoint `/api/health` reports coarse status only; production smoke verified HTTP, auth, playback, feedback, 404 protection and redirects.

### Cinematic streaming & discovery (Phase 1.7)
- Homepage: real-film hero (no autoplay), Recently Added, Featured Films when admin-featured, Short Films when catalogue has non-short films, up to 3 distinct genre rows (duplicate/dominant rows omitted for the small catalogue), Continue Watching for signed-in viewers, discovery sidebar only from real data, subtle Public Beta footer label.
- Film pages: real backdrop/poster, truthful badges, in-page player, synopsis, credits, stills, full Film credits & licensing, details sidebar, report/copyright links, related films, real-media JSON-LD.
- Player: direct HTML5 video with loading/error/retry overlays, duration, playback speed, keyboard shortcuts, resume/start-over for signed-in viewers, progress saving/completion; YouTube/Vimeo privacy-enhanced click-to-load embeds (no third-party load before click); honest external fallback.
- Search/filters: search across title, tagline, synopsis, creator/filmmaker, cast/credits, country, language, production company; filters for genre, country, language, year, runtime, sort; pagination, loading/error/empty states.
- Watchlist (existing RLS system) + new `user_film_progress` RLS table and `/api/progress`; Continue Watching on homepage/dashboard; completed/unpublished excluded.
- Mobile drawer adds search field, Feedback & reporting link, Discord; no horizontal overflow 320–1920.

### Filmmaker accounts, portfolios & submissions (Phase 1.8)
- Existing auth/role model reused: register, verify, sign in, member → filmmaker activation (no admin approval), public `/filmmakers/[username]` portfolio with bio/location/website/social links + new optional IMDb link, filmography and additional credits.
- 5-step submission wizard with private uploads, drafts, revisions, rights declarations, Human-Created Film Policy AI disclosure (never preselected), status tracking and feedback.
- Upload security: server-side magic-byte validation (JPEG/PNG/WebP) for avatars/posters/stills and curated admin uploads; size/MIME/extension/path ownership checks.
- Staff moderation preserved and extended: submission review/approval/rejection/publish/unpublish/feature/audit; public `/feedback` for bugs, playback, mobile, metadata, copyright/takedown, attribution, unauthorized uploads, misleading claims, policy and security reports (anonymous allowed, optional reply email, honeypot + DB throttle), staff triage at `/admin/feedback`; account deletion request workflow in settings + `/admin/users` with audited admin resolution RPC.

### Public beta readiness (Phase 1.9)
- Security: feedback direct client inserts revoked (server-only key path), strict analytics schema/whitelist, RLS least privilege for new tables, upload content verification, proxy runtime portability, CSP/headers verified on production, no secrets committed.
- SEO: canonical `https://indiesociety.online` metadata/OG/Twitter, Movie/Person/WebSite+SearchAction JSON-LD from verified data, dynamic sitemap (8 published films + static routes, Hands absent), robots disallowing private areas.
- Policies: Privacy, Terms, Community Guidelines, Submission Guidelines, About, Contact and `/feedback` aligned with actual implementation (viewing progress, feedback salted IP hash, account deletion request, cookieless aggregate analytics, error logging); legal drafts still require owner/legal review.
- Monitoring/analytics: `instrumentation.ts` server error logging + client error boundary reports with redaction; first-party cookieless `platform_events` + `/admin/analytics` (page views, film views, playback starts/errors/completions, searches, submission starts/completions; no IP/cookies/user ids/raw query).
- Account controls: profile edit, avatar, password reset flow, sign out, account deletion request/status; documented actual retention/deletion behavior.

## Verification commands

| Command | What it checks |
| --- | --- |
| `pnpm typecheck` | Strict TypeScript — 0 errors |
| `pnpm lint` | ESLint — 0 errors/warnings |
| `pnpm test` | Unit/component tests — **195 tests / 16 files** (isolated test env) |
| `pnpm test:db` | RLS/storage/policy/engagement/Series DB tests against isolated dev Supabase — **67 tests / 10 files** |
| `pnpm test:e2e` | Builds with test env + Playwright Chromium against isolated dev Supabase — **21 serial tests / 4 files** |
| `pnpm build:local` | Production build with development env (isolated dev DB) |
| `pnpm build:staging` | Production build with staging mode (dev DB, noindex, analytics/email off) |
| `pnpm db:push:dev` | Applies pending migrations to isolated dev project only |
| `pnpm verify:migrations` | Migration naming/immutability/destructive-change safety check |
| `pnpm smoke:prod` | Read-only production health/headers/robots/sitemap/redirect checks |

Production smoke evidence (HTTP + real Chromium at 320–1920 px, playback/seek, feedback, auth/onboarding) is summarised in [docs/PHASE_1_6_DEPLOYMENT.md](docs/PHASE_1_6_DEPLOYMENT.md) and screenshots are in gitignored `.local/screenshots/prod-*`.

## Quick start (local)

```powershell
pnpm install
pnpm env:check           # verify separated .env.*.local files without printing secrets
pnpm db:push:dev         # migrations -> isolated dev Supabase project (never production)
pnpm db:seed             # reference genres/settings in dev only
$env:ALLOW_DEV_SEED="1"; pnpm seed:dev          # synthetic dev fixtures
$env:ALLOW_DEV_SEED="1"; pnpm seed:dev:curated  # optional open-licensed catalogue fixtures
pnpm dev                 # http://localhost:3000 (isolated dev DB, local email catcher)
```

Environment files are separated and gitignored: `.env.development.local`,
`.env.test.local`, `.env.staging.local` (isolated dev project/dev mode) and
`.env.ops.local` (explicit production ops commands only). `.env.local` is not
used. See [docs/DEVELOPMENT_WORKFLOW.md](docs/DEVELOPMENT_WORKFLOW.md) for the
full development, testing, staging, approval-only release and rollback guide,
and [docs/INFRASTRUCTURE_AUDIT.md](docs/INFRASTRUCTURE_AUDIT.md) for the audit.

### Publishing & production safety

- Normal development never deploys production. Work on `feature/*` branches →
  PR → CI checks → merge to `main` (CI only). Production release requires
  manual workflow dispatch + owner approval on the GitHub `production`
  environment; the workflow verifies production health afterwards.
- Production migrations are separate and require a verified fresh encrypted
  backup + explicit approval (`pnpm db:push:prod -- --confirm-production
  --backup-verified <report>`). Never reset/seed production.

## Documentation index

- [docs/DEVELOPMENT_WORKFLOW.md](docs/DEVELOPMENT_WORKFLOW.md) — **primary guide**: local development, isolated Supabase, local email catcher, testing, staging, approval-only release, migrations, rollback, environment variables
- [docs/INFRASTRUCTURE_AUDIT.md](docs/INFRASTRUCTURE_AUDIT.md) — audit of pre-isolation risks and isolation decision
- [docs/OPERATIONS_MONITORING.md](docs/OPERATIONS_MONITORING.md) — costs, thresholds and manual investigation procedures
- [docs/PHASE_2_0_YOUTUBE.md](docs/PHASE_2_0_YOUTUBE.md) — Phase 2.0 series, mandatory authorization, manual-first YouTube Studio workflow, automatic feature flag, OAuth configuration and owner/legal actions
- [docs/NAVIGATION.md](docs/NAVIGATION.md) — shared global navigation shell, mobile drawer, active states, role visibility and unsaved-change protection
- [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) — current DONE/BLOCKED/NOT VERIFIED beta launch gate
- [docs/PHASE_1_6_DEPLOYMENT.md](docs/PHASE_1_6_DEPLOYMENT.md) — production hosting/domain/DNS/TLS/Supabase/env/smoke
- [docs/PHASE_1_7_STREAMING.md](docs/PHASE_1_7_STREAMING.md) — homepage/player/search/progress/responsive
- [docs/PHASE_1_8_FILMMAKERS.md](docs/PHASE_1_8_FILMMAKERS.md) — onboarding/portfolios/submission/moderation/reporting/deletion
- [docs/PHASE_1_9_BETA_READINESS.md](docs/PHASE_1_9_BETA_READINESS.md) — security/a11y/perf/SEO/policies/monitoring/analytics
- [docs/PRODUCTION_OPERATIONS.md](docs/PRODUCTION_OPERATIONS.md) — topology, env, deploy, DNS/TLS, monitoring, backups, recovery, costs
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — deployment reference (updated for Netlify production + Vercel blocker)
- [docs/SECURITY_CHECKLIST.md](docs/SECURITY_CHECKLIST.md) — security controls, residuals, incident notes
- [docs/DEVELOPMENT_HANDOFF.md](docs/DEVELOPMENT_HANDOFF.md) — current developer handoff
- [docs/CURATED_OPEN_FILMS.md](docs/CURATED_OPEN_FILMS.md) / [docs/WIKIMEDIA_FILMS.md](docs/WIKIMEDIA_FILMS.md) — film source/license/attribution/verification records
- [docs/AI_VISUALS_POLICY.md](docs/AI_VISUALS_POLICY.md), [docs/ADMIN_SETUP.md](docs/ADMIN_SETUP.md), [docs/EMAIL_SETUP.md](docs/EMAIL_SETUP.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PHASE_2_ROADMAP.md](docs/PHASE_2_ROADMAP.md), [docs/PHASE_1_5_FINAL_REPORT.md](docs/PHASE_1_5_FINAL_REPORT.md)

## Ownership & legal notes

Filmmakers retain ownership of their work; they grant Indie Society only the permission needed to present it. Curated films retain original creator attribution and license evidence; no ownership or platform membership is implied. Privacy Policy, Terms of Use and other legal pages remain **drafts requiring owner/legal review**; no legal entity, physical address or attorney approval is invented (`NEXT_PUBLIC_CONTACT_EMAIL` remains unset until a real monitored inbox is chosen; `/feedback` is the monitored contact channel). Backups and production email delivery remain owner actions.

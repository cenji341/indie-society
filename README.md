# Indie Society — Public Beta (Phases 1.6–1.9)

**Independent cinema deserves to be seen — and watched.**

Indie Society is a production-deployed platform for discovering and watching independent films, with filmmaker portfolios, human-reviewed submissions and moderation. Built with **Next.js 16.5.3 (App Router)**, **React 19.3.1**, **TypeScript strict**, **Tailwind CSS 4**, **Supabase (Postgres, Auth, Storage, RLS)** and Radix/Lucide primitives. Visual system: **Classic Darkroom — Warm Charcoal & Champagne Gold**.

> **Production:** https://indiesociety.online (www redirects 301 to canonical). Hosted on **Netlify Free** with GitHub Actions CI/CD (`cenji341/indie-society`, `main`); DNS at Porkbun; Supabase project `npxhpftsogmnwakgfrkz`. **Public beta status:** available for limited public testing. Remaining owner blockers: custom SMTP/real auth email verification, Resend/scheduler for transactional email, database backups/PITR + restore drill, legal/operator-contact review, and Vercel identity verification if migrating hosts. See [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) and [docs/PRODUCTION_OPERATIONS.md](docs/PRODUCTION_OPERATIONS.md).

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

## What is implemented (Phases 1.6–1.9)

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
| `pnpm test` | Unit/component tests — **115 tests / 8 files** |
| `pnpm test:db` | Hosted Supabase RLS/storage/policy/engagement tests — **36 tests / 4 files** |
| `pnpm test:e2e` | Playwright Chromium against local production server — **14 serial tests** (run after `pnpm build` + `pnpm start --port 3000`) |
| `pnpm build` | Production build (also run in GitHub Actions on Linux) |
| `pnpm db:push` | Applies pending migrations via Supabase Management API |

Production smoke evidence (HTTP + real Chromium at 320–1920 px, playback/seek, feedback, auth/onboarding) is summarised in [docs/PHASE_1_6_DEPLOYMENT.md](docs/PHASE_1_6_DEPLOYMENT.md) and screenshots are in gitignored `.local/screenshots/prod-*`.

## Quick start (local)

```bash
pnpm install
# copy .env.example to .env.local and fill public Supabase keys + server-only values
pnpm db:push        # apply migrations to linked hosted project (local tooling token)
pnpm db:seed        # genres + empty settings (safe/reference only)
pnpm dev            # http://localhost:3000
```

Required env groups are documented in [.env.example](.env.example): public Supabase URL/publishable key/site URL/Discord; server-only `SUPABASE_SECRET_KEY`, `CRON_SECRET`, `FEEDBACK_RATE_LIMIT_SALT`, optional Resend email values; local tooling `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_SERVICE_ROLE_KEY`. Never commit `.env.local`.

## Documentation index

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

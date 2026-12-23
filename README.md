# Indie Society — Phase 1.5

**Independent cinema deserves to be seen — and watched.**

Indie Society is a community-driven platform where audiences discover and watch independent films while filmmakers present their work through a human-reviewed submission and moderation workflow. Built with **Next.js 16 (App Router)**, **React 19**, **TypeScript (strict)**, **Tailwind CSS 4**, **Supabase (Postgres, Auth, Storage, RLS)** and Radix/Lucide primitives. The visual system is **Classic Darkroom — Warm Charcoal & Champagne Gold**.

> **Launch status:** Phase 1.5 code, design, security hardening, transactional email infrastructure, tests and docs are complete locally. **Not deployed and not yet ready for public launch** — provider email delivery, production hosting/domain, legal review/contact details, admin bootstrap and backup strategy remain owner actions. See [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) and [docs/PHASE_1_5_FINAL_REPORT.md](docs/PHASE_1_5_FINAL_REPORT.md).

## Official palette (Classic Darkroom)

| Token | Hex | Use |
| --- | --- | --- |
| Background | `#0E0E0D` | Warm obsidian page background |
| Surface / cards | `#181816` | Cards, panels, rails |
| Primary text | `#F2EFE9` | Headlines, body, controls |
| Muted text | `#8F8C84` | Secondary metadata |
| Primary gold | `#D4AF37` | Primary CTAs, active indicator, official selection |
| Secondary gold | `#C9A44C` | Hover/emphasis accents |

Gold is reserved for meaningful emphasis, CTAs, selection and stars; text on gold buttons is dark (`#0E0E0D`). Fonts remain **Fraunces** (display) and **Inter** (UI) with the original Indie Society film-frame wordmark/cue dot.

> **Official policy — No AI-Generated Visuals (version `2026-12-23.1`).** Films or submitted artwork containing generative AI-created visuals are not eligible. The mandatory, never-preselected declaration is enforced in Zod schemas, server actions, database constraints/triggers, submission/publication/revision RPCs and moderation. Human review only — no AI-detection scoring. See [docs/AI_VISUALS_POLICY.md](docs/AI_VISUALS_POLICY.md) and `/submission-guidelines#no-ai-visuals`. No AI-generated imagery is used anywhere on the site; empty artwork uses original CSS/SVG/typographic placeholders.

## What is implemented

### Film-first public experience
- **Homepage (`/`)** — when real published films exist: near-full-width cinematic hero with real film backdrop/still (poster fallback), title, synopsis, year/runtime/genre/filmmaker, **Watch Film / Details / Watchlist**, and selectable featured-film thumbnails + dots when multiple real featured films exist. Below it: compact horizontal poster carousels for **Featured Films, Recently Added, Short Films, Documentaries and real genre collections**, plus a right discovery column with **Staff Picks, Featured Filmmakers and a dismissible Discord community invitation** (verified invite `https://discord.gg/qPZKWvzjXE` with Discord icon; override via `NEXT_PUBLIC_DISCORD_INVITE_URL`). No autoplay, no fake films, ratings, reviews or viewing stats.
- **Empty catalogue (`/` with zero films)** — audience-first original typographic/CSS/SVG hero (`A screening room for stories outside the mainstream.`), primary **Explore the catalogue** and **Meet the filmmakers** actions, a quiet secondary filmmaker policy link, honest programme panel and real genre links. No nonfunctional Watch buttons, fake artwork or submission-process panel.
- **Desktop navigation rail (≥1024px)** — compact fixed left sidebar with Indie Society mark, Home, Discover, Films A–Z, Filmmakers, Watchlist, Submit Film and account/dashboard entry; Lucide icons, aria labels, hover/focus tooltips, subtle gold active indicator. Mobile/tablet keep the uncluttered top bar + search + drawer. Route protection unchanged.
- **Film discovery (`/films`)** — server-side search by title/filmmaker, genre/year/runtime filters, five sorts, validated URL state, pagination, loading skeleton and error boundary; refined global search in the top bar feeds the same catalogue query.
- **Film pages (`/films/[slug]`)** — cinematic backdrop/poster hero, truthful **Official Selection** (featured only) and **No AI-Generated Visuals** badges, synopsis, genres, runtime, year, cast/crew, filmmaker credits, content notes, stills, related films, watchlist, reviewer report dialog and IMDb-style details sidebar. Playback is preserved: YouTube nocookie / Vimeo click-to-play embeds, direct HTML5 MP4/WebM/OGV, or honest external fallback. JSON-LD uses real media only; unpublished/rejected/unknown slugs return HTTP 404.
- **Filmmakers directory & profiles** (`/filmmakers`, `/filmmakers/[username]`), member profiles (`/members/[username]`), About, guidelines, submission guidelines, legal drafts and contact notice.
- **Community** — Discord invite + icon in the homepage sidebar card (dismissible with local persistence) and footer.

### Filmmaker workflow, moderation and admin
- Authentication (signup, email verification, login, password reset, sign out), profile settings (including **email notification preference**), filmmaker profile activation, 5-step submission wizard with private uploads, drafts and revisions.
- Human moderation: queue, film review, decisions, feedback, private notes (staff-only), No AI violation category, revision review, publish/unpublish, featured placement, filmmaker spotlight, reports triage, user roles and append-only audit log.
- Public trust/policy pages and admin-only `/admin/emails` delivery dashboard (masked recipients, queue/sent/failed counts, requeue failed emails with audit).

### Curated open-licensed films (Phase 1.5)
- **Curated Open-Licensed Film** records live in the same reviewed/published film catalogue without fake filmmaker accounts or fake submissions. `films.source_type` plus `curated_film_metadata` record creator/studio, exact license/version/URL, required attribution, copyright, exceptions, original source, verified video source, evidence, exact runtime seconds, artwork source/usage notes, No AI evidence and verification date.
- Administrator-only `/admin/curated` workflow: private drafts → **Submit for review** → staff moderation approval/rejection on `/admin/submissions/[id]` → existing publication action copies poster/stills to public storage → optional featured placement. Every step is audited; publishing is never bypassed.
- Public curated film pages show a **Curated Open-Licensed Film** badge, creator/studio (no filmmaker profile link), original source/license links, a **Film credits & licensing** section, and structured data with license/credit text. The existing player embeds the official full upload with original credits.
- **Five verified films are prepared as private drafts (not published yet): Sintel, Tears of Steel, Big Buck Bunny, Spring, Elephants Dream.** Sources/licenses/attribution/artwork/No-AI evidence and real browser playback + end-credit verification are recorded in [docs/CURATED_OPEN_FILMS.md](docs/CURATED_OPEN_FILMS.md). They await a real administrator's human review/publication; no fake staff account or approval was created. Large video files were not self-hosted or uploaded; official Blender/Blender Studio YouTube embeds are used.

### Transactional email (Phase 1.5)
- Database outbox (`email_outbox`) fed idempotently by an `AFTER INSERT` trigger on `notifications`; per-profile `email_notifications_enabled` opt-out; private moderation notes never copied.
- Branded HTML + plain-text templates, escaping, relative-link validation, Resend HTTPS adapter with idempotency key and retryable/permanent classification, retry/backoff state machine, stale-lock recovery.
- Authenticated worker route `GET/POST /api/cron/email` (requires `Authorization: Bearer $CRON_SECRET`; 503 when unconfigured; no unauthenticated send). `pnpm email:worker [limit]` helper and `vercel.json` cron (`*/5 * * * *`; check Vercel plan limits).
- **No real email has been sent/verified yet** — provider keys, verified domain, custom Supabase Auth SMTP and a real-inbox test remain owner actions. See [docs/EMAIL_SETUP.md](docs/EMAIL_SETUP.md).

### Security, SEO and observability (Phase 1.5)
- Per-request nonce CSP (`strict-dynamic`, no production `unsafe-eval`, allow-listed Supabase/YouTube nocookie/Vimeo), HSTS on HTTPS, frame/referrer/permissions/COOP/nosniff headers, no `X-Powered-By`.
- Secret incident remediated: secret-named tracked files removed from local Git history and exposed Supabase default secret key rotated (old key 401, replacement works). No secrets in the repository.
- Hardened auth redirect origin, open-redirect guards, strict URL validation (HTTPS-only, private-host blocklist), private/public storage separation and verified RLS/column grants/RPC permissions.
- Public `/api/health` coarse status probe; structured server logger with redaction of keys, tokens, emails and private content.
- SEO: canonical URLs, metadata, real-media-only film JSON-LD, zero-film safe sitemap/robots, private route noindex, 404 for unpublished films.
- **Backups are not guaranteed** — hosted project reports WAL on, PITR off, no backups; backup schedule requires Enterprise. Owner must configure provider backups or a manual encrypted dump/restore drill.

## Quick start (local)

```bash
pnpm install
# copy .env.example to .env.local and fill public Supabase keys + server-only values
pnpm db:push        # apply migrations to linked hosted project (local tooling token)
pnpm db:seed        # 10 genres + empty settings (safe/reference only)
pnpm dev            # http://localhost:3000
```

Required `.env.local` groups are documented in [.env.example](.env.example): public Supabase URL/publishable key/site URL; optional public contact/social/Discord; server-only email (`RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET`, Supabase secret key); local tooling (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, legacy service role for scripts/tests). Never commit `.env.local`.

## Verification commands

| Command | What it checks |
| --- | --- |
| `pnpm typecheck` | Strict TypeScript (0 errors) |
| `pnpm lint` | ESLint (0 errors/warnings) |
| `pnpm test` | Unit/component tests — 95 tests / 6 files |
| `pnpm test:db` | RLS, storage, No AI policy, email outbox and curated-film workflow against hosted Supabase — 29 tests / 3 files |
| `pnpm test:e2e` | Playwright against production server — 12 serial tests incl. curated private drafts, responsive 320–1920 + screenshots |
| `pnpm build` | Production build |
| `pnpm email:worker` | Manual authenticated call to `/api/cron/email` (requires `CRON_SECRET`) |

Test-generated accounts/films/outbox rows are cleaned up by test teardown; audit rows generated by tests are purged via owner SQL maintenance with the immutability trigger re-enabled during final cleanup (not an application feature).

## Documentation index

- [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) — PASS/BLOCKED/NOT VERIFIED launch gate
- [docs/PHASE_1_5_FINAL_REPORT.md](docs/PHASE_1_5_FINAL_REPORT.md) — full Phase 1.5 report
- [docs/PHASE_1_5_AUDIT.md](docs/PHASE_1_5_AUDIT.md) — baseline audit and remediation record
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Vercel + Supabase + env + cron deployment guide
- [docs/EMAIL_SETUP.md](docs/EMAIL_SETUP.md) — Resend, DNS, Supabase SMTP, worker verification
- [docs/CURATED_OPEN_FILMS.md](docs/CURATED_OPEN_FILMS.md) — five open-licensed films: sources, licenses, attribution, artwork, No AI evidence, playback verification and private-draft status
- [docs/SECURITY_CHECKLIST.md](docs/SECURITY_CHECKLIST.md) — security controls, incident, backup/recovery
- [docs/ADMIN_SETUP.md](docs/ADMIN_SETUP.md) — first admin bootstrap, moderation and email admin
- [docs/DEVELOPMENT_HANDOFF.md](docs/DEVELOPMENT_HANDOFF.md) — developer handoff and current state
- [docs/AI_VISUALS_POLICY.md](docs/AI_VISUALS_POLICY.md) — policy details and permitted/prohibited examples
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) / [docs/PHASE_2_ROADMAP.md](docs/PHASE_2_ROADMAP.md) — technical architecture and roadmap

## Ownership & legal notes

Filmmakers retain ownership of their work; they grant Indie Society only the permission needed to present it. No rating/review system or fabricated metadata exists. Privacy Policy, Terms of Use and other legal pages are **drafts requiring owner/legal review**; operator legal entity/address/contact details are not yet published (`/contact` states this honestly). Hosting, custom domain, backups and production email are not configured yet.

Repository is local-only (`main`, no remote) — no push/deploy without owner approval.

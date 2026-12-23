# Indie Society — Phase 1.5

**Independent cinema deserves to be seen — and watched.**

Indie Society is a community-driven platform where audiences discover and watch independent films while filmmakers present their work through a human-reviewed submission and moderation workflow. Built with **Next.js 16 (App Router)**, **React 19**, **TypeScript (strict)**, **Tailwind CSS 4**, **Supabase (Postgres, Auth, Storage, RLS)** and Radix/Lucide primitives. The visual system is **Classic Darkroom — Warm Charcoal & Champagne Gold**.

> **Launch status:** Phase 1.5 code, streaming-style public redesign, security hardening, transactional email infrastructure, five published curated films, tests and docs are complete locally. **Not deployed and not yet ready for public launch** — provider email delivery/real-inbox verification, production hosting/domain, legal review/contact details and backup strategy remain owner actions. The owner's real account `cenji` is the first administrator. See [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) and [docs/PHASE_1_5_FINAL_REPORT.md](docs/PHASE_1_5_FINAL_REPORT.md).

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

> **Official policy — Human-Created Films (version `2026-12-23.2`, updated 23 December 2026).** AI may be used as a minor supporting tool, but films must remain predominantly human-created; we do not accept films where AI-generated visuals make up a substantial part of the creative work. Traditional filmmaking and animation, human-created digital art/VFX, AI-assisted editing/restoration/cleanup, audio cleanup, minor AI VFX, small incidental AI-generated background imagery and AI-assisted production tools are allowed. Primarily/substantially AI-generated visuals and misrepresented AI use are not accepted. The submission form asks **"Was generative AI used to create any visual elements in this film?"** with three never-preselected options (No. / Yes, for minor supporting elements. / Yes, for substantial visual content.); minor AI use includes an optional explanation and does not automatically prevent approval. Human review only — no AI-detection scoring or arbitrary percentage threshold. Enforcement is in Zod schemas, server actions, DB constraints/triggers, submission/publication/revision RPCs and moderation. See [docs/AI_VISUALS_POLICY.md](docs/AI_VISUALS_POLICY.md) and `/submission-guidelines#human-created-films`. No AI-generated imagery is used anywhere on the site; empty artwork uses original CSS/SVG/typographic placeholders.

## What is implemented

### Film-first public experience
- **Homepage (`/`)** — streaming-style browsing: full-bleed cinematic hero using a real film still/backdrop (or real poster fallback) with title, metadata, synopsis, **Watch Film / More info / Watchlist**, dots and selectable thumbnail stack on the right when multiple real films exist. Below: dense horizontal poster rows (Featured Films when admin-featured, Recently Added, Short Films, Documentaries and real genre rows) and a right discovery column (`Staff Picks` from admin-featured films + `Featured Filmmakers` from real profiles) that appears only when real data exists. The redundant "New on Indie Society" widget was removed — new arrivals live in the Recently Added row and `/films`. The verified Discord invite (`https://discord.gg/qPZKWvzjXE`) is an icon in the left rail above the profile/account icon, in the mobile drawer and in the footer (override via `NEXT_PUBLIC_DISCORD_INVITE_URL`). No autoplay, no fake films, ratings, reviews or viewing stats.
- **Empty catalogue (`/` with zero films)** — audience-first original typographic/CSS/SVG hero (`A screening room for stories outside the mainstream.`), primary **Explore the catalogue** and **Meet the filmmakers** actions, a quiet secondary filmmaker policy link, honest programme panel and real genre links. No nonfunctional Watch buttons, fake artwork or submission-process panel.
- **Desktop navigation rail (≥1024px)** — compact fixed 64px left sidebar with Indie Society mark, Home, Discover, Films A–Z, Filmmakers, Watchlist, Submit Film, Discord invite icon and account/dashboard entry; Lucide icons, aria labels, hover/focus tooltips, subtle gold active indicator. Mobile/tablet keep the uncluttered top bar + search + drawer. Route protection unchanged.
- **Film discovery (`/films`)** — poster-first catalogue: compact heading, genre chips, auto-submitting URL-persisted filters (search, genre, year, runtime, sort), active-filter chips, dense responsive 2:3 poster grid (2→3→4→5→6 columns, visible in the first desktop viewport), pagination, loading skeleton and error boundary; refined global search in the top bar feeds the same catalogue query.
- **Film pages (`/films/[slug]`)** — cinematic large-backdrop hero with real poster at the right, actions immediately below the title, in-page embedded player directly beneath the hero, then synopsis, cast/crew credits, stills gallery, **Film credits & licensing** section, details/watchlist/report sidebar and related films. Truthful **Official Selection** (featured only) and **Human-Created Film** badges preserved; JSON-LD uses real media only. Playback is preserved: YouTube nocookie / Vimeo click-to-play embeds, direct HTML5 MP4/WebM/OGV, or honest external fallback. JSON-LD uses real media only; unpublished/rejected/unknown slugs return HTTP 404.
- **Filmmakers directory & profiles** (`/filmmakers`, `/filmmakers/[username]`), member profiles (`/members/[username]`), About, guidelines, submission guidelines, legal drafts and contact notice.
- **Community** — verified Discord invite icon in the left rail above the profile/account icon, in the mobile navigation drawer and in the footer.

### Filmmaker workflow, moderation and admin
- Authentication (signup, email verification, login, password reset, sign out), profile settings (including **email notification preference**), filmmaker profile activation, 5-step submission wizard with private uploads, drafts and revisions.
- Human moderation: queue, film review, decisions, feedback, private notes (staff-only), primarily/substantially AI-generated visuals violation category, Human-Created Film Policy disclosure review (minor AI allowed; actual contribution judged by a human), revision review, publish/unpublish, featured placement, filmmaker spotlight, reports triage, user roles and append-only audit log.
- Public trust/policy pages and admin-only `/admin/emails` delivery dashboard (masked recipients, queue/sent/failed counts, requeue failed emails with audit).

### Curated open-licensed films (Phase 1.5)
- **Curated Open-Licensed Film** records live in the same reviewed/published film catalogue without fake filmmaker accounts or fake submissions. `films.source_type` plus `curated_film_metadata` record creator/studio, exact license/version/URL, required attribution, copyright, exceptions, original source, verified video source, evidence, exact runtime seconds, artwork source/usage notes, visual-authorship/AI disclosure notes and verification date.
- Administrator-only `/admin/curated` workflow: private drafts → **Submit for review** → staff moderation approval/rejection on `/admin/submissions/[id]` → existing publication action copies poster/stills to public storage → optional featured placement. Every step is audited; publishing is never bypassed.
- Public curated film pages show a **Curated Open-Licensed Film** badge, creator/studio (no filmmaker profile link), original source/license links, a **Film credits & licensing** section, and structured data with license/credit text. The existing player embeds the official full upload with original credits.
- **Five verified Blender films are approved and published: Sintel, Tears of Steel, Big Buck Bunny, Spring, Elephants Dream.** The owner's verified account `cenji` was bootstrapped as the first administrator and published all five through the existing admin workflow; public pages include the **Film credits & licensing** section. **Four Wikimedia Commons films have been imported:** Travelling Light (2017), The Day I Helped Save the World (2012) and Breakfast at the Bodega (2022) passed license/attribution/credits/visual-authorship checks and are approved and published (Breakfast at the Bodega is CC BY 3.0 with a human Commons license review); **Hands (2009) remains an unpublished blocked draft with an unanswered AI disclosure** because soundtrack/third-party rights and visual-creation evidence are unresolved; no redistribution right is claimed resolved for Hands. Full verification: [docs/WIKIMEDIA_FILMS.md](docs/WIKIMEDIA_FILMS.md). Sources/licenses/attribution/artwork/visual-authorship notes, Human-Created Film Policy review and real browser playback + end-credit verification are recorded in [docs/CURATED_OPEN_FILMS.md](docs/CURATED_OPEN_FILMS.md). No fake filmmaker/staff account or approval was created. Large video files were not self-hosted or uploaded; official Blender/Blender Studio YouTube embeds and Wikimedia Commons WebM files are used.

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
| `pnpm test` | Unit/component tests — 101 tests / 7 files |
| `pnpm test:db` | RLS, storage, Human-Created Film Policy, email outbox and curated-film workflow against hosted Supabase — 29 tests / 3 files |
| `pnpm test:e2e` | Playwright against production server — 13 serial tests incl. streaming layout, published curated licensing, responsive 320–1920 + screenshots |
| `pnpm build` | Production build |
| `pnpm email:worker` | Manual authenticated call to `/api/cron/email` (requires `CRON_SECRET`) |

Test-generated accounts/films/outbox rows are cleaned up by test teardown; audit rows generated by tests are purged via owner SQL maintenance with the immutability trigger re-enabled during final cleanup (not an application feature).

## Documentation index

- [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) — PASS/BLOCKED/NOT VERIFIED launch gate
- [docs/PHASE_1_5_FINAL_REPORT.md](docs/PHASE_1_5_FINAL_REPORT.md) — full Phase 1.5 report
- [docs/PHASE_1_5_AUDIT.md](docs/PHASE_1_5_AUDIT.md) — baseline audit and remediation record
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Vercel + Supabase + env + cron deployment guide
- [docs/EMAIL_SETUP.md](docs/EMAIL_SETUP.md) — Resend, DNS, Supabase SMTP, worker verification
- [docs/CURATED_OPEN_FILMS.md](docs/CURATED_OPEN_FILMS.md) — curated open-licensed films (five published + three Commons drafts): sources, licenses, attribution, artwork, visual authorship/AI notes, playback verification and publication status
- [docs/WIKIMEDIA_FILMS.md](docs/WIKIMEDIA_FILMS.md) — detailed Wikimedia Commons verification record for Hands, Travelling Light and The Day I Helped Save the World
- [docs/SECURITY_CHECKLIST.md](docs/SECURITY_CHECKLIST.md) — security controls, incident, backup/recovery
- [docs/ADMIN_SETUP.md](docs/ADMIN_SETUP.md) — first admin bootstrap, moderation and email admin
- [docs/DEVELOPMENT_HANDOFF.md](docs/DEVELOPMENT_HANDOFF.md) — developer handoff and current state
- [docs/AI_VISUALS_POLICY.md](docs/AI_VISUALS_POLICY.md) — policy details and permitted/prohibited examples
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) / [docs/PHASE_2_ROADMAP.md](docs/PHASE_2_ROADMAP.md) — technical architecture and roadmap

## Ownership & legal notes

Filmmakers retain ownership of their work; they grant Indie Society only the permission needed to present it. No rating/review system or fabricated metadata exists. Privacy Policy, Terms of Use and other legal pages are **drafts requiring owner/legal review**; operator legal entity/address/contact details are not yet published (`/contact` states this honestly). Hosting, custom domain, backups and production email are not configured yet.

Repository is local-only (`main`, no remote) — no push/deploy without owner approval.

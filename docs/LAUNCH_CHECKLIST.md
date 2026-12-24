# Indie Society — Launch Readiness Checklist (Phases 1.6–1.9 / Public Beta)

Last updated: 24 December 2026 (UTC)
Production: **https://indiesociety.online** (Netlify Free; DNS at Porkbun; Supabase `npxhpftsogmnwakgfrkz`).

Legend: **DONE** (implemented and verified) · **BLOCKED** (needs owner credentials/decision/payment) · **NOT VERIFIED** (not yet tested). No item is marked DONE without evidence.

## 1. Overall verdict

**READY FOR LIMITED PUBLIC BETA (with documented owner blockers).** The production site is deployed, HTTPS/canonical redirects work, published films play and are protected appropriately, filmmaker onboarding/submission/moderation works, and security/RLS/upload checks pass. It is **not ready for unrestricted commercial launch** until real authentication email (custom SMTP), backups/restore drill, legal/operator contact review, and transactional email scheduling are completed.

## 2. Infrastructure

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Domain resolves to production | DONE | Porkbun DNS `A @ 75.2.60.5`; Google DoH verified |
| www redirects to canonical apex | DONE | `https://www.indiesociety.online/foo?x=1` → 301 `https://indiesociety.online/foo?x=1` |
| HTTPS / TLS valid | DONE | Let's Encrypt cert via Netlify; HTTPS 200; HTTP→HTTPS 301 (`force_ssl=true`); HSTS present |
| Hosting | DONE | Netlify project `indie-society` (site id `3fad2a3e-a991-4bae-851d-cee4324fbf90`), Free plan, public visitor access enabled |
| CI/CD | DONE | GitHub `cenji341/indie-society` `main`; Actions run 51469569631 verified typecheck/lint/unit/build/deploy; secrets configured |
| Vercel (preferred host) | BLOCKED | Account created but email identity verification (code to `crazzycarter341@gmail.com`) blocks CLI/token/GitHub app/deploy; no Vercel deployment exists |
| Environment variables | DONE | Production public + server-only secrets configured in Netlify/GitHub; no secrets committed; `.env.example` documents all vars |
| Database migrations applied | DONE | 30 migrations incl. all Phase 2.0 (`20261224010000`–`20261224011000`) applied via `pnpm db:push`; existing data/films preserved |
| Database backups/PITR | DONE (CI encrypted backup) / PITR off | Weekly encrypted backup workflow to private repo `cenji341/indie-society-backups`; release `backup-20261224T010236Z` verified with isolated restore (0 checksum mismatches). Provider PITR remains paid option |
| Storage buckets/policies | DONE | `submission-media` private; public buckets staff-write only; upload magic-byte verification + RLS verified by DB tests |
| Authentication config | DONE (partial) | Supabase Site URL `https://indiesociety.online`; path-scoped redirect allow list; `mailer_autoconfirm=false`; sign-in/sign-out/session verified |
| Real auth emails (SMTP) | DONE | Resend custom SMTP on verified domain; signup verification and password reset delivered to real inbox and verified |
| Transactional notification email | DONE | Resend sending verified; Netlify scheduled `email-worker` every 5 min delivered controlled notification; contact forwarding configured |
| Netlify Free limits | MONITOR | 300 credits/month (deploy 15), ~100 GB bandwidth; over-limit pauses sites; no paid plan purchased; free HUD script blocked by CSP |

## 3. Streaming and catalogue

| Item | Status | Notes |
| --- | --- | --- |
| 3 approved curated Wikimedia films accessible | DONE | `/films/travelling-light`, `/films/the-day-i-helped-save-the-world`, `/films/breakfast-at-the-bodega` → 200 with licensing/attribution |
| 5 published Blender films accessible | DONE | `/films/sintel`, `/films/tears-of-steel`, `/films/big-buck-bunny`, `/films/spring`, `/films/elephants-dream` → 200 |
| Playback works on production | DONE | Travelling Light WebM played (duration 388 s, seek to 30 s, readyState 4); other Commons players present; Sintel loads YouTube nocookie iframe only after click |
| Posters/stills real and load | DONE | Production 22/22 home images, 8/8 film-detail images loaded; no AI-generated artwork |
| Licensing/attribution visible | DONE | "Film credits & licensing" on all curated pages; required attribution/copyright/license links shown |
| Hands remains private | DONE | `/films/hands` → 404; absent from homepage/search/sitemap/APIs; held as unpublished blocked draft |
| Search works + excludes unpublished | DONE | Director/cast/synopsis/country/language search; country/language/genre/year/runtime/sort filters; view filters approved+published only |
| Homepage cinematic and non-repetitive | DONE | Hero + Recently Added + 3 distinct genre rows; duplicate Short Films row omitted for all-short catalogue; Continue Watching for signed-in users; no fake films/ratings |
| Responsive cards/nav/hero/player/forms | DONE | No horizontal overflow at 320/390/768/1024/1440/1920 on production; local E2E responsive screenshots across routes |
| Watchlist | DONE | Authenticated add/remove/view with RLS ownership; unpublished filtered; E2E verified |
| Playback progress / Continue Watching | DONE | Signed-in direct HTML5 progress saved/resumed/completed; `/api/progress` + `user_film_progress` RLS; production smoke verified; embeds not progress-tracked (documented) |

## 4. Filmmakers

| Item | Status | Notes |
| --- | --- | --- |
| Register / verify / sign in / sign out | DONE (verification email delivery BLOCKED) | UI/actions/E2E/production sign-in verified; real verification email needs SMTP |
| Filmmaker onboarding | DONE | Activate profile, bio/location/website/social/IMDb; production UI smoke verified with temp user (cleaned up) |
| Public portfolio pages | DONE | `/filmmakers/[username]` design/metadata/JSON-LD/IMDb link; directory honest empty state until real filmmaker joins |
| Profile edit ownership/validation | DONE | RLS owner-only + Zod URL/length rules + DB constraints; unauthorized edits blocked (DB tests) |
| Film submission + uploads | DONE | 5-step wizard, drafts/resume/revisions, private uploads, magic-byte verification, Human-Created Film Policy AI disclosure; E2E verified |
| Status tracking | DONE | Draft/Submitted/Under Review/Changes Requested/Approved/Rejected/Published + feedback view; E2E verified |
| Staff moderation | DONE | Queue/review/rights/AI disclosure/request changes/approve/reject/publish/unpublish/audit; staff-only server + RLS/RPC; E2E & DB tests verified |
| Curated vs filmmaker distinction | DONE | `source_type`, `owner_id NULL` constraint, no fake accounts/profiles, curated attribution preserved |
| Reporting/takedown | DONE | Public `/feedback` (anonymous allowed, optional email, honeypot/throttle) + signed-in Report dialog; staff triage `/admin/feedback` and `/admin/reports`; no auto-removal; audit preserved |
| Real filmmaker/film in production | NOT YET | No real filmmaker account or submission yet (curated films only); first real onboarding is owner/beta activity |

## 5. Security

| Item | Status | Notes |
| --- | --- | --- |
| RLS enforced + least privilege | DONE | DB tests 36 passed incl. new progress/feedback/deletion/analytics/IMDb policies |
| Privileged actions server-authorized | DONE | `is_admin`/`is_moderator` RPC checks; service key server-only; feedback direct inserts revoked |
| Secrets private | DONE | No secrets committed; env split public/private; logger/error reports redact; no secret values in docs/chat |
| Upload validation | DONE | Magic-byte (JPEG/PNG/WebP) + size + extension + owner-folder RLS; SVG/executables rejected; curated uploads sniff bytes |
| Unpublished content protected | DONE | `published_films` view + 404s + sitemap/search/analytics filters; production Hands 404 verified |
| CSP/security headers | DONE | Per-request nonce strict-dynamic CSP, HSTS, frame deny, nosniff, etc. verified on production; Netlify free HUD blocked by CSP (host noise) |
| Rate limiting | PARTIAL | Auth provider limits + DB report/feedback triggers; no CAPTCHA/WAF/app-layer limiter on analytics/client-error endpoints (residual documented) |
| Malware scanning uploads | NOT AVAILABLE | No AV service; compensating controls documented |
| Account deletion | DONE (request workflow) | Settings request → admin verification/manual removal → audited resolution; not instant self-delete (documented) |
| Backups/recovery | **BLOCKED** | See Infrastructure; recovery outline documented in `docs/PRODUCTION_OPERATIONS.md` |
| Security audit fixes | DONE | Feedback direct-write revocation, upload sniffing, strict analytics schema, view hardening, proxy portability, legal copy alignment |

## 6. User experience & accessibility

| Item | Status | Notes |
| --- | --- | --- |
| Desktop / tablet / mobile layouts | DONE | Chromium checks 320–1920 production + local; rail ≥1024, mobile drawer with search/feedback/Discord; no overflow |
| Accessibility basics | DONE | 1 h1 on home, 0 unnamed controls, alt text on all images, labels/aria on new controls, focus rings, reduced motion, loading/error announcements |
| Search empty/loading states | DONE | Catalogue empty state, loading skeleton, error boundary; search result counts |
| Firefox / Safari | NOT VERIFIED | Only Chromium/Playwright was run; no claim for other engines |
| Legal/policy pages current | DONE (drafts need legal review) | Privacy/Terms/Community/Submission/About/Contact/Feedback updated to implementation; **legal review + operator entity/contact BLOCKED** |
| Contact channel | DONE (feedback form) | `/feedback` monitored; `NEXT_PUBLIC_CONTACT_EMAIL` unset (not invented) |
| Public beta messaging | DONE | Subtle footer beta label + About public beta section; honest growing catalogue language |

## 7. Public launch operations

| Item | Status | Notes |
| --- | --- | --- |
| SEO metadata/canonical/OG | DONE | Production canonicals verified `https://indiesociety.online/...`; film/filmmaker JSON-LD; home WebSite+SearchAction |
| Sitemap | DONE | 8 published films + static routes incl `/feedback`; Hands absent |
| Robots | DONE | Private routes disallowed; sitemap/host set; 404/noindex private |
| Feedback collection | DONE | `/feedback` + `/admin/feedback`; production submit persisted; throttled |
| Analytics | DONE | First-party cookieless `platform_events` + `/admin/analytics`; no IP/user id/cookies/raw query; private areas excluded |
| Error monitoring | DONE | Redacted structured server logs via instrumentation + sanitised client error route/boundaries; hosted runtime logs; no paid SaaS |
| Real browser smoke on production | DONE | Chromium desktop/tablet/mobile, HTTP/auth/feedback/playback/progress/admin-denial verified; screenshots in `.local/screenshots/prod-*` |
| Automated test suites | DONE | TypeScript 0 errors; ESLint 0; unit 115/8 files; DB 36/4 files; E2E 14 (see final report); production build passes |
| Phase 2.0 series & episodes | DONE (code/tests; production verification in final report) | Creator series wizard/dashboard, seasons/episodes, public `/series`/episode pages, `/browse`; staff moderation/publication; additive migrations applied |
| Mandatory YouTube distribution authorization | DONE (legal review pending) | Required per new film and per episode; exact text/version/hash/evidence immutable; staff evidence viewer/export; removal/dispute blocking. **Agreement flagged for qualified legal review before third-party YouTube distribution** |
| YouTube official channel integration | IMPLEMENTED / OWNER ACTION | External In-production OAuth client, sensitive scopes, encrypted server-only token storage, refresh/rotation, monitoring; manual YouTube Studio workflow default; automatic uploads preserved behind `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false`. Official channel consent/connection, live verification and Google OAuth verification completion require owner/Google actions; never claim verification complete early |
| Google OAuth verification | BLOCKED / NOT COMPLETE | Branding verification failed prior check: `https://indiesociety.online` is "not registered to you"; owner must verify ownership in Google Search Console under `indiesocietyapp@gmail.com` (DNS TXT at Porkbun or HTML file), wait 24h, retry branding verification. Data Access verification/prepare disabled until branding verified & published; demo video/Data Access submission pending owner approval. No verification submitted/completed; do not bypass Google checks |
| Global navigation consistency | DONE (code + E2E; production verification on release) | Shared classic Darkroom desktop rail + mobile drawer across public/dashboard/submission/settings/staff pages; logo/Home always `/`; staff links hidden from non-staff; active states; unsaved film/series confirmation cleared after draft save. See docs/NAVIGATION.md |
| Launch recommendation | **LIMITED PUBLIC BETA / PHASE 2 PRE-LAUNCH GATE** | Ready for limited beta with owner monitoring; close legal review of YouTube agreement/policies, Google verification/channel connection, and owner legal-entity/contact review before real third-party YouTube distribution |

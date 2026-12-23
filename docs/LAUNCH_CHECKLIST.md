# Indie Society — Phase 1.5 Launch Checklist

Date: 23 December 2026
Repository: `C:\Users\bellc\indie-society` · branch `main` · no remote configured · **not deployed**

Legend: **PASS** (implemented and verified locally) · **BLOCKED** (requires owner action/credentials/decision) · **NOT VERIFIED** (cannot be claimed until external verification).

## 1. Launch gate summary

**Verdict: NOT READY FOR PUBLIC LAUNCH YET.** The application, design, security hardening and automated verification are in place and passing locally, but the external launch blockers below are real and must be completed by the owner before inviting the public.

| Area | Status | Notes |
| --- | --- | --- |
| Application build/typecheck/lint | PASS | TypeScript 0 errors, ESLint 0 errors, production build succeeds |
| Unit/component tests | PASS | 95 tests / 6 files |
| Database security/outbox/curated tests | PASS | 29 tests / 3 files against linked hosted Supabase |
| End-to-end browser tests | PASS | 12 serial Playwright tests against production build |
| Responsive/browser visual verification | PASS | 19 routes × 8 widths (320, 375, 390, 430, 768, 1024, 1440, 1920) + mobile nav; 153 screenshots; in-app browser inspection |
| Classic Darkroom palette & film-first redesign | PASS | Exact palette tokens; film hero, streaming rows, sidebar rail, right discovery column, empty-catalogue hero; no fake films/ratings/reviews |
| No AI-Generated Visuals policy | PASS | Unchanged enforcement in schema/actions/DB/RPC/revision/moderation; original CSS/SVG placeholders only |
| Secret cleanup & key rotation | PASS | Local history cleaned; exposed Supabase secret key rotated/revoked and verified |
| CSP/security headers/redirect/RLS hardening | PASS | Verified via unit, DB and browser tests |
| Email outbox/worker/templates/admin UI/preferences | PASS | Implemented and tested against DB/worker mocks and authenticated route |
| Real transactional email delivery | **BLOCKED / NOT VERIFIED** | No Resend key/verified sending domain; no real inbox test; no outbound email sent |
| Supabase Auth custom SMTP | **BLOCKED** | Built-in SMTP is rate-limited; verification/reset delivery not verified in a real inbox |
| Backups/PITR | **BLOCKED** | Provider reports WAL enabled but `pitr_enabled=false`, `backups=[]`; schedule endpoint requires Enterprise; manual backup routine not established |
| Production hosting/domain (Vercel/GitHub) | **BLOCKED** | No remote, Vercel project, custom domain or production DNS created; owner approval required |
| Production canonical URL/redirect URLs | **BLOCKED** | Only localhost configured; production `NEXT_PUBLIC_SITE_URL`, Supabase Site URL/Redirect URLs must be set after domain exists |
| Legal/Privacy/Terms review | **BLOCKED** | Drafts explicitly flagged for owner/legal review; operator legal entity/address/contact still to be inserted |
| Operator contact email | **BLOCKED** | `/contact` honestly states details are not published; no forwarding inbox configured |
| First real administrator | **BLOCKED** | Hosted DB has 0 users; admin must be created after real signup + email verification via `pnpm admin:grant` |
| Real published films | **PRIVATE DRAFTS PREPARED** | Hosted catalogue has 0 public films. Five verified open-licensed films (Sintel, Tears of Steel, Big Buck Bunny, Spring, Elephants Dream) are prepared as private curated drafts with official embeds, artwork, licenses, attribution, No-AI evidence and browser playback/credit verification; publication requires a real administrator's human review/publication (see `docs/CURATED_OPEN_FILMS.md`) |
| Curated import workflow & public licensing page | PASS | Admin `/admin/curated` editor/list/preview, RPC/RLS/audit tests, private draft 404 isolation, public curated film licensing layout verified at 1440/390 (no overflow, no fake filmmaker link, license/attribution present) |
| Community Discord invite | PASS | Verified invite `https://discord.gg/qPZKWvzjXE` wired with Discord icon in community card + footer; dismissible; URL allow-list enforced |

## 2. Design & public experience checklist

- [x] Official palette only: `#0E0E0D` background, `#181816` cards/surfaces, `#F2EFE9` primary text, `#8F8C84` muted text, `#D4AF37` primary gold, `#C9A44C` secondary gold; dark text on gold buttons.
- [x] Fraunces/Inter preserved; original Indie Society wordmark and gold cue dot preserved.
- [x] Desktop (≥1024px) left navigation rail: brand, Home, Discover, Films A–Z, Filmmakers, Watchlist, Submit Film, account/dashboard; Lucide icons, aria-labels, hover/focus tooltips, subtle gold active indicator; route protection unchanged via proxy/RLS.
- [x] Refined global search in upper bar on desktop/tablet; mobile search icon/drawer; submits to existing catalogue `?q=` filtering/sorting.
- [x] Film-first hero when films exist: real backdrop (film still) or real poster fallback, title, synopsis, year/runtime/genre/filmmaker, Watch Film, Details, Watchlist; selectable thumbnail stack + dots when multiple real featured films exist; no autoplay video/audio.
- [x] Horizontal poster carousels only from real published records: Featured Films, Recently Added, Short Films (under 20 min), Documentaries/genre collections; 2:3 posters, compact spacing, scroll arrows, See All links, touch scroll, keyboard focus, disabled states when no overflow.
- [x] Right discovery column (large screens): Staff Picks (real featured/recent films), Featured Filmmakers (real profiles with published films), dismissible Discord community card; no fabricated rankings, Top 10, ratings, reviews, viewing counts or upcoming releases.
- [x] Film detail: real poster/backdrop, Watch Film in-page player (YouTube nocookie/Vimeo click-to-play, HTML5 MP4/WebM/OGV or external fallback), trailer, stills, synopsis, credits/cast/crew, filmmaker link, content notes, details sidebar, watchlist, related films, real-media-only structured data.
- [x] Empty catalogue (current hosted state): audience-first original typographic/CSS/SVG hero (`A screening room for stories outside the mainstream.`), Explore the catalogue + Meet the filmmakers CTAs, quiet secondary filmmaker policy link, honest programme panel, real genre links, no nonfunctional Watch Film button, no fake films/artwork/ratings, no submission-process panel or CTA band.
- [x] Filmmaker actions secondary: Submit a Film remains in header/rail and dedicated pages; submission steps/human review/No AI policy explanations live on `/submission-guidelines`, `/about`, `/submit`; Digital Darkroom copy preserved on `/about`.
- [x] Dashboard/admin/wizard/auth/settings/legals use the same Classic Darkroom tokens and remain responsive.
- [x] Reduced-motion preference respected globally; visible focus rings; semantic labels for carousels/nav/badges.
- [x] Truthful badges: Official Selection only for featured published films; No AI-Generated Visuals on published films under the policy; no rating stars.

## 3. Security & policy checklist

- [x] Tracked secret-named files removed from all local Git history; rewritten baseline hashes documented; no current secret values in Git objects.
- [x] Exposed Supabase secret key rotated via Management API (`indie_society_server`); old key 401, new key 200; `.env.local` updated without printing values.
- [x] `.gitignore` protects `.env*` (except `.env.example`), `.local`, test/screenshot artifacts; no secrets tracked.
- [x] CSP nonce per request (`strict-dynamic`, no production `unsafe-eval`, allow-listed Supabase/YouTube nocookie/Vimeo), security headers, HSTS on HTTPS, no X-Powered-By.
- [x] Open-redirect protection (`safeRedirectPath`, canonical origin for auth email redirects); URL validation blocks non-HTTPS/private hosts; embedded video allow-list preserved.
- [x] RLS, column grants, role protections, private storage separation, audit immutability, upload extension/MIME restrictions verified by DB tests.
- [x] Report-only server actions have DB throttling/duplicate protection; no arbitrary-email endpoint.
- [x] No AI-Generated Visuals policy version `2026-12-23.1`, exact declaration, unchecked default, server + DB enforcement, human-only moderation, violation category, revision gate verified by unit/DB/E2E tests.
- [x] Structured server logging redacts credentials/keys/tokens/emails/private notes; health route exposes no secrets.
- [ ] **Owner:** configure production backups/PITR or manual encrypted `pg_dump` + restore drill.
- [ ] **Owner:** review CSP `style-src 'unsafe-inline'` residual allowance after any future style refactor.
- [ ] **Owner:** set WAF/edge rate limits if traffic/abuse requires beyond Supabase Auth + DB report throttles.

## 4. Email checklist

- [x] Migration `20261223100000_email_outbox.sql` applied: outbox table, profile preference, trigger, service-role RPCs, admin requeue audited, RLS/grants.
- [x] Branded HTML + plain-text templates, escaped fields, safe relative links, no private moderation notes.
- [x] Resend HTTP adapter with idempotency key, timeout, retryable/permanent classification.
- [x] Worker claims due rows, tracks attempts/backoff, marks sent/failed, recovers stale locks; manual script `pnpm email:worker`.
- [x] `/api/cron/email` GET/POST Bearer `CRON_SECRET` auth; no unauthenticated send; 503 when unconfigured.
- [x] Admin `/admin/emails` counts, masked recipients, failure view, requeue button; admin-only route; nav link.
- [x] Member email notification checkbox in settings wired to DB and trigger.
- [x] `vercel.json` cron config added (`*/5 * * * *`), docs note plan limits and external scheduler fallback.
- [ ] **BLOCKED:** Resend account/API key + verified sending domain (SPF/DKIM/DMARC).
- [ ] **BLOCKED:** Supabase Auth custom SMTP configured.
- [ ] **BLOCKED:** Vercel/server env values set: `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `CRON_SECRET`, `SUPABASE_SECRET_KEY` (or service role), `NEXT_PUBLIC_SITE_URL`.
- [ ] **NOT VERIFIED:** real inbox delivery test from a real notification; `/admin/emails` transitions to `sent` with provider message id; opt-out re-test; requeue drill. See `docs/EMAIL_SETUP.md` §8.

## 5. Deployment & operations checklist

- [x] Migrations applied to hosted project; hosted DB clean of users/films/outbox/notifications/reports/storage objects/audit test rows at handoff.
- [x] Production build succeeds; production server runs locally; health endpoint ok; sitemap/robots/canonical/JSON-LD verified zero-film and with real published film.
- [x] Deployment/env/cron/health/email docs and `.env.example` current.
- [x] Backup/recovery and incident response documented (`docs/SECURITY_CHECKLIST.md`).
- [ ] **BLOCKED:** owner creates remote repository and authorizes push.
- [ ] **BLOCKED:** owner imports/deploys on Vercel with production env and Node 22 LTS.
- [ ] **BLOCKED:** owner connects custom domain/DNS, sets `NEXT_PUBLIC_SITE_URL=https://…` and Supabase Site URL/Redirect URLs; updates Resend domain/DNS if new.
- [ ] **NOT VERIFIED:** production smoke test (home/films/detail/auth callback/admin/health/cron; HTTPS headers; real email).
- [ ] **BLOCKED:** update/replace legal drafts with reviewed operator details; publish contact email.
- [ ] **BLOCKED:** first real administrator bootstrap after verified signup + curated film publication.
- [ ] **BLOCKED:** real administrator human review + publication of the five prepared curated drafts (and any real filmmaker submissions); they are private/unpublished until then, so the public homepage shows the audience-first empty-catalogue hero.
- [ ] **NOT VERIFIED:** re-check official YouTube/Blender embeds and licensing pages remain available/unchanged at launch; if an official upload disappears or embedding changes, leave that film unpublished or replace with another verified official source. Self-hosting large video files would require storage/egress cost approval and was intentionally not done.

## 6. Launch order recommended

1. Owner/legal review and publish About/Privacy/Terms/Guidelines operator details + contact email.
2. Create remote/deploy to Vercel (approval) and domain/DNS; set canonical HTTPS URL and Supabase Auth URLs.
3. Configure custom SMTP + Resend outbox env and run the real-inbox verification in `docs/EMAIL_SETUP.md` §8.
4. Establish backup strategy and run a restore drill.
5. Create the first real admin (`pnpm admin:grant --email …`) after owner signup/verification.
6. Onboard the first real filmmaker and publish the first real film; verify the film-first homepage automatically replaces the empty-catalogue hero.
7. Re-run production smoke/screenshot pass and update this checklist from **NOT READY** only when every BLOCKED/NOT VERIFIED item above is closed.

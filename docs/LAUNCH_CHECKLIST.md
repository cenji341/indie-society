# Indie Society — Phase 1.5 Launch Checklist

Date: 23 December 2026
Repository: `C:\Users\bellc\indie-society` · branch `main` · no remote configured · **not deployed**

Legend: **PASS** (implemented and verified locally) · **BLOCKED** (requires owner action/credentials/decision) · **NOT VERIFIED** (cannot be claimed until external verification).

## 1. Launch gate summary

**Verdict: NOT READY FOR PUBLIC LAUNCH YET.** The application, design, security hardening and automated verification are in place and passing locally, but the external launch blockers below are real and must be completed by the owner before inviting the public.

| Area | Status | Notes |
| --- | --- | --- |
| Application build/typecheck/lint | PASS | TypeScript 0 errors, ESLint 0 errors, production build succeeds |
| Unit/component tests | PASS | 101 tests / 7 files |
| Database security/outbox/curated tests | PASS | 29 tests / 3 files against linked hosted Supabase |
| End-to-end browser tests | PASS | 13 serial Playwright tests against production build |
| Responsive/browser visual verification | PASS | 19 routes × 8 widths (320, 375, 390, 430, 768, 1024, 1440, 1920) + mobile nav; 153 screenshots; in-app browser inspection |
| Classic Darkroom palette & streaming-style redesign | PASS | Exact palette tokens; full-bleed film hero with selectable previews, dense poster rows, poster-first Discover, 64px rail with Discord icon, right discovery column when real data exists, compact empty-catalogue hero; no fake films/ratings/reviews |
| Human-Created Film Policy (v2026-12-23.2) | PASS | Replaced strict No AI declaration with AI visual-use disclosure (No / minor supporting / substantial); minor AI allowed and human-reviewed; enforced in schema/actions/DB/RPC/revision/moderation; no automated AI-detection rejection; copyright checks unchanged |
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
| First real administrator | **PASS (owner action done)** | Owner's verified account `cenji` was bootstrapped via `pnpm admin:grant` and is the sole administrator; no fake/test admin accounts remain |
| Real published films | **PASS** | Five verified open-licensed films (Sintel, Tears of Steel, Big Buck Bunny, Spring, Elephants Dream) are approved and published in the hosted catalogue with official embeds, real artwork, licenses, attribution, No-AI evidence and verified playback/end credits. The film-first homepage, catalogue, sitemap and detail pages render real films (`docs/CURATED_OPEN_FILMS.md`). None is admin-featured yet |
| Curated import workflow & public licensing page | PASS | Admin `/admin/curated` editor/list/preview, RPC/RLS/audit tests, private draft 404 isolation, five public curated film licensing pages return 200 with full `Film credits & licensing` sections; layout verified at 1440/390 (no overflow, no fake filmmaker link). Three Commons CC BY 3.0 drafts are prepared privately under the Human-Created Film Policy: Travelling Light (2017) and The Day I Helped Save the World (2012) passed available license/attribution/visual-authorship checks pending human staff review; Hands (2009) remains blocked/unpublished with unanswered AI disclosure and unresolved soundtrack/third-party rights and visual-creation evidence (`docs/WIKIMEDIA_FILMS.md`) |
| Community Discord invite | PASS | Verified invite `https://discord.gg/qPZKWvzjXE` rendered as a Discord icon in the left rail above the profile/account icon, in the mobile drawer and in the footer; URL allow-list enforced. The out-of-place "New on Indie Society" sidebar widget was removed |

## 2. Design & public experience checklist

- [x] Official palette only: `#0E0E0D` background, `#181816` cards/surfaces, `#F2EFE9` primary text, `#8F8C84` muted text, `#D4AF37` primary gold, `#C9A44C` secondary gold; dark text on gold buttons.
- [x] Fraunces/Inter preserved; original Indie Society wordmark and gold cue dot preserved.
- [x] Desktop (≥1024px) left navigation rail: brand, Home, Discover, Films A–Z, Filmmakers, Watchlist, Submit Film, account/dashboard; Lucide icons, aria-labels, hover/focus tooltips, subtle gold active indicator; route protection unchanged via proxy/RLS.
- [x] Compact 56px global top bar with search on desktop/tablet; mobile search icon/drawer; submits to existing catalogue `?q=` filtering/sorting.
- [x] Full-bleed film-first hero below the top bar: real backdrop (film still) or real poster fallback, left-aligned title/metadata/synopsis, Watch Film, More info, Watchlist; selectable thumbnail stack on the right + dots when multiple real films exist; no autoplay video/audio; at 1920×1080 hero is 600px (row begins at ~681px) and the first poster row is visible without scrolling.
- [x] Dense horizontal poster carousels only from real published records: Featured Films (admin-featured only), Recently Added, Short Films (under 20 min), Documentaries/genre collections; 2:3 posters, 10px gaps, scroll arrows, See All links, touch scroll, keyboard focus, disabled states when no overflow.
- [x] Right discovery column (xl+ desktop, shown only when real content exists): Staff Picks from admin-featured films and Featured Filmmakers from real profiles with published films; no fabricated rankings, Top 10, ratings, reviews, viewing counts or upcoming releases. The redundant "New on Indie Society" widget was removed (new arrivals live in Recently Added and `/films`). Discord moved to a left-rail icon above the account icon.
- [x] Film detail: large real backdrop hero with poster, actions row, in-page player directly below the hero (YouTube nocookie/Vimeo click-to-play, HTML5 MP4/WebM/OGV or external fallback), trailer/website links, synopsis, credits/cast/crew, stills, `Film credits & licensing`, details sidebar, watchlist, related films, real-media-only structured data.
- [x] Empty catalogue fallback (only when zero films are published): compact audience-first original CSS/typography hero (`A screening room for stories outside the mainstream.`), Explore the catalogue + Meet the filmmakers CTAs, quiet filmmaker policy link, real genre chips, no nonfunctional Watch Film button, no fake films/artwork/ratings, no submission-process panel or CTA band. Covered by a component unit test; the hosted catalogue currently has five published films.
- [x] Filmmaker actions secondary: Submit a Film remains in header/rail and dedicated pages; submission steps/human review/Human-Created Film Policy explanations live on `/submission-guidelines`, `/about`, `/submit`; Digital Darkroom copy preserved on `/about`.
- [x] Dashboard/admin/wizard/auth/settings/legals use the same Classic Darkroom tokens and remain responsive.
- [x] Reduced-motion preference respected globally; visible focus rings; semantic labels for carousels/nav/badges.
- [x] Truthful badges: Official Selection only for featured published films; Human-Created Film on published films under the policy; no rating stars.

## 3. Security & policy checklist

- [x] Tracked secret-named files removed from all local Git history; rewritten baseline hashes documented; no current secret values in Git objects.
- [x] Exposed Supabase secret key rotated via Management API (`indie_society_server`); old key 401, new key 200; `.env.local` updated without printing values.
- [x] `.gitignore` protects `.env*` (except `.env.example`), `.local`, test/screenshot artifacts; no secrets tracked.
- [x] CSP nonce per request (`strict-dynamic`, no production `unsafe-eval`, allow-listed Supabase/YouTube nocookie/Vimeo), security headers, HSTS on HTTPS, no X-Powered-By.
- [x] Open-redirect protection (`safeRedirectPath`, canonical origin for auth email redirects); URL validation blocks non-HTTPS/private hosts; embedded video allow-list preserved.
- [x] RLS, column grants, role protections, private storage separation, audit immutability, upload extension/MIME restrictions verified by DB tests.
- [x] Report-only server actions have DB throttling/duplicate protection; no arbitrary-email endpoint.
- [x] Human-Created Film Policy version `2026-12-23.2`: AI visual-use question (No. / Yes, minor supporting elements / Yes, substantial visual content), never preselected, optional minor explanation, substantial warning, server + DB enforcement, human-only moderation (minor AI does not auto-block; actual contribution judged), violation category and revision gate verified by unit/DB/E2E tests. Copyright/licensing verification remains strict.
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

- [x] Migrations applied to hosted project; hosted DB at handoff: 1 real admin (`cenji`), 5 published curated films, 0 test users/outbox/notifications/reports; test-generated audit rows cleaned via owner SQL maintenance (trigger re-enabled).
- [x] Production build succeeds; production server runs locally; health endpoint ok; sitemap/robots/canonical/JSON-LD verified zero-film and with real published film.
- [x] Deployment/env/cron/health/email docs and `.env.example` current.
- [x] Backup/recovery and incident response documented (`docs/SECURITY_CHECKLIST.md`).
- [ ] **BLOCKED:** owner creates remote repository and authorizes push.
- [ ] **BLOCKED:** owner imports/deploys on Vercel with production env and Node 22 LTS.
- [ ] **BLOCKED:** owner connects custom domain/DNS, sets `NEXT_PUBLIC_SITE_URL=https://…` and Supabase Site URL/Redirect URLs; updates Resend domain/DNS if new.
- [ ] **NOT VERIFIED:** production smoke test (home/films/detail/auth callback/admin/health/cron; HTTPS headers; real email).
- [ ] **BLOCKED:** update/replace legal drafts with reviewed operator details; publish contact email.
- [x] **DONE:** first real administrator bootstrap after verified signup (`cenji`) and publication of the five curated films through the admin workflow.
- [ ] **OPEN (owner/admin):** review and (if approved) publish Travelling Light and The Day I Helped Save the World via `/admin/curated` → staff review; both remain private/unpublished until then. Hands remains an unpublished blocked draft until soundtrack/third-party rights and visual-creation evidence are supplied and reviewed.
- [ ] **OPEN (owner):** actually submit/onboard a real filmmaker account (none yet; curated films are not filmmaker submissions), and optionally set Featured placement on curated films to populate Staff Picks/Featured Films.
- [ ] **NOT VERIFIED:** re-check official YouTube/Blender embeds and licensing pages remain available/unchanged at launch; if an official upload disappears or embedding changes, leave that film unpublished or replace with another verified official source. Self-hosting large video files would require storage/egress cost approval and was intentionally not done.

## 6. Launch order recommended

1. Owner/legal review and publish About/Privacy/Terms/Guidelines operator details + contact email.
2. Create remote/deploy to Vercel (approval) and domain/DNS; set canonical HTTPS URL and Supabase Auth URLs.
3. Configure custom SMTP + Resend outbox env and run the real-inbox verification in `docs/EMAIL_SETUP.md` §8.
4. Establish backup strategy and run a restore drill.
5. (Done) Real admin `cenji` was bootstrapped and published the five curated films; optionally feature selected films to populate Staff Picks/Featured Films. Review/publish Travelling Light and The Day I Helped Save the World when ready; keep Hands unpublished until its missing soundtrack/third-party rights and visual-creation evidence is resolved.
6. Onboard the first real filmmaker and publish the first real film submission; verify its public page and the `Official Selection`/featured behavior.
7. Re-run production smoke/screenshot pass and update this checklist from **NOT READY** only when every BLOCKED/NOT VERIFIED item above is closed.

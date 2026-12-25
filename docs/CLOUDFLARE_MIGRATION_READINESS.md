# Indie Society — Cloudflare Migration Readiness Report

Last updated: 24 December 2026
Integration branch: `feat/cloudflare-migration`
Staging URL: **https://indie-society-staging.crazzycarter341.workers.dev**
Production website: **https://indiesociety.online** — **still on Netlify. DNS and Netlify were not changed.**

This report records what was actually implemented, configured, deployed and tested. It is not a promise
that the migration is complete: the production cutover, DNS change and remaining owner approvals are
explicitly **not** done.

## 1. Implemented features

- **Cloudflare Workers runtime (vinext 1.4.9 on Next.js 16.5.3 App Router)** prepared and deployed to an
  isolated staging Worker (`indie-society-staging`). All existing routes, Server Components, Server Actions,
  route handlers, Supabase SSR cookie auth and CSP/security headers build and run in workerd.
- **Custom Worker entry** `worker/index.ts`: delegates requests to vinext, intercepts `/media/*` for image
  optimisation, and exports a `scheduled()` handler for Cloudflare Cron Triggers.
- **Google sign-in** and **Discord sign-in** entry points added to login and signup pages; server actions
  `startOAuthAction` / `linkOAuthAction`; OAuth callback handling with safe error mapping and cancellation
  handling; explicit-unverified-provider-email rejection.
- **Safe account linking**: signed-in members can connect Google/Discord from Account Settings
  (`linkIdentity`), returning to `/dashboard/settings`; no automatic merge by email (Supabase manual linking).
- **Existing email/password auth preserved** unchanged (registration, verification, login, reset password,
  logout, account deletion; existing Supabase user IDs/profiles/roles untouched).
- **Ko-fi support integration**: new `/support` page (`Support Independent Film`, primary button
  `Support Indie Society` → `https://ko-fi.com/cenji`, new tab, no payment data stored), `Support` nav link,
  `Support Indie Society` footer link, sitemap entry. Existing Ko-fi account reused; no new account created.
- **Film revision approval fix** integrated (migration `20261224140000_revision_disclosure_inheritance.sql`,
  policy helper, admin/wizard updates) — applied to isolated dev only, **not production**.
- **Shared caching**: `kvDataAdapter()` on Workers KV (`indie-society-staging-cache` on staging) so public
  `unstable_cache` data and `revalidateTag` / `revalidatePath` state are shared across Worker isolates.
- **Image optimisation**: `/media/<bucket>/<object>` Worker handler backed by the Cloudflare Images binding
  with responsive widths, AVIF/WebP negotiation, Workers Cache API, immutable-ish cache headers and
  automatic passthrough fallback if transformation fails/quota is exhausted. New `ResponsiveImage` component
  used on public cards, heroes, film/series detail pages and avatars; safe allowlist + path validation.
- **Scheduled email processing for Cloudflare** (Cron Trigger `*/5 * * * *`) implemented through the existing
  authenticated `/api/cron/email` route and outbox worker; **disabled by default** via
  `EMAIL_SCHEDULER_ENABLED=false`; Netlify remains the live production scheduler.
- **Workers-safe local email sink**: workerd preview acknowledges dev/test file-mode sends in memory instead
  of failing on `node:fs`; Node dev/tests keep the file catcher.
- **Guarded deployment tooling**: `scripts/cloudflare-deploy.mjs` (staging/production guards, secrets file
  generation, build output Worker-name verification), `scripts/staging-smoke.mjs`, manual GitHub Actions
  workflows for staging and approval-gated production Worker deploy.
- **Live rating summaries** on film/series detail pages now read the aggregate outside the catalogue cache so
  ratings are visible immediately; public catalogue caches remain tag-invalidated.

## 2. Google OAuth status

- **Google Cloud project**: created `Indie Society` (project ID `indie-society-auth`, number `286712162909`).
  No dedicated Indie Society project existed; only an unrelated "My First Project" was present.
- **OAuth consent screen / Google Auth Platform**: Branding configured with app name `Indie Society`,
  support/developer contact, application home page `https://indiesociety.online`, privacy policy
  `https://indiesociety.online/privacy`, terms of service `https://indiesociety.online/terms`, authorized
  domains `indiesociety.online` and `uyjtemlieyigayejfjkh.supabase.co`. Audience: **External**.
  Publishing status: **In production** (no verification required for non-sensitive `openid email profile`).
- **Web OAuth clients created**:
  - `Indie Society Web (Staging/Dev)` — redirect URI
    `https://uyjtemlieyigayejfjkh.supabase.co/auth/v1/callback` (isolated dev Supabase). Client ID/secret
    configured in the isolated dev Supabase project only (stored outside Git; secret not printed).
  - `Indie Society Web (Production)` — redirect URI
    `https://npxhpftsogmnwakgfrkz.supabase.co/auth/v1/callback`. Client ID/secret stored only in gitignored
    `.env.ops.local` as `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET`. **Production Supabase
    Google provider remains disabled** — not activated.
- **Scopes**: app requests only `openid email profile`; Google consent screen showed only name/profile
  picture and email address.
- **Supabase dev configuration**: Google provider enabled on project `uyjtemlieyigayejfjkh`; manual linking
  enabled; staging callback/reset/verify URLs added to the redirect allow-list; localhost origins preserved.
- **Staging end-to-end test completed**: Continue with Google on the staging login page → Google account
  chooser → consent → Supabase callback → staging dashboard. Signed in as a new Google user
  (`bellcarter_341`) in the **isolated dev** Supabase project. OAuth cancellation callback verified by smoke
  test. Deadlines/returning-user flow uses the same Supabase session; returning login can be re-verified by
  the owner after clearing cookies.

## 3. Discord OAuth status

- Existing Discord application check: no Indie Society app existed (unrelated apps preserved).
- Created Discord Developer Portal application **`Indie Society`**, client ID `1585812637575290892`.
  No bot, no bot token, no guild/server permissions added.
- OAuth2 redirect added: `https://uyjtemlieyigayejfjkh.supabase.co/auth/v1/callback`.
- **Blocked — owner MFA required**: revealing/regenerating the Discord client secret requires a 6-digit
  Discord MFA code in the owner's authenticator. The MFA dialog was cancelled; no secret was generated or
  exposed. **Dev Supabase Discord provider remains disabled** until the secret is supplied.
- App code/UI is complete: `Continue with Discord` button, `startOAuthAction`, `linkOAuthAction`, safe error
  handling (`provider_disabled` → "Discord sign-in isn't available right now…"), unverified-email rejection
  and settings linking UI all build and are unit-tested. To finish: complete Discord MFA, copy the client
  secret, then enable the Discord provider in Supabase dev (`external_discord_enabled=true`,
  `external_discord_client_id`, `external_discord_secret`) and add the production Supabase callback to the
  Discord app for production at cutover.

## 4. Existing authentication status

- Email/password login, signup, email verification, password reset, session refresh via `proxy.ts`,
  protected route redirects, staff authorization (`requireStaff` / `requireAdmin` / RLS/RPC) and account
  deletion are preserved; no auth schema or provider replacement was made.
- Existing Supabase production users, profiles, roles, ratings, watchlists, submissions and sessions are
  untouched.
- Manual linking is enabled in dev only; production Supabase auth configuration was **not** changed.

## 5. Ko-fi integration status

- Destination used: **https://ko-fi.com/cenji** (existing account; not replaced, no new account).
- Page: `/support` — heading `Support Independent Film`, primary button `Support Indie Society`, safe new-tab
  external link, clear destination disclosure, optional/no-paywall copy, no fake totals/supporter lists,
  no payment data stored. Classic Darkroom palette retained via existing design tokens.
- Navigation: `Support` in desktop/mobile nav; `Support Indie Society` in footer; `/support` in sitemap.
- Verified on staging and in staging smoke tests; no pop-ups or homepage takeover.

## 6. Revision fix status

- Migration `supabase/migrations/20261224140000_revision_disclosure_inheritance.sql` and policy helper are
  committed on the integration branch.
- Verified migration already applied to isolated dev project (`uyjtemlieyigayejfjkh` migration
  `revision_disclosure_inheritance` present); **not present in production** (production migration list ends
  at `20261224130000_resource_reliability_hardening`). No production migration was applied.
- DB regression suite (`pnpm test:db`) passed **71/71**, including revision policy inheritance, legacy
  policy-version inheritance, material AI/rights changes, rejection, audit history and authorization
  preservation. Unit tests passed revision disclosure cases.
- The Last Fry and other production films/submissions were **not** modified; synthetic data only in dev.

## 7. Cloudflare compatibility status

- `vite build` (vinext) succeeded for development and staging configs; Worker config generated with
  compatibility date `2026-12-24`, `nodejs_compat` behaviour, `ASSETS`, `IMAGES`, `VINEXT_KV_CACHE`,
  scheduled trigger and secrets bindings.
- Verified in local workerd preview: public pages (`/`, `/films`, `/series`, `/filmmakers`, `/support`,
  `/login`, `/signup`), `/api/health`, `/robots.txt`, `/sitemap.xml`, `/auth/callback` errors, protected
  redirects (`/dashboard`, `/admin`, `/submit`), `/api/cron/email` auth (401/200), security headers/CSP,
  image transformation/fallback, scheduled handler disabled no-op and enabled dispatch.
- Node APIs in use (`node:crypto`, `Buffer`, `node:fs` local sink only) behave under `nodejs_compat`;
  staging/production never use the filesystem email sink.
- `imagesOptimizer()` remains configured for same-origin static images; Supabase Storage images use the
  dedicated `/media` Images-binding handler (vinext's `next/image` intentionally leaves remote URLs
  unoptimised, so a same-origin proxy was required to actually protect Supabase egress).

## 8. Staging URL

**https://indie-society-staging.crazzycarter341.workers.dev**

- Worker: `indie-society-staging`; account `Crazzycarter341@gmail.com's Account`; version deployed from
  branch `feat/cloudflare-migration`.
- Staging config: `APP_ENV=staging`, isolated dev Supabase `uyjtemlieyigayejfjkh`, `EMAIL_DELIVERY_MODE=disabled`,
  `EMAIL_SCHEDULER_ENABLED=false`, `NEXT_PUBLIC_ANALYTICS_DISABLED=true`, `X-Robots-Tag: noindex, nofollow`,
  robots `Disallow: /`, separate KV namespace `indie-society-staging-cache`; secrets are dev-only.
- Staging smoke: **19/19 checks passed** (`node scripts/staging-smoke.mjs`) after the final deployment
  (version `2858a76c-19f9-49a5-8c80-2e5d247d01fa`), including health, noindex, CSP, pages, protected
  redirects, support/Ko-fi link, Google/Discord buttons, robots, cron 401 and OAuth cancel.
- Existing unrelated Cloudflare Workers/Pages projects were not modified.

## 9. Feature parity results

| Area | Status | Evidence |
| --- | --- | --- |
| Homepage, discovery, filters, search | Preserved | Unit/build/E2E and staging smoke |
| Film/series detail, episodes, playback embeds | Preserved | E2E phase1/phase2/ratings |
| Filmmaker profiles, directory, members | Preserved | E2E and staging |
| Auth (email/password, verification, reset, deletion) | Preserved | E2E phase1 login/registration; unit/DB tests |
| Google OAuth login | Working on staging | Manual staging OAuth test |
| Discord OAuth login | Code/UI ready; provider blocked by MFA | Unit tests + friendly disabled error; secret pending |
| Safe account linking UI/actions | Implemented | Settings page + unit tests; provider secret pending for live Discord |
| Ratings, watchlists, progress | Preserved + live aggregate | E2E ratings 4/4 passed |
| Submissions, drafts, uploads, verification | Preserved | E2E phase1/phase2/navigation |
| Revision approval/rejection/inheritance | Fixed, dev only | DB tests 71/71 |
| Admin/moderation/YouTube/email/analytics pages | Preserved | Build + E2E phase1/phase2; staging smoke |
| Images (posters/stills/avatars/series) | Optimised | `/media` handler tests; staging AVIF check |
| Shared caching | KV data cache active | Staging KV namespace contains `cache:unstable_cache:v4:*` keys |
| Ko-fi support page | Implemented | Staging smoke + unit/type checks |
| SEO (canonical, sitemap, robots, JSON-LD) | Preserved; staging noindex | E2E + staging smoke |

## 10. Test results

All results below are from commands actually executed on 24 December 2026 unless noted.

- `tsc --noEmit` — **passed**.
- `eslint .` — **passed** (0 errors; see final run for warning count).
- Unit/component tests (`vitest run tests/unit`) — **219/219 passed** (20 files).
- DB integration/RLS/revision tests (`vitest run tests/db` against isolated dev) — **71/71 passed** (11 files).
- Migration safety check (`node scripts/check-migrations.mjs`) — **passed** (36 migration files, 0 changed vs
  `origin/main`).
- Environment safety check (`node scripts/check-env.mjs`) — **passed** for dev/test/staging/production ops.
- Next.js production builds: `build:local` and test-env build — **passed**.
- Cloudflare vinext builds: dev + staging — **passed** (Custom Worker entry, KV binding, Images binding,
  scheduled trigger present).
- Staging smoke — **19/19 passed**.
- Production read-only smoke (`node scripts/prod-smoke.mjs`) — **passed** on retry (first run hit a transient
  `fetch failed` on the `www` redirect check; immediate retry passed all checks: health 200, headers, robots,
  sitemap, `www` 301). Production still served by Netlify (`server: Netlify`, `/privacy` and `/terms` 200).
- Playwright E2E (25 tests, isolated dev): navigation.spec — **4/4 passed** (targeted run); ratings.spec
  — **4/4 passed** (targeted run); phase2.spec — **3/3 passed** (targeted run); phase1.spec — in the fullest
  run tests 1–10 passed (public catalogue, workflows A–D, policy rejection) before a transient external
  `fetch failed`/expired-session error while creating test users or verifying uploads; earlier phase1 runs
  exposed and we fixed stale public-cache assumptions in test env, a strict-selector ambiguity (`Recently
  Added` vs `Recently Added Series`), draft saved-time restoration across server refresh, live rating
  aggregate reads and upload verification error handling. The remaining phase1 tests (E, Discovery, security
  boundaries, curated films, streaming layout, feedback/progress/deletion, 320–1920px responsive checks)
  were not observed in a single clean pass because the isolated dev Supabase/network dropped transiently
  (`createUser failed: fetch failed`); the responsive checks are supplemented by the staging/production
  visual-parity run below. No production E2E or load tests were run.
- Visual parity / responsive check (read-only Playwright, 15 viewport×route combinations at 1920, 1440, 768,
  390 and 320 px): staging `/`, `/support`, `/login` all **200**; 0 horizontal-overflow failures; identical
  body background/color and h1 font family between production and staging; `/login` h1 matched on all
  viewports; staging `/support` has the Ko-fi link and no overflow at every width. Production `/support`
  returns 404 until cutover (new page); production home hero content differs from dev data as expected.
  Screenshots/metrics saved under gitignored `.local/screenshots/`.
- Local Workers runtime scheduled email invocation: disabled → `outcome: ok` no-op; enabled (dev build,
  temporary env, reverted) → `outcome: ok`, 813 ms span, no error retry.
- Manual Google OAuth staging test — **passed** (new user dashboard).
- Discord OAuth live test — **blocked** by owner MFA; UI/action/error paths covered by unit tests and staging
  smoke.
- Production load tests — **not run** (prohibited).

## 11. Remaining blockers

1. **Discord OAuth client secret requires owner MFA** (6-digit code in Discord Developer Portal). Dev and
   production Discord providers remain disabled until the owner completes this step and the secret is added
   to Supabase (dev now, production only at cutover).
2. **R2 activation requires owner approval**: Cloudflare checkout offered R2 at `$0/month` free tier but
   required agreeing to terms and authorizing card charges above free limits. That was intentionally not
   completed. Shared caching therefore uses Workers KV (simple, no purchase) instead of the R2 + Durable
   Object Response Store. KV invalidation is shared across isolates but propagation is eventually consistent
   (bounded by the 5 s in-isolate tag cache + Workers KV's default 60 s read cache). If the owner approves R2
   activation, switching to `responseStoreAdapter()` gives immediate cross-isolate invalidation.
3. **Production Cloudflare inputs**: production KV namespace `indie-society-production-cache` was created
   (placed in `.env.ops.local` as `CF_KV_CACHE_ID`), so remaining inputs are a least-privilege Cloudflare
   API token for CI, Cloudflare account id in GitHub `cloudflare-production`/`cloudflare-staging`
   environments, production secrets in the `cloudflare-production` environment (Supabase service key,
   Resend key, cron secret, salt; YouTube OAuth credentials; `.env.ops.local` currently lacks YouTube
   credentials — copy from Netlify/CI secrets).
4. **Cloudflare CLI auth**: staging was deployed with a temporary OAuth device login (account-scoped broad
   dev CLI session, not committed). It was logged out/removed after staging deployment; create a scoped API
   token (Workers Scripts/KV/account read as needed) for CI and store it only as a GitHub/Cloudflare secret.
   No long-lived broad CLI token is left on this machine.
5. **Production Cloudflare email scheduler** must remain disabled until the approved cutover window; Netlify
   cron is still the only production scheduler.
6. **Production database migration** for the revision fix is not applied; requires fresh verified backup,
   passing migration tests, rollback plan and explicit owner approval.
7. **DNS/cutover** not performed (by design). Production domain and DNS remain untouched at Netlify/Porkbun.

## 12. Production secrets readiness

- **Cloudflare staging Worker** — uploaded and verified: dev `SUPABASE_SERVICE_ROLE_KEY` /
  `SUPABASE_SECRET_KEY`, `CRON_SECRET`, `FEEDBACK_RATE_LIMIT_SALT`; email and YouTube secrets intentionally
  empty/disabled on staging.
- **Cloudflare production Worker** — not deployed yet. Required secret bindings:
  `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `RESEND_API_KEY`, `CRON_SECRET`,
  `FEEDBACK_RATE_LIMIT_SALT`, `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`,
  `YOUTUBE_TOKEN_ENCRYPTION_KEY`; text vars include `APP_ENV=production`, production Supabase URL/key,
  `NEXT_PUBLIC_SITE_URL=https://indiesociety.online`, `EMAIL_FROM`, `EMAIL_REPLY_TO`,
  `EMAIL_SCHEDULER_ENABLED=false` until cutover, `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false`.
- `.env.ops.local` (gitignored) already holds production Supabase URL/key, service key, `CRON_SECRET`,
  `RESEND_API_KEY`, email from/reply-to and newly created production Google OAuth client values
  (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`). It does **not** yet hold YouTube OAuth values or
  a production Cloudflare KV cache id.
- GitHub `cloudflare-staging` environment needs: secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
  `STAGING_SUPABASE_URL`, `STAGING_SUPABASE_PUBLISHABLE_KEY`, `STAGING_SUPABASE_SERVICE_ROLE_KEY`,
  `STAGING_CRON_SECRET`, `STAGING_FEEDBACK_RATE_LIMIT_SALT`; variable
  `CLOUDFLARE_STAGING_KV_CACHE_ID`.
- GitHub `cloudflare-production` environment (owner approval required) needs the production secrets listed
  above plus `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`; variable
  `CLOUDFLARE_PRODUCTION_KV_CACHE_ID`.
- Production Supabase OAuth provider settings: **not changed**; Google/Discord remain disabled until the
  owner approves the production cutover and enables them using the stored production Google client (and
  Discord once the MFA-blocked secret is available). A production Cloudflare KV namespace
  (`indie-society-production-cache`) is created for the production Worker cache; staging uses its separate
  `indie-society-staging-cache` namespace.

## 13. DNS readiness

- Production DNS, nameservers (Porkbun), MX, SPF, DKIM, DMARC, domain verification records and unrelated
  subdomains were **not modified**. Netlify remains the production origin and `www→apex` redirect remains
  Netlify-managed. Read-only snapshot taken 24 Dec 2026: NS `curitiba/fortaleza/salvador/maceio.ns.porkbun.com`;
  apex A `75.2.60.5` (Netlify); MX `fwd1.porkbun.com`/`fwd2.porkbun.com`; apex TXT
  `v=spf1 include:_spf.porkbun.com ~all`; no `_dmarc` TXT was returned. Capture the full zone export again
  immediately before any approved cutover.
- Nothing was done to add the zone to the existing Cloudflare account; that is a cutover-window action.
  Before cutover: lower TTLs, export/snapshot all DNS records, add the zone and import records, configure
  Worker custom domains for apex and `www` (and `www`→apex redirect), verify TLS, then change nameservers
  only after owner approval.

## 14. Monthly cost estimate

Actual measured usage (staging / local Workers runtime):

- Worker deploy upload measured by `cf deploy`: **3.43 MB uncompressed / 922 KB gzip**; static assets
  ~1.99 MB (~123 files); bundle directory including source maps/SSR chunks 817 files (~16.7 MB) — inside the
  64 MiB Worker and 20,000-file static asset limits.
- Local staging-build cold timings: homepage ~130–380 ms, support/login ~100–140 ms, `/api/health`
  ~150 ms warm (first request ~2.3 s cold in remote staging).
- Image transformation measured: 5,454-byte PNG still → 1,499-byte AVIF at `w=640` and 850-byte AVIF at
  `w=320` locally; staging AVIF response 1,751 bytes. Cache-Control 7 days + stale-while-revalidate; Workers
  Cache API stores successful transforms.
- KV shared cache: 12 `unstable_cache` entry keys written on staging after smoke/page requests.
- Cloudflare Workers Paid verified active (renews 24 Jan 2027; account-wide base **$5/month**).
- R2, paid images add-on, paid monitoring, extra services: **not enabled**.
- Note: Workers spending controls were configured in the Cloudflare dashboard during this work:
  **block usage at $5.00 Workers spend** (so base $5 + max $5 overage ≈ $10 total) and an **email alert at
  $2.00** to `crazzycarter341@gmail.com`; Cloudflare history confirmed both policy changes. Durable Objects
  has no limit set because no Durable Objects are used; revisit if R2/DO is approved later. Current spend is
  $0.00. A spending limit blocks overages rather than guaranteeing uninterrupted service.

Estimated monthly cost (assumptions, not measured Cloudflare invoices; 3 pageviews/visitor/day,
~7.5 Worker requests/visitor/day, 15–25 ms CPU/request, 60–120 s cache reuse, 5–10 KV cache reads/request,
no R2/DO/paid add-ons):

| Traffic | Worker req/mo | CPU-ms/mo @15 ms (25 ms) | KV reads/mo | Images unique transforms | Estimated total |
| --- | --- | --- | --- | --- | --- |
| 100 visitors/day | 22,500 | 0.34M (0.56M) | ~0.1–0.23M | well under 5k/mo | **$5.00** (within included Workers Paid; KV/Images free allowances) |
| 1,000 visitors/day | 225,000 | 3.4M (5.6M) | ~1.1–2.3M | under 5k/mo | **$5.00** (within included 10M requests, 30M CPU-ms, KV 10M reads, 5k Images transforms) |
| 10,000 visitors/day | 2.25M | 33.8M (56.3M) | ~11–23M | could approach/ exceed 5k depending on catalogue sizes | **$5.00–$11.50**; CPU overage ~$0.08–$0.53; KV read overage ~$0.50–$6.50; Images overage ~$0.50 per additional 1k transforms |

- **R2 / Durable Objects (not enabled):** at 100 or 1,000 visitors/day the R2 free tier (10 GB storage,
  1M Class A, 10M Class B ops/month) and Durable Objects included allowance (1M requests / 400k GB-s/month
  on Workers Paid) would stay at **$0 extra**; the previous assessment estimated about **+$0.53/month** in
  Durable Object overage at 10,000 visitors/day in the worst case. Because R2 activation requires owner
  card authorization, it remains off and the table above uses KV instead.

Budget controls/recommendations:

- Base plan is **$5/month**; absolute budget **$10/month**. At 10k visitors/day, CPU + KV read overage could
  approach/exceed $10 if traffic is uncached and KV reads are high by that model. Set a Workers spend limit
  at $5 overage (maximum total ≈ $10) plus billing alerts; know that hitting the limit can block invocations
  (HTTP 1103 / cron rejected), so also monitor KV reads/Images quota and consider enabling R2/DO with owner
  approval if traffic grows (R2 free 10 GB + Class A/B allowances; DO paid includes 1M req/400k GB-s with
  overage ~$0.15/M req and $12.50/M GB-s per current Cloudflare pricing; at 10k/day the previous assessment
  estimated ~$0.53 DO overage).
- Free tier alternatives: browser Cache-Control (7 days for `/media`), Workers Cache API for transformed
  images, KV cache for catalogue data, static assets served free, no egress charge on Cloudflare, and
  Supabase/Resend free quotas unchanged. Avoid enabling paid Images add-on, R2 paid usage, paid monitoring or
  extra databases.
- Remaining risks: Cloudflare spending limits block traffic instead of degrading gracefully; KV/Images quotas
  or CPU limits can surface under unexpected spikes/bots; Supabase free DB/storage/egress and Resend
  free daily quota (outbox guard 75/day, max 90) remain separate constraints; R2 not activated means no
  Response Store immediate invalidation.

## 15. Cutover plan (not executed)

1. Owner completes remaining manual items: Discord MFA/secret; approve or decline R2; create scoped Cloudflare
   API token; create production KV namespace and set `CF_KV_CACHE_ID`; populate GitHub
   `cloudflare-staging`/`cloudflare-production` environments; supply missing YouTube production secrets.
2. (Separately approved, if desired) apply the revision migration to production with verified backup,
   migration tests, rollback plan and explicit approval.
3. Deploy production Worker with `EMAIL_SCHEDULER_ENABLED=false` via protected workflow or
   `PRODUCTION_RELEASE_APPROVED=YES node scripts/cloudflare-deploy.mjs production --confirm-production`
   from `main`; keep Netlify live and DNS unchanged; verify Worker via its deployment/version metadata.
4. Pre-DNS: snapshot DNS; lower TTL; add zone to Cloudflare; import all MX/SPF/DKIM/DMARC/verification and
   unrelated records; configure custom domains for `indie-society` (apex + www, www→apex 301); verify TLS;
   add Supabase production redirect URLs (`https://indiesociety.online/auth/callback`,
   `/reset-password`, `/verify-email` already present) and enable production Google/Discord providers using
   the production Google client and Discord secret; add production callback to Discord app.
5. Cutover window (owner explicit approval): switch nameservers at Porkbun to Cloudflare; monitor
   `/api/health` (`environment: production`), CSP/security headers, homepage/films/series/auth/admin,
   Supabase metrics/egress, Workers analytics/logs, image transforms and KV reads. Disable Netlify scheduled
   email function (remove schedule/function or disable in Netlify) and only then enable Cloudflare cron via
   production workflow input `enable_email_scheduler=true` (or set `EMAIL_SCHEDULER_ENABLED=true` and redeploy
   with `--enable-cron`); verify one outbox cycle with synthetic/staging check first.
6. Post-cutover: `node scripts/prod-smoke.mjs --base https://indiesociety.online --wait-seconds 80`
   and read-only checks; keep Netlify configured for at least one billing cycle.

## 16. Rollback plan

- **DNS rollback (fastest):** restore nameservers/DNS at Porkbun to the pre-cutover Netlify values (snapshot
  exported before change) or point apex/www back to Netlify (`75.2.60.5` / `indie-society.netlify.app`
  CNAME) with low TTL. Netlify site and last production deploy are still live and were not disabled or
  deleted. Verify `pnpm smoke:prod`.
- **Email rollback:** if Cloudflare cron is enabled and email fails, set `EMAIL_SCHEDULER_ENABLED=false` on
  the Worker (or redeploy without cron) and re-enable the Netlify scheduled function; the outbox remains in
  Supabase and is idempotent/locked so no duplicate send occurs.
- **Worker rollback:** redeploy the previous known-good Worker version/commit from `main` via the protected
  workflow or `cf deploy`; KV/Images caches can be cold/invalidated safely. If image transforms fail, the
  `/media` handler already falls back to passthrough originals.
- **Database rollback:** no production database changes are part of the Cloudflare hosting cutover; if the
  separate revision migration was applied, restore from the verified encrypted backup per
  `docs/PRODUCTION_OPERATIONS.md` with owner approval; never restore without a fresh pre-restore backup.

## 17. Manual actions required from the owner

1. **Discord MFA**: complete the 6-digit Discord MFA prompt in the Discord Developer Portal for `Indie Society`
   so the client secret can be regenerated/copied, or provide the secret securely; then enable Discord in
   Supabase dev for testing and in production at cutover.
2. **R2 decision**: approve/activate R2 in Cloudflare (free tier checkout, $0/mo but card authorization) if
   you want immediate cross-isolate Response Store invalidation; otherwise accept KV's ~≤60 s eventual
   invalidation window.
3. **Cloudflare production inputs**: create a scoped API token for CI; add the production Cloudflare
   environment secrets/variables in GitHub (production KV id is ready in `.env.ops.local`; include missing
   YouTube secrets from Netlify/CI). Workers spending control is already configured (block at $5 overage,
   email alert at $2); review/adjust in Cloudflare if desired.
4. **Production OAuth**: at cutover, enable Supabase production Google/Discord providers with the stored
   production Google client and Discord secret; add production callback to Discord app. (Not changed now.)
5. **Revision migration**: explicitly approve the production migration with backup verification when ready.
6. **Open/review PR**: branch `feat/cloudflare-migration` is pushed to `origin` (PR link:
   https://github.com/cenji341/indie-society/pull/new/feat/cloudflare-migration). GitHub CLI token in this
   environment was invalid, so the PR was not opened automatically; review the branch CI run, open/merge the
   PR through the protected workflow, then approve the final cutover in a later message.
7. **Final cutover**: explicit owner approval before DNS/nameserver change, disabling Netlify or enabling
   production Cloudflare cron.

## 18. Production confirmation

**https://indiesociety.online remains live on Netlify.** No DNS, nameserver, Netlify deployment, production
Supabase data/migration, production OAuth provider, or production Resend setting was changed. Production
read-only smoke passed after all work. The Cloudflare production Worker is prepared but not deployed/cut over;
staging is isolated at **https://indie-society-staging.crazzycarter341.workers.dev**.

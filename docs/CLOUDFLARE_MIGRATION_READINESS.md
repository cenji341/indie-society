# Indie Society — Cloudflare Migration Readiness & Launch Report

Last updated: 25 December 2026 (UTC)
Release: merged to `main` in PR #3 (merge commit `f70abee`); CI workflow follow-up in PR #4 (merge commit `60e13ab`). Production runtime commit `3f44ab0`; production Worker `b92a1bc4-ca41-486b-ac8f-df77bb92f787`; staging latest `211d971f-5866-4c54-9fb2-d071c0acc245` deployed from `main` via GitHub workflow.
Production URL: **https://indiesociety.online** — **LIVE on Cloudflare Workers**
Staging URL: **https://indie-society-staging.crazzycarter341.workers.dev**
DNS zone: `indiesociety.online` active on Cloudflare nameservers
(`cartman.ns.cloudflare.com`, `cora.ns.cloudflare.com`).

## 1. Production launch status

**Production launch state: SUCCESSFUL on Cloudflare Workers**, with Netlify retained and enabled for rollback.

- Production Worker `indie-society` is live on version **`b92a1bc4-ca41-486b-ac8f-df77bb92f787`**
  (code through commit `3f44ab0`, plus production secrets and scheduler enabled). Earlier launch
  versions: `72a18ef0-4589-4b7b-bc66-efebf876d7d4` (media `w=1200` fix), `244eff95-93fc-4ac8-9c70-85aa463ab258`
  (initial cutover deploy).
- Production routes `indiesociety.online/*` and `www.indiesociety.online/*` are attached to Worker
  `indie-society`; production Worker subdomain `workers.dev` is **disabled**.
- Cloudflare Universal SSL certificate is **active** (Let's Encrypt, issued 25 Dec 2026, expires 25 Mar 2027);
  zone SSL mode is Full (strict), always-use-HTTPS on, minimum TLS 1.2.
- Cloudflare DNS records imported and active: apex proxied A fallback `75.2.60.5` (Netlify), `www` proxied
  CNAME fallback `indie-society.netlify.app`; MX `fwd1/fwd2.porkbun.com`, apex SPF TXT, Resend DKIM TXT,
  and `send` CNAME `send.forge.rmta.net` preserved. Worker routes intercept apex and `www` requests before
  the Netlify fallback.
- Production Worker canonical redirects apex/www and HTTP to HTTPS apex while preserving path/query.
- Production Worker has production Supabase, Supabase service key, Resend, cron secret, feedback salt and all
  three YouTube OAuth secrets configured; `APP_ENV=production`, `NEXT_PUBLIC_SITE_URL=https://indiesociety.online`,
  `EMAIL_SCHEDULER_ENABLED=true`, `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false`.
- Production shared cache uses Workers KV namespace `indie-society-production-cache`; production keys are
  present and served by the Worker. `/media` uses the Cloudflare Images binding with cache API + passthrough
  fallback.
- `node scripts/prod-smoke.mjs --base https://indiesociety.online --wait-seconds 80 --require-environment`
  passes: `/api/health` 200 (`environment=production`, database/email checks ok, no secrets), CSP/HSTS, no
  `X-Powered-By`, indexable (`noindex` absent), robots/sitemap 200, `www` → apex 301. `Server: cloudflare` and
  `Cf-Ray` are present on production responses.
- Production route probe via Cloudflare edge: `/`, `/films`, `/series`, `/filmmakers`, `/support`, `/privacy`,
  `/terms`, `/login`, `/signup`, `/robots.txt`, `/sitemap.xml` all 200; `/dashboard` 307 → login; static
  assets, Supabase media `/media` transforms (`avif`/`webp`), cache headers, invalid width/traversal 404s
  verified.

## 2. Revision approval fix and production data

- Root cause: the production revision trigger wrote `ai_visual_use_explanation: null` for `ai_visual_use=none`,
  which the stricter `revisionProposedDataSchema` rejected; the admin page then showed an unclear failure.
- Fix (commit `9189d59`): schema accepts null/legacy values, migration
  `supabase/migrations/20261224140000_revision_disclosure_inheritance.sql` implements trigger/RPC disclosure
  inheritance for valid historical acceptances, shared `revisionApprovalBlocker` message in admin UI/server
  action, approve disabled while blocked (reject stays available), success flash survives card unmount, and
  concurrency/unauthorized/rollback DB tests.
- Production backup before migration: `.local/backups/pre-launch-revision-fix.enc`, verified with isolated
  restore (38 tables, 1,854 rows, 6 auth users, 101 storage objects; restore 40 tables/1,866 rows, 0 checksum
  mismatches; report `.local/backups/pre-launch-revision-fix.verify.json`, `passed: true`). Gitignored only.
- Owner explicitly approved production migration; `20261224140000_revision_disclosure_inheritance` applied to
  production. All 36 migrations are recorded. Pre/post migration row counts for existing data were unchanged.
- The original pending revision `27a8b801-ee2d-47ac-b6b6-c9b3486b3b86` (The Last Fry) was **not modified**
  by the migration; after the fix/Worker launch, the owner approved it manually through the admin UI at
  `2026-12-25T05:44:44Z`. Stored disclosure is preserved (`ai_visual_use=none`, `ai_visual_use_explanation=null`,
  `ai_policy_version=2026-12-23.2`, original confirmed timestamps `2026-12-24T20:29:34.985228Z`, no fabricated
  or backdated consent). Approval created one notification/audit/outbox row and sent one revision-approved
  email.
- Production data preserved: profiles 6, films 14, film_revisions 1, series 0, series seasons/episodes 0,
  ratings 19, user_favorites 1, youtube_uploads 2, auth users 6; notifications 42, email_outbox 30 and
  moderation audit 167 include the single legitimate owner revision approval above. No reset/seed/delete of
  production data was performed.

## 3. Google and Discord authentication

- **Google OAuth**: Google Cloud project `Indie Society` (`indie-society-auth`) with Web clients for isolated
  dev/staging and production Supabase callbacks; consent screen External/In production; scopes only
  `openid email profile`. Dev Supabase Google provider configured; staging Google sign-in was completed
  manually earlier. Production Supabase Google provider enabled with production client and callback; production
  `/login` button was verified in a real browser to submit `startOAuthAction` and redirect to
  `accounts.google.com` with the production client ID, production Supabase callback redirect URI, `openid
  email profile` scopes, PKCE and state.
- **Discord OAuth**: Discord application `Indie Society` (client ID `1585812637575290892`), redirect URIs
  added for dev/staging (`https://uyjtemlieyigayejfjkh.supabase.co/auth/v1/callback`) and production
  (`https://npxhpftsogmnwakgfrkz.supabase.co/auth/v1/callback`). Regenerated client secret was stored only in
  gitignored `.local/discord-client-secret.txt` and configured in both Supabase projects; manual linking
  enabled. Production `/login` button was verified in a real browser to redirect to
  `discord.com/oauth2/authorize` (and `discord.com/api/oauth2/authorize`) with the production client ID,
  production Supabase callback, `identify email` scopes and state.
- OAuth cancellation callback `/auth/callback?error=access_denied` redirects safely to `/login?error=...`
  ("Sign-in was cancelled..."); unverified-email rejection and safe error mapping are unit-tested.
  Account-settings linking (`linkIdentity`) uses manual linking and never merges accounts by unverified email.
- Existing email/password auth (registration, verification, login, reset, logout, deletion) is unchanged;
  production user IDs/profiles/roles/sessions untouched. No new production auth users were created by launch
  verification.

## 4. Ko-fi support integration

- `/support` page (`Support Independent Film`, primary button `Support Indie Society` →
  `https://ko-fi.com/cenji`, new tab, no payment data stored) is live on production.
- `Support` desktop/mobile nav, `Support Indie Society` footer link and sitemap entry are present and verified
  by staging smoke and production probes. Existing Ko-fi account reused; no new account or payment setup.

## 5. Cloudflare migration and scheduler handoff

- Custom Worker entry `worker/index.ts`: vinext fetch handler, canonical HTTPS apex redirect (`worker/canonical.ts`),
  `/media` Images-binding handler and `scheduled()` email dispatcher. Production and staging routing/builds
  verified; staging Worker `indie-society-staging` version **`211d971f-5866-4c54-9fb2-d071c0acc245`**
  (deployed from `main` through the GitHub staging workflow, smoke 19/19) with dev Supabase, disabled email,
  analytics off and `noindex`.
- **Media bug found and fixed during cutover:** `ResponsiveImage` emits default `w=1200`, but `MEDIA_WIDTHS`
  omitted 1200, making default image URLs 404. Commit `3f44ab0` adds 1200 to allowlisted widths and unit
  coverage; deployed to staging and production and verified production `/media/...?w=1200&q=75` returns 200
  image bytes.
- **Scheduler handoff:** Cloudflare production `EMAIL_SCHEDULER_ENABLED=true`; cron trigger `*/5 * * * *` is
  deployed. Production `CRON_SECRET` was rotated and updated in Cloudflare/GitHub/`.env.ops.local`; Netlify
  keeps its previous secret for rollback. Observability tail confirmed the Cloudflare scheduled trigger ran at
  `2026-12-25T05:55:20Z` (`eventType=scheduled`, `outcome=ok`, ~771 ms) and that the Netlify scheduled function's
  call to `https://indiesociety.online/api/cron/email?limit=20` received **401** (3 ms, no outbox claim). No
  duplicate scheduler can process outbox rows. Manual production cron checks: no-auth 401, wrong-auth 401,
  configured-auth 200 (`claimed:0`, provider configured, quota healthy). All 30 outbox rows are `sent`; the
  last real send was the revision approval at `2026-12-25T05:45:18Z`.
- **GitHub environments:** created `cloudflare-staging` (branches `main`, `feat/cloudflare-migration`) and
  `cloudflare-production` (`main` only, owner reviewer `cenji341`). Populated all required staging/production
  secrets and KV variables, plus `CLOUDFLARE_API_TOKEN` from a new `indie-society-ci-deploy` token scoped to
  the account and `indiesociety.online` zone with 1-year expiry (stored only in gitignored `.local/cf-api-token.txt`
  and GitHub environment secrets; never committed). Custom Worker domains attachment API was denied for the
  OAuth auth scheme, so Worker routes (equivalent routing in this single-Worker zone) are used.
- **Production migration automation:** `scripts/cloudflare-deploy.mjs` remains guarded for staging/production;
  `.github/workflows/cloudflare-staging.yml` and `.github/workflows/cloudflare-production-release.yml` run
  checks and deploy manual-dispatch workflows. Netlify site, existing published deploy
  `6b2d9420ebbc847f82b7d1` and DNS snapshot remain available for rollback.

## 6. Verification results

All commands ran against isolated dev/test or read-only production checks; no production E2E/load tests.

- `tsc --noEmit`: passed (0 errors; after `next typegen`).
- `eslint .`: passed (0 errors, 0 warnings).
- Unit/component (`vitest run tests/unit`): **233/233 passed** (23 files), including canonical redirect,
  media width `w=1200`, revision review UI, OAuth, images, security and scheduled email tests.
- DB integration/RLS/revision (`vitest run tests/db` against isolated dev): **76/76 passed** in the verified
  clean run; retries during the launch session occasionally hit transient external dev-Supabase request
  timeouts (code unchanged; targeted phase2 rerun 10/10 passed).
- Migration safety check (`node scripts/check-migrations.mjs --base origin/main`): passed (36 files, 1 changed vs
  `origin/main`).
- Environment safety check (`node scripts/check-env.mjs`): passed for development/test/staging/production ops.
- Playwright E2E (26 tests, isolated dev, local test-env server): **26/26 passed** (navigation 4, phase1 14,
  phase2 3, ratings 4, revision 1) including public catalogue/licensing, auth, submissions, moderation,
  AI policy, discovery/watchlist, notifications/outbox, security headers, feedback/progress, responsive
  320–1920 checks, ratings, and production-like revision approval.
- Cloudflare builds/deploys: staging (`211d971f-...`, GitHub workflow from `main`, 19/19 smoke) and
  production (`b92a1bc4-...`) built and deployed successfully; production pre-cutover smoke, post-cutover
  smoke, route/header/asset/media probes passed. Post-merge staging workflow run `51742381201` passed
  typecheck/lint/unit/migrations/deploy/smoke. Production release workflow remains manual/owner-approved; its
  Cloudflare runtime env is now scoped to the build/deploy step so unit tests are not affected by deployment
  settings.
- Production read-only DB verification: migration history 36/36, counts intact, revision disclosure fields
  preserved, outbox all sent.
- OAuth production browser probes: Google and Discord buttons reach expected provider authorize URLs with
  production client/callback; cancellation callback safe. (Full interactive production sign-in/linking with an
  owner account is optional post-launch acceptance check for Discord; Google staging full sign-in already
  passed.)
- Staging smoke: 19/19 passed; local Workers scheduled email unit tests and production scheduled event tail
  verified.
- Visual parity/responsive checks passed earlier (15 viewport-route combinations, no overflow; staging and
  production backgrounds/typography matched); production `/support` now 200.

## 7. Monthly cost and budget

- Cloudflare Workers Paid plan: **$5/month** base; billing renews 24 Jan 2027. Current Workers spend $0.00
  usage beyond plan.
- Spending controls configured in Cloudflare dashboard: block usage at **$5.00 Workers spend** overage (base
  $5 + max $5 = **$10/month ceiling**) and email alert at $2.00 to `crazzycarter341@gmail.com`. Spending limits
  block overages rather than guaranteeing uninterrupted service.
- R2, paid Images add-on, paid monitoring, extra projects/services: **not enabled**. Shared caching uses
  Workers KV free-tier-friendly namespace; images use Workers Paid Images binding included allowance with
  passthrough fallback; browser cache 7 days + Workers Cache API for transforms.
- Measured/estimated usage assumptions and estimates (not official invoices):
  - 100 visitors/day → **$5.00/month** total (within included allowances).
  - 1,000 visitors/day → **$5.00/month** total.
  - 10,000 visitors/day → estimated **$5.00–$11.50/month** depending on uncached CPU/KV/Images overage; spending
    cap limits Workers overage to $5, but other free-tier quotas (Supabase/Resend/Images/KV reads) should be
    monitored.
- R2/DO remain off (R2 activation required owner card authorization; not approved). KV invalidation is
  eventually consistent (~bounded by 5 s in-isolate tag cache + Workers KV read cache); Response Store would
  require R2/DO approval.

## 8. Remaining operational follow-ups (not launch blockers)

1. **Soak/monitoring (owner):** monitor at least 24–72 h — Workers requests/CPU/errors/subrequests, KV
   reads/writes, Images transforms/quota/fallback, spend alerts, Supabase DB/egress/auth, Resend quota/bounces,
   DNS/TLS, search indexing. Keep Netlify enabled for at least one billing cycle as rollback.
2. **Optional live Discord/Google production account acceptance check** using an owner account (confirm
   sign-in and Account Settings link flows); provider configuration and redirects are verified.
3. **R2/Response Store decision:** approve/activate R2 if immediate cross-isolate invalidation is desired;
   otherwise keep KV caching.
4. **Netlify retirement:** only after soak and explicit owner approval; current Netlify scheduled function is
   already unable to authenticate (401) but still runs; deleting/disabling Netlify is not required now.
5. **Secret rotation:** rotate the scoped CI token and rotated cron secret on normal schedule or after soak;
   retain verified backups and DNS snapshot outside Git.
6. **Production workflow:** after PR merge, the GitHub staging workflow from `main` was verified (run
   `51742381201`, staging version `211d971f-...`, 19/19 smoke). Future production Worker releases use
   `cloudflare-production-release.yml` from `main` with owner environment approval and keep
   `enable_email_scheduler=true` unless intentionally disabling email.
7. **Soak cleanup:** temporary local scripts/logs under `.local/` are gitignored; never commit backup secrets,
   token files or verification outputs.

## 9. Rollback plan

- **Fast app/DNS rollback while keeping Cloudflare DNS:** remove/pause the two Worker routes
  (`indiesociety.online/*`, `www.indiesociety.online/*`) in the Cloudflare zone dashboard/API, or edit apex/www
  to proxied DNS-only Netlify targets. Existing proxied DNS fallback records already point at Netlify
  (`75.2.60.5` / `indie-society.netlify.app`); Netlify's published deploy `6b2d9420ebbc847f82b7d1` is still
  live and the site was not deleted/disabled. Verify `pnpm smoke:prod`.
- **Nameserver rollback:** restore the Porkbun nameservers from the pre-cutover snapshot
  (`.local/dns-snapshot-before-cutover.json`: `curitiba/fortaleza/maceio/salvador.ns.porkbun.com`) in Porkbun;
  original DNS records are retained in the snapshot and Porkbun zone if available.
- **Email rollback:** Netlify's scheduled function still has the pre-rotation `CRON_SECRET` and will work
  automatically if traffic rolls back to Netlify. In Cloudflare, redeploy with `EMAIL_SCHEDULER_ENABLED=false`
  (and optionally restore the old cron secret if needed for manual ` /api/cron/email` calls); outbox claiming is
  idempotent/locked, so no duplicate send occurs.
- **Worker rollback:** Cloudflare deployment history retains previous known-good versions
  (`72a18ef0-...`, `244eff95-...`); redeploy the previous commit through the guarded deploy script or protected
  workflow. KV/Images caches are safe to invalidate/cold-start; `/media` falls back to original images if
  transforms fail. Staging changes never affect production.
- **Database rollback:** the revision migration is additive/backward-compatible; prefer forward fix. Full
  restore requires owner approval, a fresh pre-restore backup and `docs/PRODUCTION_OPERATIONS.md` procedure; do
  not restore over production without approval.

## 10. Cutover checklist status

- [x] Explicit owner approval for cutover/release scope; owner confirmed Porkbun nameserver update and Cloudflare
  production migration approval was granted separately. Rollback authority: owner.
- [x] Owner blockers resolved: Discord client secret regenerated/configured; R2 declined/not enabled; YouTube
  production credentials copied into `.env.ops.local`; production Google OAuth client confirmed.
- [x] Scoped Cloudflare API token created; GitHub `cloudflare-staging`/`cloudflare-production` environments and
  secrets/variables populated; CI green on release commit (`Verify (no deployment)` passing).
- [x] Staging redeployed from latest build (`211d971f-...` via GitHub workflow from `main`, 60e13ab);
  `staging-smoke` 19/19.
- [x] Revision migration applied to production after verified backup and owner approval; disclosure fields
  validated and owner approved the pending revision via admin UI.
- [x] Pre-cutover production read-only smoke baseline recorded; DNS snapshot captured
  (`.local/dns-snapshot-before-cutover.json`).
- [x] Cloudflare zone added/active with imported DNS records (MX/SPF/DKIM/send preserved).
- [x] Worker routes/canonical redirect/TLS verified; Universal SSL active.
- [x] Production Supabase OAuth redirect URLs and Google/Discord providers configured (email/password unchanged).
- [x] Production Worker bindings/secrets verified; `APP_ENV=production`, canonical site URL, YouTube automatic
  uploads disabled.
- [x] Production Worker deployed; health/headers/media/routes verified before and after DNS cutover.
- [x] Scheduler handoff: CRON_SECRET rotated, Netlify old-secret requests observed 401, Cloudflare scheduled
  trigger observed `outcome=ok`.
- [x] Porkbun nameservers switched to Cloudflare; zone active; HTTPS/TLS certificate issued; production smoke and
  route probes passed on Cloudflare.
- [x] Post-cutover production verification passed (`prod-smoke`, headers/CSP/HSTS, `www`/HTTP redirects, robots,
  sitemap, media, KV keys, DB integrity, OAuth redirects).
- [ ] 24–72 h soak monitoring and owner sign-off.
- [ ] After soak/owner approval, retire or keep Netlify/rollback configuration and rotate temporary credentials as
  desired.

## 11. Production confirmation

**https://indiesociety.online is served by Cloudflare Workers (production Worker version
`b92a1bc4-ca41-486b-ac8f-df77bb92f787`), with DNS active on Cloudflare and Netlify retained live as fallback.**
Production smoke and read-only verification pass; production data/public content are preserved, the revision
bug is fixed and verified end-to-end, Google/Discord OAuth are configured and reachable, and the Cloudflare email
scheduler is live while the old Netlify scheduler is rejected (401). Remaining work is post-launch monitoring,
soak sign-off and optional owner-side retirement/rotation actions listed above.

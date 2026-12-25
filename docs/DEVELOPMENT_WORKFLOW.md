# Indie Society — Development Workflow

Last updated: 25 December 2026. This is the primary guide for working on Indie
Society safely without touching production. Production systems are `main` →
GitHub Actions (manual owner-approved Cloudflare release) → Cloudflare Worker
`indie-society` → Supabase project `npxhpftsogmnwakgfrkz`. The Netlify site and
its last production deploy remain available as rollback.

> **Golden rule:** local development, tests and previews use the isolated
> development Supabase project `uyjtemlieyigayejfjkh` (or local Supabase) and
> the local file email catcher. Production credentials live only in
> `.env.ops.local` (gitignored) and GitHub/Cloudflare (plus retained Netlify
> rollback) secrets.

## 1. Starting development

Prerequisites: Node.js 22+ (Node 26 works locally), pnpm 12.30.1. Docker/WSL are
optional (only needed for local Supabase containers; the isolated hosted dev
project is used instead by default).

On Windows PowerShell the `pnpm.ps1` shim may be blocked by execution policy;
use `pnpm.cmd` (all commands below work with `pnpm.cmd ...` too) or allow local
scripts for your user.

```powershell
pnpm env:check        # validates env file separation without printing secrets
pnpm db:push:dev      # apply pending migrations to isolated dev project (only)
pnpm db:seed          # reference genres/settings in dev only
$env:ALLOW_DEV_SEED="1"; pnpm seed:dev          # synthetic dev data (fictional)
$env:ALLOW_DEV_SEED="1"; pnpm seed:dev:curated  # optional open-licensed catalogue fixtures for E2E/layout
pnpm dev              # http://localhost:3000 (APP_ENV=development, isolated dev DB)
```

`pnpm dev` runs `next dev` with `.env.development.local` loaded authoritatively
by `scripts/run-with-env.mjs`. If an old `.env.local`, shell variable or env
file points at production, the app/config guard **fails fast** instead of
starting.

Environment files are gitignored (`.env*` except `.env.example`):

| File | Used by | Points at |
| --- | --- | --- |
| `.env.development.local` | `pnpm dev`, `build:local`, `preview:local` | dev Supabase, file email catcher `.local/mail` |
| `.env.test.local` | `pnpm test:db`, `pnpm test:e2e`, unit tests | dev Supabase (cleanup/guards), file email catcher `.local/mail-test` |
| `.env.staging.local` | `pnpm build:staging`, `preview:staging` | dev Supabase, email disabled, analytics disabled, noindex |
| `.env.ops.local` | explicit ops commands only (`db:push:prod`, `backup`, `admin:grant`, `email:worker --env production`) | production Supabase/Resend |
| `.env.local` | **not used / must not exist** | removed; original backed up in `.local/production.env.local.bak` |

To recreate env files on a new machine, copy variable names from `.env.example`.
Development/test Supabase URL/key/ref come from the isolated dev project
(Dashboard → Project Settings → API Keys); never put production keys in them.

Optional local Supabase stack (only after installing Docker Desktop + WSL):
`supabase start`, then use `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` and
the local anon/service keys in your development/test env files and run
`pnpm dlx supabase db reset` (local only). The guard accepts localhost URLs.

## 2. Testing changes

```powershell
pnpm typecheck
pnpm lint
pnpm test             # unit/component (no database mutations)
pnpm test:db          # database/RLS/outbox integration tests -> isolated dev project
pnpm verify:migrations
pnpm test:e2e         # builds with test env, starts guarded server :3000, runs Playwright -> isolated dev project
pnpm smoke:prod       # READ-ONLY production HTTP/health/robots/sitemap smoke (safe any time)
```

- Stop `pnpm dev` before `pnpm test:e2e` (it starts its own test-env server on
  port 3000; `E2E_BASE_URL` refuses production hosts).
- Unit tests need no database. `test:db` and E2E create synthetic users
  (`test_`/`e2e_`/`rate_e2e_` prefixes), exercise RLS/submissions/ratings, and
  clean up in teardown. They hard-refuse the production project ref and load
  `.env.test.local` only.
- **Emails:** in development/test/staging `readEmailDeliveryConfig` always
  returns `null`; Resend is production-only. The email outbox worker renders
  the real templates and writes captured messages to `EMAIL_CATCHER_DIR`
  (`.local/mail` / `.local/mail-test`). Run `pnpm email:worker` against
  `pnpm dev` to exercise `/api/cron/email`; inspect `.local/mail/*.json|.html`.
  No real recipient or Resend quota is used. Unit tests cover templates,
  reserved-domain blocking, quota deferral, retry/backoff and local sink; DB
  tests cover outbox trigger/RLS/state machine.
- **Synthetic dev accounts** (password `Dev-passw0rd!`):
  `dev.filmmaker@indiesociety.test`, `dev.seriesmaker@indiesociety.test`,
  `dev.member@indiesociety.test`, `dev.viewer@dev.indiesociety-mail.org`,
  `dev.moderator@indiesociety.test`, `dev.admin@indiesociety.test`. Seeded
  films: `[DEV SAMPLE] The Lamplighter's Almanac`, `[DEV SAMPLE] Harbour
  Signal`, pending/draft submissions and `[DEV SAMPLE] Night Ferry Tapes`
  series. Curated fixtures (Sintel, Tears of Steel, Big Buck Bunny, Spring,
  Elephants Dream, Travelling Light, The Day I Helped Save the World,
  Breakfast at the Bodega) are published in dev; Hands remains an unpublished
  draft. All content is synthetic or open-licensed fixture metadata/assets —
  never production user data.
- **Engagement checks:** log in as the synthetic member/filmmaker/moderator/
  admin to test submissions, moderation, ratings, watchlists, notifications,
  profile editing and admin pages. Nothing you do in dev can reach production.
- **Safe guards:** destructive test helpers (`cleanupTestUsers`,
  `cleanupOrphanTestUsers`, `createTestUser`) verify the Supabase client URL is
  the isolated project; `setAuthAutoconfirm` only works on the dev project;
  `seed:dev` requires `ALLOW_DEV_SEED=1` and refuses non-dev projects; `db:push`
  and `db:seed` default to development and refuse production.

## 3. Previewing changes (production-like build locally)

```powershell
pnpm build:local
pnpm preview:local          # http://localhost:3000 using dev DB, file emails
# or staging-mode local preview: noindex, analytics disabled, emails disabled
pnpm build:staging
pnpm preview:staging        # http://localhost:3100
```

These build with the real Next.js production build while keeping the guarded
dev/staging configuration. Remote Netlify deploy previews/staging hosting are
currently **not enabled** (Free plan: 300 credits/month, 15 credits per
production deploy; preview builds consume credits, and no separate staging
hosting was purchased). `netlify.toml` sets `APP_ENV=staging`,
`NEXT_PUBLIC_ANALYTICS_DISABLED=true` for preview contexts so that if previews
are enabled later with owner approval they cannot use production credentials
(the env guard would fail the build rather than connect to prod).
Staging mode adds `X-Robots-Tag: noindex, nofollow` and disallows crawling in
`robots.txt`, and first-party analytics is disabled.

## 4. Publishing an update (approval-controlled release)

Normal development never deploys production. After this workflow is merged:

1. Work locally (section 1), run checks (section 2), commit on a short-lived
   `feature/*` branch (never commit secrets or env files).
2. Push the branch and open a pull request to `main`. `CI checks`
   (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests, migration
   safety checks and an isolated test build. `main` branch protection requires
   a pull request and the `Verify (no deployment)` check; force-pushes/deletes
   are blocked.
3. Review and merge the PR. Merging to `main` runs CI only — **no deployment**.
4. To release, the owner explicitly approves: **Actions → “Cloudflare production release
   (manual approval)” → Run workflow**, branch `main`, type `RELEASE_CLOUDFLARE` in the
   confirmation input (and keep `enable_email_scheduler=true` to preserve the live
   production scheduler; set false only to intentionally disable it). The GitHub
   `cloudflare-production` environment is restricted to `main` and requires owner
   approval (`cenji341`); the deploy job waits for that approval before running.
5. The authoritative production path runs verification, then
   `node scripts/cloudflare-deploy.mjs production --confirm-production` with
   `APP_ENV=production` and the production Worker/KV/secrets, then production requests
   are served by Cloudflare Worker `indie-society` on `https://indiesociety.online`.
   Verify with `node scripts/prod-smoke.mjs --base https://indiesociety.online
   --wait-seconds 80 --require-environment` (health reports Cloudflare production,
   CSP/HSTS, noindex-absence, robots, sitemap, `www` redirect). A failed build never
   replaces the live deploy; the workflow is manual and approval-gated.
6. Do **not** enable Netlify automatic Git builds, deploy hooks or duplicate hosting
   pipelines. The Netlify deployment (`netlify.toml` / `deploy.yml`) is retained for
   rollback only; do not run it as the primary production path or delete the Netlify
   site without explicit owner approval.

### Database migrations (separate approval from app releases)

Prefer backward-compatible expand-and-contract changes. Never edit an applied
migration file; add a new timestamped file (checked by `pnpm verify:migrations`,
which rejects destructive DDL/DML in new migrations). Never run
`supabase db reset`, `TRUNCATE`, or seed scripts against production.

```powershell
# 1-3 locally: create migration, apply to dev, test on dev
pnpm db:push:dev
pnpm test:db
pnpm verify:migrations
# 4 compatibility: build/test the app against the migrated dev schema; keep old
# app compatible with the new schema (expand first, contract in a later release)
pnpm build:local
# 5 backup + verify production before the approved migration (read-only backup)
pnpm backup -- --out .local/backups/pre-release.enc
pnpm backup:verify -- --file .local/backups/pre-release.enc > .local/backups/pre-release.verify.json
# 6-7 approve and apply production migration (explicit owner command/env)
$env:PRODUCTION_MIGRATION_APPROVED="YES"
pnpm db:push:prod -- --confirm-production --backup-verified .local/backups/pre-release.verify.json
Remove-Item Env:PRODUCTION_MIGRATION_APPROVED
```

`db:push:prod` refuses to run without `--confirm-production`,
`PRODUCTION_MIGRATION_APPROVED=YES`, and a fresh (<24h) passing
backup-verification report for the production project. PR checks never apply
migrations to production. Consult `docs/PRODUCTION_OPERATIONS.md` for backup
workflow/restore details.

## 5. Rolling back

- **Application:** Netlify deploys are atomic; a failed build leaves the
  current production deploy live. To restore a previous successful deploy:
  Netlify → project `indie-society` → **Deploys**, find the last known-good
  production deploy, open its menu and choose **Publish deploy** (manual
  rollback/restore). Then verify `pnpm smoke:prod` and
  `GET https://indiesociety.online/api/health`. Netlify rollback is manual
  (not claimed to be automatic).
- **Database:** a Netlify rollback does **not** roll back Supabase migrations.
  That is why migrations must remain backward-compatible until the application
  rollback window has passed. If a destructive database recovery is truly
  required, it needs owner approval and follows the verified encrypted-backup
  restore procedure in `docs/PRODUCTION_OPERATIONS.md`; never restore over
  production without a fresh verified pre-restore backup.
- **Bad release detected:** do not re-run deploy; inspect `/api/health` and
  Netlify function logs, roll back the Netlify deploy if needed, and fix
  forward on a feature branch.

## 6. Environment configuration summary

| Variable / group | development | test | staging | production |
| --- | --- | --- | --- | --- |
| `APP_ENV` | `development` | `test` | `staging` | `production` (set in workflow; Netlify `CONTEXT=production` also resolves it) |
| `NEXT_PUBLIC_SUPABASE_URL` / publishable key | dev project `uyjtemlieyigayejfjkh` | dev project | dev project | production `npxhpftsogmnwakgfrkz` |
| `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | dev project keys | dev project keys | dev project (not used for mutations) | production secret (worker/actions) |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | `http://localhost:3000` | `http://localhost:3100` | `https://indiesociety.online` |
| `EMAIL_DELIVERY_MODE` / `EMAIL_CATCHER_DIR` | `file` / `.local/mail` | `file` / `.local/mail-test` | `disabled` | unset/`resend` (real Resend) |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` | empty (forbidden) | empty (forbidden) | empty (forbidden) | production Resend |
| `CRON_SECRET`, `FEEDBACK_RATE_LIMIT_SALT` | random local values | test-only values | staging-only values | production secrets |
| `NEXT_PUBLIC_ANALYTICS_DISABLED` | unset (localhost not tracked) | unset | `true` | unset/false |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` | dev-project-scoped PAT/ref | dev PAT/ref | dev PAT/ref | ops `.env.ops.local`/CI only; never Netlify runtime |
| YouTube integration | empty/disabled | empty/disabled | empty/disabled | production Google OAuth secrets, `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false` |

Production runtime env is configured as Cloudflare Worker bindings/secrets from
`.env.ops.local` and GitHub `cloudflare-production` environment secrets; the Netlify
project environment is retained only for rollback. Do not add ops/test variables there.

## 7. Cloudflare Workers development, staging and production (production live; Netlify retained for rollback)

Production has run on Cloudflare Workers since 25 December 2026: Worker `indie-society`
(version `b92a1bc4-ca41-486b-ac8f-df77bb92f787` at launch) serves
`https://indiesociety.online` with Cloudflare DNS nameservers active, Universal SSL active,
Worker routes for apex/www, canonical HTTPS apex redirects, production KV cache and the
Cloudflare cron email scheduler. The Netlify site (published deploy
`6b2d9420ebbc847f82b7d1`) and pre-cutover DNS snapshot remain available for rollback.
Changes to production still require explicit owner approval; normal development and
staging actions never deploy production.

| File | Used by | Notes |
| --- | --- | --- |
| `.env.staging-cloudflare.local` | `pnpm cf:deploy:staging`, `staging-cf` env profile | Gitignored; isolated dev Supabase, staging Worker name/site URL, staging KV namespace id, email disabled, analytics disabled/noindex |
| `.dev.vars` | local `vite preview` / workerd | Gitignored; dev-only secret bindings for local Workers preview (written locally, never committed) |
| `.local/cf-*-secrets.env` | generated temporarily by deploy script | Gitignored; written only for the `cf deploy --secrets-file` invocation and deleted afterward, never commit |

```powershell
# Local Workers runtime build + preview (uses .env.development.local; dev-only)
node scripts/run-with-env.mjs development -- node node_modules/vite/bin/vite.js build
node scripts/run-with-env.mjs development -- node node_modules/vite/bin/vite.js preview --port 4173

# Guarded isolated staging deploy (dev Supabase, disabled email/cron, noindex)
node scripts/cloudflare-deploy.mjs staging
pnpm smoke:staging

# Production Worker release (ONLY after owner approval; protected workflow preferred)
$env:PRODUCTION_RELEASE_APPROVED="YES"
node scripts/cloudflare-deploy.mjs production --confirm-production --enable-cron
Remove-Item Env:PRODUCTION_RELEASE_APPROVED
```

- Worker entry: `worker/index.ts` (vinext fetch handler + `/media` image handler + scheduled email hook).
- Config: `vite.config.ts` (vinext + KV data cache + images optimizer), `cloudflare.config.ts` (Worker
  bindings/secrets/cron trigger/KV/Images/assets). Types are generated under `.cloudflare/` (gitignored).
- Staging Worker: `indie-society-staging` at
  `https://indie-society-staging.crazzycarter341.workers.dev`; current version
  `211d971f-5866-4c54-9fb2-d071c0acc245` (deployed from `main` via GitHub workflow, smoke 19/19); smoke
  with `node scripts/staging-smoke.mjs`.
- Production Worker: `indie-society` serving `https://indiesociety.online` via Worker routes for apex/www
  (production `workers.dev` subdomain disabled); current launch version
  `b92a1bc4-ca41-486b-ac8f-df77bb92f787`.
- Production release workflow: `.github/workflows/cloudflare-production-release.yml`
  (manual dispatch on `main`, `RELEASE_CLOUDFLARE` confirmation, protected
  `cloudflare-production` environment requiring owner approval; deploys Worker only, never DNS/Netlify).
  Staging workflow: `.github/workflows/cloudflare-staging.yml` (manual dispatch from `main`).
  Both workflows run typecheck, ESLint, unit tests and migration safety checks before
  deploying; the deploy script verifies the built Worker name and deletes the temporary secrets file in
  `finally`. GitHub `cloudflare-staging`/`cloudflare-production` environments are configured with the
  required secrets/variables and a scoped Cloudflare API token.
- **Cloudflare CLI/API auth:** use the scoped API token in gitignored `.local/cf-api-token.txt`
  (`CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`) or the GitHub environment secret; never commit tokens.
  Temporary OAuth CLI login is not required for routine deploy via CI/script once the scoped token is set.
- **Rollback/cutover:** Google/Discord OAuth, production migration, cutover checklist and rollback procedure
  are documented in `docs/CLOUDFLARE_MIGRATION_READINESS.md` (sections 2, 3, 9, 10). Production hosting
  rollback can remove/pause Worker routes or restore Netlify DNS/nameservers from the pre-cutover snapshot
  without deleting the Netlify site.
- **Production cron:** Cloudflare cron trigger `*/5 * * * *` is enabled and verified
  (`EMAIL_SCHEDULER_ENABLED=true`). The Cloudflare `CRON_SECRET` was rotated during handoff; Netlify retains
  the old secret so its scheduled function receives 401 from Cloudflare and cannot claim outbox rows, while
  still providing scheduler rollback if traffic returns to Netlify. Future production workflow dispatches
  should keep `enable_email_scheduler=true` unless intentionally disabling email processing.
- **Production deployment files:** `docs/CLOUDFLARE_MIGRATION_READINESS.md` (status, test results, cost
  estimates, follow-ups, rollback), existing `docs/CLOUDFLARE_MIGRATION_ASSESSMENT.md` (prototype
  assessment), and `docs/DEVELOPMENT_WORKFLOW.md` (this guide). R2/Response Store was evaluated but requires
  R2 activation (owner approval); current shared cache uses Workers KV.

## 8. Statement on remaining constraints

- Remote staging uses the isolated Cloudflare staging Worker (dev Supabase, email disabled, noindex);
  Netlify preview builds are not enabled (avoid Netlify credit spend/second site). Local staging mode and the
  hosted dev project remain available for safe testing.
- Image/video external services: curated films embed YouTube/Vimeo per existing
  production rules; dev fixtures use placeholder images and safe sample links.
- If Docker/WSL are installed later, local Supabase CLI can replace the hosted
  dev project for development/tests; current hosted dev project remains the
  isolated fallback.

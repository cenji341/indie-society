# Indie Society — Production Operations Guide

Last updated: 24 December 2026

## 1. Production topology

| Component | Value |
| --- | --- |
| Canonical URL | `https://indiesociety.online` |
| www redirect | `https://www.indiesociety.online` → 301 → canonical (path/query preserved) |
| Hosting | Netlify project `indie-society` (site id `3fad2a3e-a991-4bae-851d-cee4324fbf90`), Free plan |
| Default Netlify URL | `https://indie-society.netlify.app` |
| Source repo | `https://github.com/cenji341/indie-society` (`main`, public) |
| CI/CD | GitHub Actions `.github/workflows/deploy.yml` (typecheck, lint, unit tests, Netlify build+prod deploy on push to `main`) |
| DNS | Porkbun DNS: `A @ 75.2.60.5`, `CNAME www indie-society.netlify.app` (TTL 600) |
| TLS | Netlify-managed Let's Encrypt certificate; `force_ssl=true`; HTTPS redirect verified |
| Database/Auth/Storage | Supabase project `npxhpftsogmnwakgfrkz` (`indie-society`, us-west-2, PostgreSQL 17.12) |
| Domain registrar | Porkbun (`indiesociety.online`, expires 2027-12-23) |
| Vercel | Account/team exists ("Indie Society", Hobby) but **no deployment** — blocked on email identity verification; do not create duplicate deployments without owner decision |

### Netlify Free plan constraints (cost control)

- Free plan, no payment method, no recurring charges; **commercial use allowed**.
- 300 credits/month: production deploy = 15 credits, bandwidth = 20 credits/GB, web requests = 2 credits/10k; also listed limits ~100 GB bandwidth, 125k function invocations, 1M edge invocations, 10 GB storage.
- Exceeding credits **pauses all sites on the account until the next billing cycle** (not just overage billing). Monitor Netlify Usage & billing; avoid unnecessary deploys (each push to `main` triggers a production deploy consuming 15 credits).
- New projects are private by default (`sso_login`/`account_sso_login`); this site was explicitly made public and verified with anonymous requests. If site settings are ever reset, re-check visitor access.
- Free plan injects `/.netlify/scripts/hud?variant=public` (badge/HUD). Our CSP blocks it; this causes console CSP messages for Netlify's injected script only. Removing the Netlify badge requires a paid plan (not purchased).

## 2. Environment variables

Set in Netlify → Project configuration → Environment variables (production context) and, for build-time public values / deploy token, GitHub Actions secrets.

### Required production

- `NEXT_PUBLIC_SUPABASE_URL` — public Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — public publishable key (`sb_publishable_…`).
- `NEXT_PUBLIC_SITE_URL` — `https://indiesociety.online` (canonical metadata/auth/email links).
- `NEXT_PUBLIC_DISCORD_INVITE_URL` — verified Discord invite.
- `SUPABASE_SECRET_KEY` — **server-only secret** (`sb_secret_…`); used by feedback intake and email worker. Never expose or prefix `NEXT_PUBLIC_`.
- `CRON_SECRET` — **server-only secret** for `/api/cron/email` Bearer auth.
- `FEEDBACK_RATE_LIMIT_SALT` — **server-only secret** 32+ byte hex salt for feedback IP hashing.
- `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` — server-only Google Cloud OAuth client `Indie Society Production` credentials (redirect URI `https://indiesociety.online/admin/youtube/oauth/callback`).
- `YOUTUBE_TOKEN_ENCRYPTION_KEY` — server-only 64-hex-char AES-256-GCM key encrypting official channel OAuth tokens at rest in server-only `youtube_oauth_credentials`.
- `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED` — server-side feature flag; **keep `false` for launch** (manual YouTube Studio workflow default). Set `true` only after Google OAuth verification and any required YouTube API compliance audit are approved; manual workflow remains available.
- `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` — transactional email via Resend + Netlify scheduled `email-worker`; Supabase Auth custom SMTP uses the verified Resend domain. Verified in prior ops hardening (see docs/EMAIL_SETUP.md).

### Optional / not yet configured

- `NEXT_PUBLIC_CONTACT_EMAIL` — monitored contact forwarding configured (`contact@indiesociety.online` → owner inbox); update if inbox changes.
- `NEXT_PUBLIC_SOCIAL_INSTAGRAM`, `NEXT_PUBLIC_SOCIAL_YOUTUBE`, `NEXT_PUBLIC_SOCIAL_VIMEO`.
- Email/SMTP credentials for Supabase Auth are configured in Supabase Dashboard, not app env.

Do **not** put in Netlify/production runtime: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_SERVICE_ROLE_KEY` (local tooling/tests), `E2E_*`.

### GitHub Actions secrets

`NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Workflow sets `NEXT_PUBLIC_SITE_URL` and Discord invite inline. Rotate Netlify token via Netlify user settings if compromised and update the GitHub secret.

## 3. Deployment procedure

> **Updated 24 Dec 2026 (branch/PR + manual approval release workflow):** see
> `docs/DEVELOPMENT_WORKFLOW.md` for the authoritative current procedure.
> Pushing/merging to `main` runs CI only. Production deployment is the manual
> GitHub Actions workflow **“Production release (manual approval)”** from
> `main` with input `RELEASE` and approval on the protected GitHub
> `production` environment. The workflow deploys with `APP_ENV=production` and
> runs `scripts/prod-smoke.mjs` afterwards. **This change takes effect only
> after the owner reviews and merges the prepared PR**; until then the old
> push-to-main workflow remains on `main` and must not be used casually.

### Normal (CI — legacy description until the PR is merged)

1. Make changes, run locally with the isolated dev project: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:db`, `pnpm build:local`.
2. Apply any new migration to isolated dev only: `pnpm db:push:dev` (additive; skips applied versions). Production migrations are separate, require a verified fresh backup + `PRODUCTION_MIGRATION_APPROVED=YES` + `--confirm-production` (see development workflow).
3. Commit to a `feature/*` branch, open a PR, let CI verify, review, merge to `main`.
4. Owner approves production release: Actions → “Production release (manual approval)” → Run workflow on `main` with `RELEASE`; approve the `production` environment gate. It runs verification + `netlify deploy --build --prod` with `APP_ENV=production`, then health/smoke verification.
5. Verify anonymous: `pnpm smoke:prod` (also run automatically post-deploy) and `/api/health` (`environment: production`).
6. Never enable Netlify Git auto-builds/deploy hooks alongside this path — GitHub Actions is the single production path.

### Rollback

- Netlify deploys are atomic. A failed build does not replace the live deploy.
- To restore the previous successful release: Netlify → project `indie-society` → Deploys → select the last known-good production deploy → **Publish deploy** (manual rollback). Then verify `pnpm smoke:prod`.
- Rollback is manual and does **not** revert Supabase migrations; therefore migrations must remain backward-compatible (expand-and-contract) until the app rollback window has passed. A failed health check fails the release workflow and must be investigated/rolled back manually — automatic rollback is not claimed.

### Manual (only if CI unavailable)

Local Windows Netlify CLI build fails at plugin symlink copy (`EPERM`) without Developer Mode/admin symlink privileges; use GitHub Actions (Linux) instead. If run on Linux/macOS/WSL: `NETLIFY_SITE_ID=… NETLIFY_AUTH_TOKEN=… NEXT_PUBLIC_SITE_URL=https://indiesociety.online pnpm dlx --package=netlify-cli netlify deploy --build --prod`.

### Database migrations

- Files: `supabase/migrations/*.sql`, applied in filename order via `pnpm db:push`.
- Uses `SUPABASE_ACCESS_TOKEN` + `SUPABASE_PROJECT_REF` from `.env.local` / `.local/supabase_pat.txt`.
- Applied migrations are recorded in `supabase_migrations.schema_migrations`.
- Migrations are additive; never run `supabase db reset` against production. Back up first once backup procedure exists.
- Latest applied set includes baseline 13 + engagement/beta/ops migrations (`130000`–`130500`) + Phase 2.0 migrations `20261224010000`–`20261224011000` + ratings/viewers/manual-YouTube preparation (`20261224020000`–`20261224040000`) + resource-reliability hardening `20261224130000_resource_reliability_hardening.sql`. Never reset production; migrations are additive and existing data/films are preserved. The pre-hardening encrypted backup `.local/backups/pre-efficiency-hardening.enc` (also archived by the backup workflow) was verified with isolated restore before applying the migration.
- Resource safeguards, caching/auth isolation, email quota rules and monitoring thresholds are documented in `docs/RESOURCE_RELIABILITY.md`.

## 4. DNS / TLS operations

- Porkbun DNS records: `A @ → 75.2.60.5`, `CNAME www → indie-society.netlify.app`. Do not delete; preserve any future MX/TXT email records if added.
- Netlify custom domain settings: `custom_domain=indiesociety.online`, `domain_aliases=["www.indiesociety.online"]`, `force_ssl=true`, `ssl=true`.
- If certificate ever shows provisioning error: Netlify → Project configuration → Domain management → "Verify DNS configuration" to re-trigger Let's Encrypt; or API `POST /api/v1/sites/{site_id}/ssl`.
- Verify DNS via DoH or `Resolve-DnsName`; verify redirects with `curl -I https://www.indiesociety.online/foo?x=1` (expect 301 to apex preserving path/query).

## 5. Supabase Auth URLs and email

- Supabase Dashboard → Authentication → URL Configuration: Site URL `https://indiesociety.online`; redirect allow list path-scoped entries for apex/www `/auth/callback**`, `/reset-password`, `/verify-email` plus localhost dev entries (managed via Management API on 24 Dec 2026).
- `mailer_autoconfirm=false`; minimum password length 8.
- **Custom SMTP is required for real verification/reset delivery** (Supabase built-in SMTP is rate-limited to a few messages/hour and not verified). Configure Resend SMTP (`smtp.resend.com`, port 465/587, username `resend`, API key as password, verified sender domain) or another SMTP provider, test signup verification + password reset to a real inbox, and update templates/branding as needed.
- Transactional app notifications: outbox + worker code exist; configure `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` and a scheduler for `/api/cron/email` (`Authorization: Bearer <CRON_SECRET>`). `vercel.json` cron does **not** run on Netlify; use an external scheduler (e.g., cron-job.org/GitHub Action schedule) every 5–15 minutes or a Netlify scheduled function. Do not claim email delivery until a real inbox test passes.

## 6. Monitoring, analytics and error logs

- Health: `GET /api/health` returns coarse status only (app, database, email delivery state, site URL configured_https, email provider/worker auth configured). It returns 503 when the database is unavailable or email delivery is degraded/backlogged (failed rows, stale locks, or queued backlog older than 30 minutes exceeding 20 rows). Set an uptime monitor to alert on non-200/`status != ok`; detailed failures are in `/admin/emails`, never in the public health payload.
- Resource monitoring: monitor Resend daily usage/quota and domain status, Supabase database/API metrics/Disk IO, and Netlify Usage & Billing credits. Netlify Free production deploys cost 15 credits each — batch changes and avoid docs-only pushes/deploys. Outbox daily guardrail defaults to 75 sends (hard ceiling 90) to reserve at least 10 Resend sends/day for Supabase Auth verification/reset emails.
- Server errors: `instrumentation.ts` `onRequestError` logs redacted structured JSON (`server_request_error`) to Netlify function/runtime logs. Client error boundaries POST sanitised fields to `/api/client-errors` → `client_error` log lines. No third-party monitoring SaaS; view logs in Netlify → Project → Logs (functions/runtime). Logs redact keys/tokens/emails/private notes and omit stacks/cookies.
- Analytics: first-party cookieless events in `platform_events`, admin view `/admin/analytics`. No IP/user ids/raw search text/cookies. To shorten retention, periodically delete old rows (e.g., `delete from public.platform_events where created_at < now() - interval '13 months';`) via Supabase SQL/service role.
- Feedback/takedown queue: `/admin/feedback` (staff); member reports `/admin/reports`; deletion requests `/admin/users`.
- Series/moderation/evidence: `/admin/series`, `/admin/authorizations`, `/admin/youtube` (staff). YouTube dashboard shows connection health (last token refresh, last API request, current error, upload/publication capability) and manual upload records; automatic upload controls are hidden unless `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=true`. OAuth tokens are encrypted in server-only `youtube_oauth_credentials` and never displayed/logged. Do not claim Google verification complete until Google approves; Google may restrict uploads/publication pending verification/API audit. Manual YouTube Studio workflow is the launch default.

## 7. Backups and recovery

**Current status:** Supabase provider PITR remains off and provider backups empty (Enterprise plan not purchased). A manual/CI encrypted backup routine is implemented in `.github/workflows/backup.yml` (weekly Sunday 03:17 UTC and `workflow_dispatch`): it creates an AES-256-GCM encrypted logical backup (database data, auth user metadata, storage buckets/objects, schema migrations), verifies it locally, uploads it to the private repository `cenji341/indie-society-backups` as a release, and prunes releases older than 90 days. The backup release `backup-20261224T010236Z` was verified; before the 24 Dec resource-reliability migration a fresh encrypted backup `.local/backups/pre-efficiency-hardening.enc` was created and verified (38 tables, 1,294 rows, 34 schema migrations, 5 auth users, 70 storage objects / 20.18 MB; isolated restore into a temporary schema restored 40 tables/1,304 rows with 0 checksum mismatches). Backup secrets are stored in GitHub Actions secrets only; never commit `BACKUP_ENCRYPTION_KEY` or backup files. Before risky schema migrations, trigger a fresh backup manually and verify it. Provider PITR remains an optional paid upgrade requiring owner approval.

Restore outline and verification: use `scripts/verify-backup.mjs` for integrity checks and restore into an isolated schema/project before changing production; never restore over production without a verified pre-restore backup.

Recovery outline:

- **App**: revert the bad commit or re-run the last known-good GitHub Actions deployment; Netlify Deploys page can also promote a previous deploy. Env changes require redeploy.
- **Database**: restore latest verified backup/dump into current or fresh Supabase project; apply migrations; restore Storage; update env keys; verify RLS/health.
- **Email**: outbox rows durable; failed rows visible/requeueable at `/admin/emails`; quota/429 responses defer automatically without consuming retries; reserved test domains never send. Pause scheduler if provider/DNS broken. Check `/api/health` `checks.email_delivery` before/after changes.
- **Secrets**: rotate at provider, update Netlify env + GitHub secrets + local `.env.local`, redeploy, revoke old keys, review audit logs (`/admin/audit`).
- **Domain/host**: DNS/TLS values above; Netlify project id; if Netlify account compromised, rotate Netlify token, disable deploy hook, review deploy history/audit.

## 8. Incident response quick checklist

1. Contain: rotate compromised keys/tokens (Supabase secret, Resend, Netlify/GitHub), pause cron/scheduler if abused, unpublish disputed content via admin.
2. Preserve evidence: do not delete audit/report/feedback records; export logs.
3. Assess: admin audit log, reports/feedback, profiles/roles, published films, storage objects.
4. Recover from backups/previous deploy; invalidate sessions if auth compromised.
5. Notify affected users/authorities per applicable law (owner/legal).
6. Post-incident: document cause, rotate other shared secrets, add regression tests.

## 9. Known production limits / owner actions

1. Complete Vercel email identity verification only if deciding to migrate; current production is Netlify Free. Do not run two public deployments simultaneously.
2. Custom SMTP (Resend verified domain) and Netlify scheduled `email-worker` (every 5 minutes) are configured and verified; contact forwarding `contact@indiesociety.online` → owner inbox is configured. Monitor delivery failures at `/admin/emails` and Resend.
3. Encrypted weekly backups to private repo `cenji341/indie-society-backups` with verified restore drill; provider PITR remains off unless paid upgrade approved.
4. **Legal review required:** qualified attorney review of the YouTube Distribution Agreement (`/youtube-distribution-agreement`), Privacy Policy, Terms and Submission Guidelines before actual third-party YouTube distribution. Operator legal entity/contact details still need finalisation.
5. **Google/YouTube owner actions:** Google OAuth app is External and In production with sensitive scopes `youtube` and `youtube.upload`; verification is NOT complete until Google approves. Branding verification previously failed because `https://indiesociety.online` is not registered to the `indiesocietyapp@gmail.com` account: verify home-page ownership in Google Search Console (DNS TXT at Porkbun or Search Console HTML file), wait 24 hours, then retry branding verification; Data Access verification is disabled until branding is verified and published. Owner approval received to proceed; demo video/justifications must accurately reflect deployed app and only be submitted when complete. Owner/admin must complete Google consent/channel selection for the official Indie Society brand channel at `/admin/youtube`. Do not bypass API restrictions. Manual upload workflow is default; keep `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false` until verification and any API compliance audit are approved.
6. Monitor Netlify Free credits (300/month; deploy=15) and bandwidth; upgrade/host migration requires owner approval/cost. On 24 Dec 2026, 13 production deploys accounted for ~195 of the ~217.6 credits used; runtime bandwidth/web requests were a small share. Keep future changes batched into fewer deployments.
7. Monitor Supabase Free Disk IO: 24 Dec peaks coincided with automated/QA auth and API traffic; anonymous public auth calls and uncached catalog reads have been removed and analytics batched. Avoid load tests with signup/auth mutations against production; use isolated projects for mutation load.
8. Firefox/Safari browser QA not performed (Chromium/Playwright only where installed).
9. No paid malware scanning/CAPTCHA/WAF; monitor feedback/logs.
10. **Resolved in the local isolation PR (pending owner approval/merge):** isolated dev Supabase project `uyjtemlieyigayejfjkh` exists; dev/test/E2E/staging use it with hard production-ref guards, local file email catcher, separated gitignored env files, branch protection/CI workflow and manual approval production release; remote Netlify previews remain disabled pending owner credit/hosting approval. See `docs/DEVELOPMENT_WORKFLOW.md`.

## 10. Useful commands

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:db        # hosted Supabase integration tests; cleans up test data (audit rows may need owner maintenance purge)
pnpm build
pnpm test:e2e       # requires production server on :3000
pnpm db:push
pnpm admin:grant --email <owner-email>
pnpm email:worker
```

Production smoke scripts used during release (gitignored): `.local/prod-smoke-http.mjs`, `.local/prod-browser-smoke.mjs`.

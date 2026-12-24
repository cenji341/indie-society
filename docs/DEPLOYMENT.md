# Indie Society — Deployment Guide (Netlify production + Vercel reference)

> **Current workflow (24 Dec 2026):** the authoritative development/testing,
> staging, approval-only release and rollback guide is
> [DEVELOPMENT_WORKFLOW.md](DEVELOPMENT_WORKFLOW.md). `.env.local`,
> `pnpm db:push` against production and push-to-main deploys below are legacy;
> use isolated env files, `pnpm db:push:dev`, PR + CI and the manual approval
> GitHub Actions release.

> **Current production status (24 December 2026):** **deployed and live at https://indiesociety.online** on **Netlify Free** (project `indie-society`, site id `3fad2a3e-a991-4bae-851d-cee4324fbf90`), with GitHub Actions CI/CD from `https://github.com/cenji341/indie-society` (`main`), Porkbun DNS `A @ 75.2.60.5` + `CNAME www indie-society.netlify.app`, Let's Encrypt TLS + forced HTTPS, canonical www→apex 301, and Supabase Auth Site URL/redirect allow list updated. Resend custom SMTP/auth emails, Netlify scheduled `email-worker` (5 min), contact forwarding, encrypted weekly backups to private repo with verified restore, and API rate limiting are configured. Phase 2.0 adds series/episodes, mandatory per-work YouTube distribution authorization evidence, and manual-first YouTube Studio distribution (automatic API uploads preserved behind `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED=false`). The authoritative runbook is [PRODUCTION_OPERATIONS.md](PRODUCTION_OPERATIONS.md), Phase 2.0 details are in [PHASE_2_0_YOUTUBE.md](PHASE_2_0_YOUTUBE.md), and verification status is [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md).
>
> **Vercel status:** a Vercel account/team ("Indie Society", Hobby) exists, but publishing (CLI login/token creation, GitHub App import, folder deploy) is blocked by Vercel email identity verification sent to `crazzycarter341@gmail.com`. No Vercel deployment exists; do not create a duplicate deployment without owner decision. The Vercel reference steps below remain for a future migration only.
>
> **Supabase production status:** project `npxhpftsogmnwakgfrkz`; 30 migrations applied through Phase 2.0 (`20261224010000`–`20261224011000` latest), additive only; 8 curated films published, Hands private draft, admin `cenji`. Resend/SMTP/scheduled email worker/contact forwarding/encrypted backups verified. Remaining owner/legal blockers: qualified legal review of YouTube Distribution Agreement and policies, Google OAuth verification completion + official channel consent/connection, and operator legal-entity/contact review. Detailed runbook: [PHASE_2_0_YOUTUBE.md](PHASE_2_0_YOUTUBE.md).

## Legacy Vercel reference checklist (not the active deployment)

## 1. Supabase production project

1. Use the production Supabase project (currently `indie-society`, ref `npxhpftsogmnwakgfrkz`, region `us-west-2`, PostgreSQL 17.12) or create a new one. Note:
   - **Project URL** and **Publishable key** (`sb_publishable_…`) — public.
   - A **server-only secret key** (`sb_secret_…`, preferred) for the transactional email worker, and the legacy `service_role` key for local scripts/tests only if needed.
2. **Apply migrations in order** (`supabase/migrations/`, 11 migrations including `20261223100000_email_outbox.sql` and `20261223110000_curated_open_films.sql`):
   ```bash
   # Option A — Supabase CLI
   supabase login
   supabase link --project-ref <PROJECT_REF>
   supabase db push

   # Option B — Management API token (local tooling)
   # .env.local: SUPABASE_ACCESS_TOKEN=sbp_...  SUPABASE_PROJECT_REF=<ref>
   pnpm db:push
   ```
   `pnpm db:push` records applied migrations in `supabase_migrations.schema_migrations` and skips already-applied files.
3. **Seed reference data** (10 genres + empty `featured_filmmaker` setting; no films/users):
   ```bash
   pnpm db:seed
   ```
   Never run `pnpm seed:dev` against production — it refuses non-local URLs by design. Do not seed fake public films.
   - **Prepared curated films:** the linked hosted project already contains five private curated drafts (`Sintel`, `Tears of Steel`, `Big Buck Bunny`, `Spring`, `Elephants Dream`) with private poster/stills in `submission-media/curated/...`. To recreate them in another project from the checked-in verified metadata/assets, use `node scripts/prepare-curated-films.mjs` (requires the processed assets in `.local/curated-processed`; does not publish). Publication must be done by a real administrator through `/admin/curated` after human review. See `docs/CURATED_OPEN_FILMS.md`.
4. **Storage buckets** (created by `20261223090300_storage.sql`): `avatars` public, `submission-media` **private**, `film-posters` public, `film-stills` public, with MIME/size limits and storage RLS. Verify in Dashboard → Storage that `submission-media` is not public.
5. **Authentication settings** (Dashboard → Authentication):
   - URL Configuration → **Site URL**: `https://your-domain.com`
   - **Redirect URLs**: `https://your-domain.com/**` (keep `http://localhost:3000/**` only if local dev uses this project).
   - Email provider: Confirm email enabled (`mailer_autoconfirm=false` in production); password minimum length 8+.
   - **Custom SMTP**: required for real users (built-in SMTP is limited to ~2 messages/hour). Follow `docs/EMAIL_SETUP.md` §5 (Resend SMTP: `smtp.resend.com`, port 465/587, username `resend`, API key as password, sender on verified domain).
   - Check the confirmation/reset email templates mention Indie Society and link to `/verify-email` / `/reset-password` if desired.
6. **Transactional email worker**:
   - Create Resend account → verify domain (SPF/DKIM/DMARC) → create sending API key.
   - Set `RESEND_API_KEY`, `EMAIL_FROM`, optional `EMAIL_REPLY_TO`, and `CRON_SECRET` (32+ random bytes).
   - Set a server-only `SUPABASE_SECRET_KEY` (rotated replacement `indie_society_server` locally) or legacy `SUPABASE_SERVICE_ROLE_KEY` so the worker can call service-role outbox RPCs.
   - Schedule `/api/cron/email` (Vercel cron in `vercel.json` every 5 min, or external scheduler). See `docs/EMAIL_SETUP.md` for exact verification steps. **Do not claim email delivery until a real inbox test passes.**
7. **Backups**: Management API currently reports `walg_enabled=true`, `pitr_enabled=false`, `backups=[]`; backup schedule endpoint requires an Enterprise organization plan. Establish provider backups/PITR or a documented encrypted `pg_dump` routine and test a restore before launch. See `docs/SECURITY_CHECKLIST.md` §4.
8. **Administrator bootstrap**: after deployment, the owner signs up, verifies email, then runs locally `pnpm admin:grant --email you@example.com` against the production project (see `docs/ADMIN_SETUP.md`). No admin is seeded and admin is never auto-granted.

## 2. Environment variables

### Vercel (Production / Preview as appropriate)

| Variable | Required? | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | `sb_publishable_…`; safe with RLS |
| `NEXT_PUBLIC_SITE_URL` | Yes | Canonical **HTTPS** origin, e.g. `https://indiesociety.example`; used for metadata, sitemap, auth redirects and email links |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Owner | Real monitored operator email for `/contact`; blank shows honest notice |
| `NEXT_PUBLIC_SOCIAL_INSTAGRAM` / `_YOUTUBE` / `_VIMEO` | Optional | Real HTTPS profiles only; blank values are not rendered |
| `NEXT_PUBLIC_DISCORD_INVITE_URL` | Optional | Verified Discord invite; defaults to owner-supplied `https://discord.gg/qPZKWvzjXE`; only allow-listed Discord HTTPS invite URLs render |
| `SUPABASE_SECRET_KEY` | Yes for email worker | Server-only secret key (`sb_secret_…`); never expose to browser or prefix `NEXT_PUBLIC_` |
| `SUPABASE_SERVICE_ROLE_KEY` | Alternative | Legacy service_role JWT accepted by worker fallback; scripts/tests use it locally |
| `RESEND_API_KEY` | Yes for email | Server-only Resend sending key |
| `EMAIL_FROM` | Yes for email | Verified sender, e.g. `Indie Society <notifications@your-domain.com>` |
| `EMAIL_REPLY_TO` | Optional | Monitored reply address |
| `CRON_SECRET` | Yes for worker | Long random secret; scheduler sends it as Bearer token |
| `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET` | Phase 2.0 | Server-only Google OAuth Web client credentials; redirect URI `https://indiesociety.online/admin/youtube/oauth/callback` |
| `YOUTUBE_TOKEN_ENCRYPTION_KEY` | Phase 2.0 | 64 hex chars AES-256-GCM key for server-only YouTube OAuth token storage |
| `YOUTUBE_AUTOMATIC_UPLOADS_ENABLED` | Phase 2.0 | Keep `false` for manual-first launch; set `true` only after Google verification/API audit approval |

**Do not add** `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` or `E2E_*` to production Vercel env. `SUPABASE_ACCESS_TOKEN` is a Management API personal token for local tooling only. Never prefix server secrets with `NEXT_PUBLIC_`.

## 3. Vercel setup

1. Import the repository into Vercel (Framework preset: **Next.js**, Node.js **22 LTS**, install `pnpm install --frozen-lockfile`, build `pnpm build`). Owner approval is required before creating the remote/import.
2. Add the environment variables in Section 2 for Production (and Preview if using).
3. `vercel.json` defines a cron for `/api/cron/email` every 5 minutes (`*/5 * * * *`). Vercel Cron sends `Authorization: Bearer $CRON_SECRET` when `CRON_SECRET` is configured. **Check your Vercel plan limits first**: if the plan restricts sub-daily cron frequency, either adjust the schedule in `vercel.json` or disable Vercel cron and call `/api/cron/email` from an external scheduler with the same Bearer header. The endpoint rejects unauthenticated requests (401) and returns 503 if `CRON_SECRET` or email provider config is absent.
4. Connect the custom domain and configure DNS at the registrar. Set `NEXT_PUBLIC_SITE_URL` to the final `https://` origin and update Supabase Auth Site URL/Redirect URLs to match. If Resend sends from the same domain, ensure its DNS records remain verified.
5. Security headers/CSP are emitted by `proxy.ts` (per-request nonce) and `next.config.ts`; no extra Vercel header config is required. HSTS is only sent on HTTPS requests. No `X-Powered-By`.
6. Redeploy after env/domain changes.

## 4. Production verification after deployment

- `GET https://your-domain/api/health` → `200` with `checks.database=ok`, `site_url=configured_https`, `email_provider=configured`, `email_worker_auth=configured`; confirm no secret values in the body.
- `GET /` → CSP header contains a nonce, `strict-dynamic`, `frame-ancestors 'none'`; `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`; `X-Powered-By` absent; HTTPS response includes HSTS.
- Signup/login/email verification/password reset with a real inbox (requires custom SMTP); redirect targets stay on the canonical domain.
- Filmmaker onboarding → draft submission → uploads → submit → moderator request changes → resubmit → approve → publish → public catalogue/film page/player/watchlist/report; No AI declaration unchecked by default and enforced.
- Admin `/admin/emails` shows queued/sent rows with masked recipients; trigger a real notification and verify the actual email arrives (see `docs/EMAIL_SETUP.md` §8).
- `GET/POST https://your-domain/api/cron/email` without Authorization → `401`; with wrong secret → `401`; with correct secret → `200` summary (or `503` if intentionally unconfigured during staging).
- `GET /sitemap.xml` includes static routes and only real published film/filmmaker URLs; zero-film state has no film URLs; `/robots.txt` disallows private routes; unpublished/unknown film slug returns HTTP 404.
- Run the app's E2E smoke or a manual responsive check at 320/375/390/430/768/1024/1440/1920 px on the deployed domain.

## 5. Rollback & recovery

- **Application**: redeploy the last known-good commit in Vercel (or promote the previous deployment). Env var changes require a redeploy.
- **Database**: migrations are additive; take a backup/snapshot before future schema changes. Restore via provider backup/PITR if enabled, or the manual dump procedure. Audit logs are append-only by design.
- **Email**: if delivery is failing, pause the scheduler, inspect `/admin/emails` failed rows, fix provider/DNS/credentials, then use Requeue; queued rows are safe to leave pending. Never bypass `/api/cron/email` authentication.
- **Secret compromise**: rotate provider/Supabase keys immediately, update env, redeploy, revoke old keys and review audit logs (`docs/SECURITY_CHECKLIST.md` §5).

## 6. What has not been done

- No remote repository created, no push, no Vercel deployment, no domain/DNS change.
- No Resend/SMTP credentials configured; no outbound email delivered or verified.
- No production admin account exists; hosted DB contains reference genres/settings only.
- No automated backups/PITR verified; backup schedule requires Enterprise or manual routine.

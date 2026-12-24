# Indie Society — Infrastructure Audit (before isolation work)

Date: 24 December 2026. Audit was read-only: no E2E tests, database mutations,
deployments or production setting changes were run.

## Verified live baseline

- Production website `https://indiesociety.online` returned HTTP 200.
- `GET https://indiesociety.online/api/health` returned `status: ok` with
  `database: ok`, `email_delivery: ok`, `site_url: configured_https`,
  `email_provider: configured`, `email_worker_auth: configured`.
- Supabase project `npxhpftsogmnwakgfrkz` (`indie-society`, us-west-2, Free plan)
  was `ACTIVE_HEALTHY`. Dashboard usage snapshot: 1 project in the Free org,
  database 40/500 MB, egress 0.56/5 GB, 864/50,000 MAU.
- GitHub repository `cenji341/indie-society` was public with default branch
  `main`; no rulesets, no branch protection on `main`, and neither secret
  scanning nor push protection enabled.
- Netlify site `indie-society` (`3fad2a3e-a991-4bae-851d-cee4324fbf90`) is on
  the Free plan (300 credits/month). Site build settings were empty — there is
  no Netlify Git connection; production deployment is driven by GitHub Actions
  `netlify deploy --build --prod`. Local documentation records 13 deploys on
  24 Dec consuming ~195 credits (15 credits per production deploy; preview
  builds would also consume credits).
- Git branches: only `main`; latest commit `b7f9121`.

## Risks found

| # | Risk | Evidence | Severity |
| --- | --- | --- | --- |
| 1 | `next dev`, DB tests and E2E all used production Supabase | `.env.local` pointed at `npxhpftsogmnwakgfrkz`; `tests/helpers/supabase.ts` read `.env.local`; `e2e/*.spec.ts` only defaulted to `localhost:3000` | Critical |
| 2 | Every push to `main` automatically deployed production | `.github/workflows/deploy.yml` triggered on `push: branches: [main]` and ran `netlify deploy --build --prod` | Critical (credits + unsafe releases) |
| 3 | Tests performed destructive operations against production | `cleanupTestUsers`/`cleanupOrphanTestUsers` deleted auth users, films, media and notifications; no project-ref guard | Critical |
| 4 | Resend credentials present locally | `.env.local` contained `RESEND_API_KEY`; `readEmailDeliveryConfig` accepted them in any environment | High |
| 5 | No environment identification | No `APP_ENV`; `NODE_ENV` only; production/build/dev could share credentials | High |
| 6 | Destructive scripts had unsafe defaults | `scripts/db-push.mjs` fell back to the production project ref; scripts read `.env.local`; no backup/approval gate for production migrations | High |
| 7 | Fresh database unreproducible | First migration alters pre-existing `profiles`, `films`, `credits`, `ratings`, `reports` tables that were created outside migrations; no baseline migration existed | High |
| 8 | No staging isolation | No staging Supabase project, preview env or noindex rules; analytics tracked any non-localhost host | Medium |
| 9 | No branch protection / manual production gate | `main` unprotected; no required PR checks or deployment approval environment | High |
| 10 | Local tooling assets/secrets | Gitignored `.local/` holds backups, keys and logs; `.env*` ignored except `.env.example` (verified) | Medium (local hygiene) |

## Isolation decision

- Docker Desktop and WSL were **not installed** on the Windows machine; local
  Supabase containers require both. Disk (≈1 TB free) and RAM (64 GB) were
  sufficient, but installing WSL/Docker requires admin changes/restart and a
  large download, so it was not installed without approval.
- The Supabase dashboard was available with an existing Free-plan organization.
  One isolated free project `indie-society-dev` (`uyjtemlieyigayejfjkh`) was
  created (no separate paid project, no cost) and the full migration chain was
  applied after reconstructing the missing prototype baseline. Development and
  test environments point at this project; production remains untouched.
- Local Supabase CLI remains supported if Docker/WSL are later installed:
  point `NEXT_PUBLIC_SUPABASE_URL` at `http://127.0.0.1:54321` in local env files.
- Netlify remote previews were **not enabled**: they consume the limited Free
  credit pool, no Netlify credentials were available locally to inspect/change
  account settings, and no second staging hosting project was purchased.
  Local staging mode is implemented instead (`APP_ENV=staging`, dev project,
  noindex, analytics disabled, email disabled).

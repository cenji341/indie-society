# Indie Society — Monitoring, Costs and Investigation Runbook

Last updated: 24 December 2026. No new paid monitoring services were added.

## What to track and sensible thresholds

| Area | Where to check | Healthy | Investigate / act | Notes |
| --- | --- | --- | --- | --- |
| Production availability/health | `GET https://indiesociety.online/api/health`, `pnpm smoke:prod` | HTTP 200, `status: ok`, `environment: production`, `database: ok`, `email_delivery: ok`, `site_url: configured_https`, `email_provider: configured`, `email_worker_auth: configured` | Non-200, database unavailable, email degraded/backlogged, site URL default | Payload is coarse only — no secrets/private counts. Optional external uptime monitor at ≥5-minute intervals is acceptable; avoid high-frequency polling. |
| Netlify build frequency / credits | GitHub Actions “Production release (manual approval)” runs; Netlify Usage & billing | ≤4–6 production deploys/month (15 credits each ⇒ 60–90 of 300 credits); no automatic deploys | Unexpected runs, preview builds, >8 deploys/month, credits near 300 | Free plan pauses sites at 0 credits. `pnpm ops:status` counts deploy workflow runs in the last 30 days. Production deploy is manual only. |
| Supabase API / database usage | Supabase Dashboard → Project → Reports/Usage (prod `npxhpftsogmnwakgfrkz`, dev `uyjtemlieyigayejfjkh`) | Dev/test traffic confined to dev project; prod DB size <~70% of 500 MB free; stable MAU/egress | Large disk-IO/API spikes, DB approaching 500 MB, unexpected auth traffic | `pnpm ops:status` is a manual one-shot. Never run load tests against production. Public reads are cached; anonymous auth calls avoided. |
| Resend quota | Resend dashboard (daily/monthly usage, domain health); `/api/health` email state | Daily outbox sends ≤75 (`EMAIL_OUTBOX_DAILY_LIMIT` hard cap 90, reserves Auth headroom for 100/day free quota) | `quotaBlocked`, 429/quota deferrals, failed rows >0 | 429/quota responses defer up to 6h without burning retries. Reserved/test recipient domains never send. Dev/test have no Resend key. |
| Email outbox backlog | `pnpm ops:status` (read-only stats RPC), `/admin/emails` (staff) | `queued` ≤20, `sent_today` below limit, no stuck `sending` locks >15 min, `failed` 0 | Backlog >20 older than 30 min (`backlogged` health), repeated failures, daily budget reached early | Check provider/domain/key, inspect failed rows, requeue via admin after fix. Never bypass `/api/cron/email` auth. |
| Production errors | Netlify → Logs (functions/runtime) for `server_request_error`, `client_error`, `health_check_degraded`; client error boundary → `/api/client-errors` | No spike in error events | Repeated 5xx/route errors, new digest | Logs are redacted structured JSON (no secrets/stacks/headers). Reproduce on isolated dev project, not production. |
| Slow requests | Netlify function logs timing; optional manual timing of key pages | Normal page/API response; `/api/health` fast | Sustained slow `/api/health`, films, auth callback | Look for uncached public queries or runaway loops; check Supabase latency. Don’t add high-frequency synthetic probes. |
| Authentication calls | Supabase Auth logs/metrics → API requests | Low anonymous auth requests; authenticated calls only when session cookie present | Unexpected bursts of token/user requests | `proxy.ts` refreshes only when an auth cookie exists; `getAuthContext` skips anonymous clients. |

## Manual investigation procedures

1. **Run the one-shot status summary** (low request volume, read-only):
   `pnpm ops:status`. It calls production health, reads transaction email
   outbox stats through the production ops env, and counts recent production
   deploy runs via GitHub CLI.
2. **Health degraded:** check `GET /api/health` → `checks.database`, `checks.email_delivery`.
   - database unavailable: check Supabase project status/dashboard; do not run
     migrations/resets; wait for provider or restore per `PRODUCTION_OPERATIONS.md`.
   - email degraded/backlogged: open `/admin/emails` as admin or run read-only
     outbox stats; inspect Resend usage/domain; fix provider issues, then use
     admin requeue. Rows are durable; don’t delete audit/outbox history.
3. **Unexpected deploy credits:** check GitHub Actions runs (workflow
   “Production release (manual approval)” should be the only deploy workflow
   and should be `workflow_dispatch`), check Netlify Deploys for source
   `netlify-cli`/Git builds, and confirm no deploy hooks/Git builds were
   enabled. Remember docs/README-only pushes no longer deploy and production
   changes are manual.
4. **Suspected test/load leak into production:** verify env files with
   `pnpm env:check`; confirm no `.env.local` exists; confirm test helpers point
   at `uyjtemlieyigayejfjkh`; check `.env.development.local`/`.env.test.local`
   contain no production URL and no `RESEND_API_KEY`. Rotate any accidentally
   exposed secret at the provider, update Netlify/GitHub/local ops env, and
   redeploy only through the approved release workflow.
5. **Monthly cost review:** Netlify Usage & billing (credits), Supabase
   Dashboard usage (DB size, egress, MAU), Resend usage. Current expected cost:
   $0 additional — Free plans on Netlify/Supabase and Resend free quota; no
   paid upgrades purchased.

## Deploy health check behaviour

The production release workflow runs `scripts/prod-smoke.mjs` after the
Netlify deploy. If health/headers/robots/sitemap/redirect checks fail the
workflow fails. This is **detection and reporting**, not automatic rollback:
follow the manual Netlify rollback in `docs/DEVELOPMENT_WORKFLOW.md §5`.

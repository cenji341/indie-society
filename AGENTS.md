<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Indie Society — OpenCode Operating Policy (permanent)

These rules apply automatically to every future session in this repository.
Read `docs/DEVELOPMENT_WORKFLOW.md` before development or release work.

## Safety rules (non-negotiable)

- **Development happens locally by default.** Use the isolated development
  Supabase project `uyjtemlieyigayejfjkh` (or local Supabase) via
  `.env.development.local` / `.env.test.local`. Never read production
  credentials from `.env.local` (it must not exist); production ops credentials
  live only in gitignored `.env.ops.local` and explicit ops commands.
- **Never use production credentials for automated testing.** Tests, seeds,
  E2E, load tests and local scripts must refuse the production Supabase project
  ref `npxhpftsogmnwakgfrkz` and production site `indiesociety.online`.
- **Never reset or seed the production database.** No `supabase db reset`,
  `TRUNCATE`, `db:seed`, `seed:dev`, test cleanup or bulk mutation against
  production. Database tests run against the isolated dev project only.
- **Never run production load tests.** Use isolated dev for performance/load
  experiments; production verification is limited to lightweight read-only
  `pnpm smoke:prod` / `GET /api/health`.
- **Never send test emails through production Resend.** Resend is
  production-only; development/test/staging use the local file catcher
  (`EMAIL_DELIVERY_MODE=file`) or disabled delivery. Never place
  `RESEND_API_KEY` in non-production env files.
- **Never deploy production changes without explicit owner approval.** Do not
  push to `main`, merge PRs, run the production release workflow, create
  Netlify production deploys, or apply production migrations unless the owner
  explicitly approved that release in the current request. Normal development
  never triggers production deployment.
- **Never purchase or upgrade services without approval.** No paid plans,
  add-ons, PITR, extra projects, paid monitoring or domains. Prefer low-cost /
  free solutions (Netlify Free credits, Supabase Free, Resend free quota).
- **Preserve existing production features and safeguards.** Never weaken RLS,
  auth, CSP/security headers, email quota/outbox protections, reserved-domain
  blocks, caching, health checks, privacy or tests.
- **Verify database migrations before release.** Create migrations locally,
  apply only to isolated dev (`pnpm db:push:dev`), run `pnpm test:db` and
  `pnpm verify:migrations`, keep changes backward-compatible
  (expand-and-contract), never edit applied migration files, and require a
  fresh verified encrypted backup + explicit owner approval before any
  production migration (`db:push:prod`).
- **Keep secrets out of Git.** Never commit `.env*` (except `.env.example`
  placeholders), `.local/`, keys, tokens, backup archives or real user data.
  Never print secrets in logs, reports or repository docs.
- **Do not run unnecessary remote builds.** No Netlify preview/remote builds
  for minor changes, no duplicate GitHub deploy pipelines, and never enable
  Netlify Git auto-builds alongside the approved GitHub Actions path. Use
  `pnpm build:local` / local staging mode for production-like checks.
- **Do not perform bulk production data cleanup.** No mass deletes/updates of
  users, films, notifications, outbox, audit logs, storage or analytics.
  Production support actions must be minimal, approved and audited.
- **Do not assume a deployment is successful without verification.** After an
  approved production release, verify with `pnpm smoke:prod` (health 200/ok,
  headers, robots, sitemap, redirect). Report failed/unverified steps honestly.
- Treat production systems as read-only unless the owner explicitly approves a
  specific production change. Never weaken automated environment guards or
  bypass safety checks to get a command working.

## Environment quick reference

- Development: `pnpm dev` (`APP_ENV=development`, dev Supabase, local mail).
- Tests: `pnpm test`, `pnpm test:db`, `pnpm test:e2e` (isolated test env).
- Local production-like preview: `pnpm build:local && pnpm preview:local`
  (or `pnpm build:staging && pnpm preview:staging`, noindex + analytics off).
- Read-only production smoke: `pnpm smoke:prod` (never mutates).
- Release/rollback/monitoring procedures: `docs/DEVELOPMENT_WORKFLOW.md`,
  `docs/PRODUCTION_OPERATIONS.md`, `docs/OPERATIONS_MONITORING.md`.


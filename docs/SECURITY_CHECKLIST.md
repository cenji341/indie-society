# Indie Society — Security Checklist & Operations (Phase 1.5 + 1.9 update)

> **Phase 1.9 security addendum (24 December 2026):** production is live at https://indiesociety.online (Netlify Free + Supabase). New controls: `feedback_submissions` direct client INSERT revoked (server-only validated action, honeypot, salted-IP hash throttle 5/h + account 8/h, published-film trigger); `user_film_progress` RLS own-only + published-film-only; `account_deletion_requests` RLS own insert/select + admin-only audited resolution RPC; `platform_events` no direct DML, public allow-listed RPC with metadata whitelist/no IP/user id/raw query, staff-only read; upload magic-byte verification for avatars/posters/stills and curated admin uploads; IMDb URL HTTPS+host constraints; `published_films` view search columns with `security_invoker`; analytics schema `.strict()`; proxy nonce `btoa` portability. Production checks: HTTPS/HSTS/CSP/frame-deny/nosniff/no X-Powered-By verified; Hands 404; private routes redirect; anonymous feedback works; media playback/seek works; 320–1920 no overflow; no secrets in repo/Actions; Supabase Auth Site URL + path-scoped redirects set. Residuals: no AV scan/CAPTCHA/WAF; analytics/client-error endpoints public/schema-bounded without per-IP limiter; Netlify Free injected HUD script blocked by CSP (console-only noise); CSP `style-src 'unsafe-inline'` persists; **backups/PITR not configured**; custom SMTP/Resend unverified; legal drafts unreviewed; Vercel blocked on email identity verification. Full detail: `docs/PHASE_1_9_BETA_READINESS.md`, `docs/PRODUCTION_OPERATIONS.md`, `docs/LAUNCH_CHECKLIST.md`.

Status as of 23 December 2026. This checklist records what is implemented and verified in the repository and linked hosted Supabase project, what was found and fixed, and what the owner must still do before public launch.

## 1. Immediate incident remediation completed

During the Phase 1.5 audit, three tracked root-level files were found whose **filenames contained Supabase key material** (an old legacy anon JWT, a publishable key and a `sb_secret_...` secret key). Their contents were not secret values, but the filenames had been committed to local Git history.

Remediation performed:

- Deleted the three working-tree files and rewrote the local-only Git history (`git filter-branch` index filter) to remove them from every commit.
- Expired reflogs, removed backup refs and ran aggressive garbage collection; verified no reachable Git object contains key-like paths or any current secret value.
- Created a replacement Supabase secret key named `indie_society_server` via the Supabase Management API, updated the gitignored `.env.local` / `.local/keys.json` without printing values, and deleted the exposed default secret key.
- Verified the old secret key now returns HTTP **401** and the replacement key works (HTTP 200 for REST and the service-role email claim RPC).
- Because the repository had no remote, only local history changed. Rewritten baseline commits are `8fcc0e4`, `197d8d5`, `d2c315e`, `cf88365` (content identical to before apart from removal of the files).

> If a copy of the old repository was ever pushed or shared externally, treat the old key as compromised and verify it remains revoked in Supabase Dashboard → Project Settings → API Keys. Never print secret values in logs, screenshots, issues or chat.

## 2. Secret handling rules

- `.env*` is gitignored with an explicit `!.env.example` exception; `/.local` and test artifacts are gitignored.
- Public variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, optional contact/social/Discord URLs. All are safe to expose.
- Server-only variables: `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `CRON_SECRET`, `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`. Never prefix them `NEXT_PUBLIC_` and never commit them.
- `lib/supabase/admin.ts` imports `server-only` and is used only by the authenticated worker; it is not imported by any client component.
- `lib/observability/logger.ts` redacts sensitive keys (`authorization`, `cookie`, `token`, `secret`, `apiKey`, `password`, `body`, `privateNotes`, `email`, etc.), Bearer tokens, Supabase key patterns, JWTs and email addresses; it does not log error stacks.
- Before committing, scan the diff for `sb_secret_`, `sb_publishable_`, `sbp_`, `eyJ` and `re_` key patterns and confirm only `.env.example`/docs placeholders exist.

## 3. Verified security controls

### HTTP, browser and CSP
- `proxy.ts` builds a fresh per-request CSP nonce and applies:
  - `default-src 'self'`, `script-src 'self' 'nonce-…' 'strict-dynamic'` (`'unsafe-eval'` only in development), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `upgrade-insecure-requests` on HTTPS;
  - `frame-src` only `https://www.youtube-nocookie.com` and `https://player.vimeo.com`;
  - `img-src`/`connect-src` limited to self and the configured Supabase project (`*.supabase.co` + configured origin), `media-src 'self' blob: https:`;
  - documented residual: `style-src 'self' 'unsafe-inline'` is required for React style attributes and Next.js font/style injection; scripts remain strict.
- Security headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy` disabling camera/mic/geolocation/payment/USB/interest-cohort, `Cross-Origin-Opener-Policy: same-origin`, `X-DNS-Prefetch-Control: off`, HSTS (`max-age=63072000; includeSubDomains`) on HTTPS responses.
- `next.config.ts` disables `X-Powered-By` and sets base security headers; `images.remotePatterns` only allows `https://*.supabase.co/storage/v1/object/public/**`.
- Auth pages render dynamically with the nonce (`connection()` in `app/(auth)/layout.tsx`); E2E checks two responses receive different nonces and captures no CSP console violations on home and film detail.
- Public `/api/health` exposes only coarse status (app, database, site URL configuration class, email provider configured/not, cron auth configured/not, canonical origin) — no secrets or user data. Returns 503 when the database cannot be reached.

### Authentication, authorization and data
- Supabase Auth with SSR cookie handling; `getAuthContext()` always validates via `auth.getUser()` and loads the profile; `proxy.ts` performs optimistic redirects only — server layouts, pages, actions and RLS/RPCs remain authoritative.
- Hosted Auth settings verified: `mailer_autoconfirm=false`, `password_min_length=8`, redirect allow-list limited to localhost dev; production Site URL/redirect URLs still need setting by the owner.
- Auth redirect targets use the canonical `NEXT_PUBLIC_SITE_URL` (not raw request Origin/Host); `safeRedirectPath` only allows same-origin relative paths and rejects `//`, backslashes, schemes and newlines.
- RLS on all public tables; column-level grants; security-definer RPCs check roles; profile role changes blocked except via `admin_set_role`/service role; last administrator protected; self-role changes blocked; audit log append-only with FK null-maintenance exception.
- Storage: `submission-media` private; public copies only in `film-posters` / `film-stills`; avatars owner-folder-only; MIME/extension allow-list (JPG/PNG/WebP), size limits, no SVG uploads; media paths validated inside the owner's folder; E2E verifies unauthenticated/other-member access fails.
- No AI-Generated Visuals policy enforced in Zod schemas, server actions, DB constraints, submission/publication/revision RPCs and moderation violation categories; exact declaration `2026-12-23.1` remains unchecked by default; human review only (no AI-detection score).
- Curated open-licensed film imports (`20261223110000_curated_open_films.sql`): admin-only import RPCs, `owner_id NULL` + `source_type` consistency, `curated_film_metadata` RLS (public read only when parent film approved + published; staff-only drafts), existing moderation approval/publication workflow required, no fake-owner notifications, audit actions (`curated_created`, `curated_updated`, `curated_reopened`, `curated_submitted`, `approved`, `published`), and public pages clearly labelled **Curated Open-Licensed Film** with license/attribution/evidence. No filmmaker accounts are created for original creators.
- Film discovery only queries `published_films` (approved + published); unpublished/rejected/unknown slugs return HTTP 404 (no loading boundary streaming soft-200s).

### API and worker security
- `/api/cron/email` requires `Authorization: Bearer $CRON_SECRET` with constant-time comparison; returns 401 on missing/wrong secret, 503 when `CRON_SECRET` is absent or the email provider is unconfigured, 400 on invalid limit, 500 on worker failure; no-store headers. No unauthenticated send endpoint exists.
- Outbox tables/RPCs: no client insert/update/delete; admin-only SELECT via RLS; `claim_email_outbox`, `mark_email_outbox_sent`, `mark_email_outbox_failed` require `service_role`; `admin_requeue_email` requires `is_admin()` and writes an audit record. Email templates escape HTML and reject non-relative links; only notification snapshot fields are included (no private notes).
- SSRF/URL safety: user-supplied website/social links are HTTPS-only with private-host blocklist; embedded playback only allow-listed YouTube nocookie/Vimeo IDs or direct MP4/WebM/OGV URLs; the server never fetches arbitrary user-supplied URLs.
- File uploads go directly to Supabase Storage with bucket restrictions, not through unbounded server actions.
- Rate limiting: Supabase Auth enforces provider rate limits on signup/login/reset; database triggers throttle report submissions and reject duplicate open reports; film submission/moderation rely on auth + DB RLS/RPC state machines. There is **no separate application-layer rate limiter** for every server action; monitor logs/DB and add edge/WAF limits if abuse appears after launch.

## 4. Backups, recovery and availability

Verified via Supabase Management API on the hosted project (`us-west-2`, PostgreSQL 17.12):

- `walg_enabled: true`, `pitr_enabled: false`, `backups: []`.
- The backup schedule endpoint returned HTTP 402: *requires the Enterprise organization plan*.

**Do not claim automated backups or point-in-time recovery exist.** Before public launch the owner must choose one of:

1. Upgrade the Supabase organization to a plan with automated backups/PITR (recommended for production) and verify a restore drill; or
2. Establish a documented manual backup routine: scheduled `pg_dump` via the direct database connection string stored in a secrets manager (never committed), encrypted off-site retention, and a periodic restore test into a separate project; plus export Storage objects if user uploads become irreplaceable.

Recovery outline:

- Application/config: credentials live in Vercel/Supabase environment settings; redeploy from the approved Git commit. Environment variables are not stored in the repo.
- Database: restore from the provider backup/PITR if available; otherwise restore the latest encrypted dump to a fresh Supabase project, apply migrations, restore Storage buckets/objects, update env keys and re-verify RLS/RPCs.
- Email outbox: rows are durable; after an outage the worker claims due `queued` rows and recovers stale `sending` locks after 15 minutes. Failed rows can be reviewed/requeued at `/admin/emails`.
- Secret incident: rotate the affected key at the provider, update Vercel/.env.local, revoke old key, redeploy, invalidate sessions/PATs as needed, review admin audit logs and notify affected users if personal data was exposed.

## 5. Incident response quick checklist

1. Contain: revoke compromised API keys/PATs/Supabase secrets, disable the Resend key if abused, pause cron if needed.
2. Rotate: issue replacement keys; update Vercel/local environment; verify old keys return 401 and new keys work.
3. Preserve evidence: do not delete audit rows; record timestamps, affected accounts and request logs.
4. Assess: review `moderation_audit_logs`, reports, profiles and storage access; check for unauthorized role changes or publications.
5. Recover: restore data from backup if needed; invalidate sessions if auth may be compromised.
6. Notify: follow applicable privacy/legal obligations (owner/legal counsel).
7. Post-incident: document cause, rotate any other shared secrets, add regression tests.

## 6. Verified test coverage (security-focused)

- Unit (`tests/unit`): CSP/header policy, no wildcard/unsafe-eval in prod, logger redaction of tokens/keys/emails, invite URL validation, email HTML escaping/safe links, provider response classification, worker retries/idempotency, blocker validation, redirect safety.
- Database (`tests/db`): RLS/privilege escalation, storage isolation, private buckets, audit immutability, No AI policy version/declaration triggers, no-AI publication gate, outbox trigger/preferences/RLS/state machine/requeue audit, curated import admin-only RPCs/private drafts/human review/publication/public attribution.
- E2E (`e2e/phase1.spec.ts`): CSP headers/nonces, security headers, no X-Powered-By, health endpoint redaction, unauthenticated/wrong cron rejection, protected-route redirects, non-staff admin denial, anonymous report denial, API attacks with real member JWT, private notes not leaked, unpublished/rejected film 404, responsive overflow checks across 320–1920.

Exact results are recorded in `docs/PHASE_1_5_FINAL_REPORT.md` and `docs/LAUNCH_CHECKLIST.md`.

## 7. Residual risks / owner actions

- Configure custom SMTP for Supabase Auth and Resend/worker keys; verify real email delivery (see `docs/EMAIL_SETUP.md`).
- Configure production `NEXT_PUBLIC_SITE_URL` HTTPS and Supabase Auth redirect URLs.
- Decide/configure backups/PITR or manual dump routine; perform restore drill.
- Complete legal/privacy/terms review and operator contact details; contact page currently warns and has no working contact inbox until configured.
- Vercel/GitHub deployment and custom domain are not created; owner approval required.
- CSP keeps `style-src 'unsafe-inline'`; if a future change removes inline styles, tighten CSP and re-test.
- No webhook/bounce handling for Resend; delivered status is provider acceptance, not inbox/open tracking.

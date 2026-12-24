# Phase 1.6 — Production Deployment and Domain Configuration

Date: 24 December 2026 (UTC)
Status: **Production deployed and publicly accessible at https://indiesociety.online** with documented external blockers (see §8).

## 1. Deployment readiness audit

- Framework: Next.js **16.5.3** (App Router, Turbopack build), React **19.3.1**, TypeScript strict.
- Runtime: Node.js 22 LTS for production builds/functions (GitHub Actions `setup-node` 22, Netlify `NODE_VERSION=22`); local machine Node 26.14.0.
- Package manager: pnpm **12.30.1** with `pnpm-lock.yaml`; install `pnpm install --frozen-lockfile`.
- Verification baseline preserved: TypeScript, ESLint, unit tests, DB tests, production build, Playwright E2E.
- Supabase clients: publishable key browser/server clients for user-scoped RLS queries; `SUPABASE_SECRET_KEY` is server-only (`lib/supabase/admin.ts`, `server-only`) and used only by feedback intake and the email worker.
- Auth protection: `proxy.ts` validates the Supabase session, refreshes cookies, adds per-request nonce CSP/security headers (web-standard `btoa` nonce for runtime portability across Node/edge), and performs optimistic redirects; layouts/pages/server actions/RLS remain authoritative.
- Images: `next/image` with Supabase public storage remote pattern only; video is embedded YouTube nocookie / Vimeo click-to-load or direct HTML5 streaming from approved sources (Wikimedia Commons WebM / filmmaker URL). No large video files are proxied through serverless functions.
- Migrations: 16 migrations in `supabase/migrations/` (13 from Phase 1.5 + 3 new in Phases 1.7–1.9), all applied to the hosted production Supabase project `npxhpftsogmnwakgfrkz`.
- Existing deployment config: `vercel.json` cron existed from Phase 1.5, but no Vercel project, Git remote or deployment existed before this phase.

## 2. Hosting provider decision

**Vercel was attempted first**, as preferred. A private/public GitHub repository was created (`cenji341/indie-society`) and the Vercel account/team "Indie Society" (Hobby) was created through GitHub OAuth. Vercel then required **email identity verification (6-digit code to `crazzycarter341@gmail.com`)** for every publishing path:

- Vercel CLI device login / access token creation (`Verify Your Identity`).
- GitHub App installation for repo import (`Confirm access` / sudo mode).
- Direct folder-upload "Deploy" action (`Verify Your Identity`).

The verification email inbox was not accessible in the existing authenticated browser sessions, and security challenges/MFA were not bypassed. Vercel deployment is therefore **blocked** on that account-owner verification step (see §8).

**Netlify** was used as the suitable alternative production host, authorized through an existing GitHub OAuth session (no email OTP/sudo required):

- Netlify team: `cenji341's team` (Free plan, credit-based).
- Netlify project: `indie-society` (site id `3fad2a3e-a991-4bae-851d-cee4324fbf90`).
- Default URL: `https://indie-society.netlify.app` (200).
- Custom domain (primary): `https://indiesociety.online`.
- Alias with redirect: `https://www.indiesociety.online` → 301 → `https://indiesociety.online` (path/query preserved).
- Netlify Next.js runtime (`@netlify/plugin-nextjs` 5.16.13, OpenNext adapter, auto-applied at build) supports Next.js 16.
- Netlify "private by default" project visibility (`sso_login` / `account_sso_login`) was switched off for this public beta site and verified with anonymous requests.
- Netlify Free plan allows commercial use, has no card/billing charges, and includes 300 credits/month (production deploy 15 credits, bandwidth 20 credits/GB, web requests 2 credits/10k, 100 GB bandwidth, 125k function invocations, 1M edge invocations). Exceeding credits pauses sites until the next cycle — this is a real beta operating constraint; no paid plan was purchased.

### Continuous deployment

- `.github/workflows/deploy.yml` runs on pushes to `main` (and manual dispatch):
  1. Checkout, Node 22, pnpm 12.30.1, `pnpm install --frozen-lockfile`.
  2. `pnpm typecheck`, `pnpm lint`, `pnpm test`.
  3. `pnpm dlx --package=netlify-cli netlify deploy --build --prod`.
- GitHub repository: `https://github.com/cenji341/indie-society` (public), branch `main`.
- GitHub Actions secrets configured: `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Workflow env sets `NEXT_PUBLIC_SITE_URL=https://indiesociety.online` and Discord invite.
- First workflow run `51469569631` succeeded (typecheck/lint/unit/build/deploy) and published the site.

## 3. DNS and TLS (Porkbun → Netlify)

Porkbun DNS for `indiesociety.online` previously contained only parking records (`ALIAS @ → pixie.porkbun.com`, `CNAME * → pixie.porkbun.com`). No unrelated or email records existed. Both parking records were replaced with Netlify's documented external-DNS records:

| Type | Host | Value | TTL |
| --- | --- | --- | --- |
| A | `@` (`indiesociety.online`) | `75.2.60.5` | 600 |
| CNAME | `www` | `indie-society.netlify.app` | 600 |

- DNS verified via Google DoH (`A` → `75.2.60.5`, `CNAME` → `indie-society.netlify.app`).
- Netlify domain verification: "DNS verification was successful".
- Let's Encrypt certificate provisioned automatically by Netlify after verification; `ssl=true`, `force_ssl=true`.
- Redirect behavior verified:
  - `http://indiesociety.online/` → 301 → `https://indiesociety.online/`
  - `https://www.indiesociety.online/foo?x=1` → 301 → `https://indiesociety.online/foo?x=1`
  - `http://www.indiesociety.online/` → 301 → `https://www.indiesociety.online/` → 301 → apex.
- HSTS `max-age=63072000; includeSubDomains` on dynamic app responses; static `sitemap.xml`/`robots.txt` carry Netlify's `max-age=31536000`.

## 4. Supabase production configuration

Hosted project: `npxhpftsogmnwakgfrkz` (`indie-society`, us-west-2, PostgreSQL 17.12). Existing data preserved (8 published curated films, 1 private draft Hands, owner admin `cenji`).

Management API auth config updated:

- **Site URL:** `https://indiesociety.online`
- **Redirect allow list (path-scoped, not root wildcard):**
  - `https://indiesociety.online/auth/callback**`
  - `https://indiesociety.online/reset-password`
  - `https://indiesociety.online/verify-email`
  - `https://www.indiesociety.online/auth/callback**`
  - `https://www.indiesociety.online/reset-password`
  - `https://www.indiesociety.online/verify-email`
  - `http://localhost:3000/auth/callback**`
  - `http://localhost:3000/reset-password`
  - `http://localhost:3000/verify-email`
- `mailer_autoconfirm=false` (email verification required), `password_min_length=8`, external email enabled.
- Custom SMTP is **not configured** (built-in Supabase SMTP is heavily rate-limited; verification/reset delivery to a real inbox is unverified — owner action).
- Database/storage security verified by DB tests: RLS active on all app tables, new tables have least-privilege policies; `submission-media` remains private; private drafts (Hands) return 404 publicly; public asset URLs only expose published media.

## 5. Production environment variables (Netlify, production context)

Values are stored in Netlify and GitHub secrets; **no secret values are committed or reproduced here**.

| Variable | Scope | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Build + runtime | Hosted project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Build + runtime | Publishable key (`sb_publishable_…`) |
| `NEXT_PUBLIC_SITE_URL` | Build + runtime | `https://indiesociety.online` |
| `NEXT_PUBLIC_DISCORD_INVITE_URL` | Build + runtime | Verified invite `https://discord.gg/qPZKWvzjXE` |
| `SUPABASE_SECRET_KEY` | Runtime (secret) | Server-only; feedback intake + email worker |
| `CRON_SECRET` | Runtime (secret) | Worker endpoint Bearer auth (new production secret) |
| `FEEDBACK_RATE_LIMIT_SALT` | Runtime (secret) | Salt for IP hashing in feedback throttle |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` | **Not set** | Transactional email not configured |
| `NEXT_PUBLIC_CONTACT_EMAIL`, social URLs | **Not set** | No verified operator inbox/socials invented |

Not deployed/intentionally absent: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_SERVICE_ROLE_KEY` (local tooling only), `E2E_*`.

## 6. Production smoke verification (real domain)

HTTP checks (script `.local/prod-smoke-http.mjs`, all anonymous):

- `GET https://indiesociety.online/api/health` → 200: `app=ok`, `database=ok`, `site_url=configured_https`, `email_provider=not_configured`, `email_worker_auth=configured`, canonical origin `https://indiesociety.online`.
- `GET /` → 200, canonical `https://indiesociety.online`, CSP nonce + HSTS + `X-Frame-Options: DENY`, no `X-Powered-By`.
- `GET /films` and searches (director `Colin Levy`, country `India`, language `No dialogue`, empty search) → 200 with correct results.
- All **8 published films** (3 Wikimedia Commons + 5 Blender) → 200 with canonical URLs, metadata, licensing sections, posters/stills.
- `GET /films/hands` → **404** (unpublished draft protected); unknown slug → 404.
- `/sitemap.xml` includes only the 8 published film URLs; `hands` absent. `/robots.txt` disallows admin/dashboard/submit/auth/api paths.
- `/login`, `/signup`, `/feedback`, `/privacy`, `/terms`, `/filmmakers` → 200.
- `/dashboard` → 307 `/login?next=%2Fdashboard`; `/admin` → 307 `/login?next=%2Fadmin`.
- Redirects: www → apex 301 preserving path/query; HTTP apex → HTTPS apex 301; HTTP www → HTTPS www → apex.

Real browser smoke (Playwright Chromium against production, script `.local/prod-browser-smoke.mjs`, screenshots in `.local/screenshots/prod-*.png`):

- Desktop 1440×900: homepage hero "Breakfast at the Bodega", rows Recently Added / Drama films / Comedy films / Science Fiction films (duplicate Short Films row omitted for small all-short catalogue), 22/22 images loaded, 0 missing alt attributes, 0 unnamed controls, 1 h1, no horizontal overflow.
- Catalogue: country/language filters present; director search returns Sintel; country filter returns Travelling Light; empty state works.
- **Playback:** Travelling Light direct Wikimedia WebM played (duration 388 s, currentTime advanced to 2.26 s, seek to 30 s worked, readyState 4, source host `upload.wikimedia.org`); all 8 detail images loaded; licensing and attribution visible. The Day I Helped Save the World and Breakfast at the Bodega both showed their in-page HTML5 player, posters and licensing. Sintel click-to-play loaded a single `youtube-nocookie.com` iframe only after click (no iframe before click), licensing visible.
- Anonymous feedback report linked to Sintel submitted on production, persisted as `open` with `film_id` and optional reply email, then test row cleaned up.
- Authentication: temporary confirmed test member signed in on production; dashboard loaded; activated filmmaker profile through UI; public `/filmmakers/[username]` showed heading, bio and IMDb link; `/submit` wizard loaded with Human-Created Film Policy; non-staff `/admin` redirected to `/dashboard?error=forbidden`; signed-in `/api/progress` saved position 90 s and Continue Watching row appeared on homepage; settings loaded; temporary user and progress removed afterwards. (Sign-out verification is repeated with an explicit navigation assertion in the final browser run; session clearing is also covered by local E2E.)
- Responsive checks at **1920, 1440, 1024, 768, 390, 320 px** on home, catalogue, film detail and feedback: no horizontal overflow at any width; desktop rail visible at ≥1024, hidden below; mobile drawer opens with search field, feedback/report link and Discord link.
- 404 `/films/hands` returned HTTP 404 with custom 404 page and `noindex, nofollow`.
- Console: zero page errors; zero mixed-content requests; no CSP violations from application code. Netlify Free injects its own `/.netlify/scripts/hud?variant=public` badge/HUD script without a nonce, which our `strict-dynamic` CSP intentionally blocks (console-only host noise; see Residual risks).
- First-load performance (desktop cold function): TTFB ~3.1 s, LCP ~11.1 s, CLS 0, 589 KB resources; warm mobile: TTFB 200 ms, DOMContentLoaded 527 ms, load 731 ms, 527 KB. Netlify Free serverless cold starts are the main variability; see Phase 1.9 for warm measurements.

## 7. Production safety

- No database reset; migrations additive only (`pnpm db:push` skips applied migrations).
- No existing film, licensing status, email evidence, profile or audit history altered.
- Hands remains private/unpublished.
- No paid plans, subscriptions, transcoding or storage purchases made.
- Secrets only in Netlify/GitHub/local gitignored files; no secret values in repository or chat.
- `.github/workflows/deploy.yml` does not print env secrets.

## 8. Remaining blockers / limitations (Phase 1.6)

1. **Vercel:** account-owner email verification needed for Vercel CLI/token/deploy. Not used for production; Netlify Free is the active host. If Vercel is wanted later, the owner must complete identity verification (or create a token while signed in) and import `cenji341/indie-society`; do not run duplicate deployments meanwhile.
2. **Custom SMTP / real auth email delivery:** verification and password-reset emails are sent via Supabase's limited built-in sender; no real-inbox test passed. Owner must configure custom SMTP (e.g. Resend SMTP) and test signup verification + password reset.
3. **Transactional notification email:** no Resend key/verified domain; `/api/cron/email` returns 503 until configured; `vercel.json` cron does not run on Netlify, so configure an external scheduler or Netlify scheduled function.
4. **Backups/PITR:** still not configured (provider reports PITR off, no backups; schedule requires Enterprise). Establish encrypted `pg_dump` + Storage export and a restore drill.
5. **Legal/operator contact:** privacy/terms/guidelines drafts still need qualified legal review; operator legal entity/address and `NEXT_PUBLIC_CONTACT_EMAIL` not published. The public feedback form is the monitored contact channel.
6. **Netlify Free limits:** 300 credits/month (deploy = 15 credits; bandwidth/compute consume credits), sites pause until next cycle on exhaustion; free-plan Netlify badge/HUD script is blocked by CSP. Monitor usage; upgrade only with owner approval.

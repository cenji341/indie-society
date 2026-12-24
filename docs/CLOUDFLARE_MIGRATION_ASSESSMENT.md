# Cloudflare Workers Migration Investigation (Spike)

Date: 24 December 2026. **No production changes, DNS changes, purchases, or deployments were made.**
Prototype branch: `spike/cloudflare-workers-migration` (local only, not merged/pushed).
Tested locally against isolated Supabase dev project `uyjtemlieyigayejfjkh` with Resend disabled.

## 1. Application and current-platform audit

- **Framework:** Next.js 16.5.3 (App Router, Turbopack), React 19.3.1, TypeScript strict, Tailwind CSS 4.3.3, pnpm 12.30.1, Node 22 runtime target (local Node 26.14).
- **App surface:** 54 pages, 7 layouts, 9 route handlers (`/api/health`, `/api/events`, `/api/progress`, `/api/client-errors`, `/api/cron/email`, `/auth/callback`, admin authorization export, YouTube connect/oauth callback), 13 server-action modules (`auth`, `films`, `series`, `moderation`, `curated`, `authorization`, `youtube`, `community`, `engagement`, `ratings`, `uploads`, `email`, `admin-series`), and `proxy.ts` (Next 16 proxy: per-request CSP nonce/security headers, optimistic auth redirects, Supabase cookie refresh only when an auth cookie exists).
- **Auth/session:** `@supabase/ssr` cookie SSR (`lib/supabase/server.ts`), `@supabase/supabase-js`, RLS on Supabase; route protection in proxy + layouts/pages/actions. `getAuthContext` validates JWT via Supabase Auth (`auth.getUser()`), profile roles (`member`/`filmmaker`/`moderator`/`admin`).
- **Supabase integration:** REST/PostgREST reads, RPCs, Auth, Storage; public anonymous client (`lib/supabase/public.ts`); admin/service client only server-side (`lib/supabase/admin.ts`); `unstable_cache` public queries with tags and immediate invalidation through `revalidateTag(..., { expire: 0 })` / `revalidatePath`.
- **Storage/uploads:** browser uploads directly to Supabase Storage buckets (`avatars`, private `submission-media`, public `film-posters`, `film-stills`, `series-media`); server action `verifyUploadedImageAction` downloads/checks magic bytes with `Uint8Array` and removes invalid objects. Image reads are Supabase Storage public/signed URLs.
- **Email/background jobs:** transactional email outbox in Supabase, `lib/email/worker.ts` (`processEmailOutbox`) called by `/api/cron/email` (Bearer `CRON_SECRET`, `runtime = "nodejs"`, maxDuration 30), scheduled every 5 min by `netlify/functions/email-worker.mts` (HTTP self-call to `/api/cron/email?limit=20`). Resend HTTPS API is production-only; dev uses local file sink (`node:fs/promises` + `node:path`).
- **YouTube:** privacy-enhanced iframes on public pages (`youtube-nocookie.com`, `player.vimeo.com`) and server-side official-channel integration using Google OAuth (`node:crypto` AES-256-GCM token encryption, `Buffer`), Google APIs over HTTPS, admin-only routes/actions; automatic uploads disabled by env flag.
- **Images/fonts:** `next/image` in ~16 files (posters/stills/avatars; mostly remote Supabase URLs, some local assets); `next/font/google` (Inter, Fraunces) self-host with local CSS/fonts.
- **Headers/SEO:** `next.config.ts` headers + `proxy.ts` dynamic CSP nonce/`strict-dynamic`; `robots.ts`, dynamic `sitemap.ts`, metadata/JSON-LD; `www`→apex redirect handled by Netlify/DNS today.
- **Other runtime Node APIs:** `node:crypto` (`createHash` for IP rate-limit hashing, `createCipheriv`/`createDecipheriv`/`createHmac`/`randomBytes`/`timingSafeEqual`), `Buffer` in cron/YouTube crypto, `process.env` across server code; no other `fs`/`path` in runtime app except the dev-only local email sink.
- **Current Netlify usage snapshot (dashboard, 24 Dec 2026):** Free plan, billing period Dec 24–Jan 23 2027, **42 credits available** (258/300 consumed). Production deploys dominate credit consumption (15 credits each; at least 14 CLI production deploys ≈ 210 credits across the cycle/previous day). Previous bandwidth period shows 477.7 MB; image transformations tiny (Dec 22: 8, Dec 23: 1); web request/form/compute credits small. The current-period per-day credits chart rendered as zero/delayed, so category totals apart from the observed 42 remaining and 15-credit CLI deploys are approximate. Netlify Git integration is not connected; all deploys are GitHub Actions `netlify deploy --build --prod`.

## 2. Platform comparison (current prices/limits)

| | Netlify Free | Netlify Personal | Cloudflare Workers Free | Cloudflare Workers Paid |
| --- | --- | --- | --- | --- |
| Base cost | $0 | $9/mo | $0 | $5/mo minimum, account-wide |
| Included usage | 300 credits/mo; production deploy 15 credits; bandwidth ~20 credits/GB (current plans ~10–20); requests/forms/etc. | 1,000 credits/mo; extra ~$5/500 credits | 100,000 requests/day; 10 ms CPU/request; 128 MB memory; 50 subrequests; 5 cron triggers; 64 MiB Worker; static assets free/unlimited | 10M requests/mo; 30M CPU-ms/mo (default 30s/request, max 5 min; cron 15 min for ≥1h schedule); 10,000 subrequests; 128 MB; 1,000 cron triggers; 64 MiB; static assets free/unlimited |
| Overage behavior | Hard credit cap; site paused until next cycle when credits exhausted | Paid credits/overage | Hard caps (1027 requests / 1102 CPU); no overage | $0.30/M requests; $0.02/M CPU-ms; block at spend limit (HTTP 1103 / cron rejected) |
| Bandwidth | Credit-metered; can exhaust credits | Credit-metered | No egress charge | No egress charge |
| Other products | Functions, Image CDN, forms, etc. bundled in credits | Same | KV reads 100k/day, writes 1k/day; R2 10 GB, 1M writes, 10M reads; SQLite DO 100k req/day; Images 5,000 unique transformations/mo | KV 10M reads/1M writes/mo included; R2 paid rates after free; DO 1M req/400k GB-s/mo included; Images 5k transforms included then $0.50/1k |
| Next.js fit | Managed adapter; currently works | Same | **vinext** (recommended) or OpenNext | Same |

## 3. Compatibility findings

### vinext (Cloudflare recommended path)

- Tested `vinext@1.4.9`, `@vinext/cloudflare@1.5.1`, Vite 8.4.5, `@cloudflare/vite-plugin@2.2.3`, `cf@1.4.0`.
- `vinext check`: **94% compatible**, 23 supported / 3 partial / 0 issues. All 8 `next/*` imports supported (`next/link`, `next/server`, `next/image`, `next/navigation`, `next/font/google`, `next/cache`, `next/headers`, `server-only`); libraries (Tailwind, lucide, Radix dialog, zod, react-hook-form) compatible; `proxy.ts` detected.
- Partial items: `images` (optimization only with `@vinext/cloudflare` Images optimizer / Cloudflare Images binding; otherwise images served as-is), `turbopack` loader rules ignored (init generated `postcss.config.mjs` for Tailwind; CSS works), `reactStrictMode` behavior for App Router.
- **Local build succeeded:** `node scripts/run-with-env.mjs development -- pnpm build:vinext`. Worker bundle: **3.47 MB uncompressed, 405 files**; static assets **1.88 MB, 119 files** (well within 64 MiB / 20,000 files on Free). Main Worker `index.js` ~356 KB; SSR bundle ~343 KB; client chunks up to ~234 KB.
- **Local Workers-runtime preview (`vite preview` with workerd) verified** using dev Supabase + local file email mode (no production Resend):
  - `/api/health` → 200, `environment: development`, database ok, email delivery ok, worker auth configured (email provider not configured locally as expected).
  - Public pages: `/`, `/films`, `/films/sintel`, `/series`, series detail, `/filmmakers`, `/login`, `/signup`, `/robots.txt`, `/sitemap.xml` all 200; home/film HTML contain real dev catalogue data.
  - `proxy.ts`: CSP + security headers present, script nonce matches CSP nonce **on the same response**; `/admin` and `/dashboard` redirect 307 to `/login?next=...`; staging/noindex logic not tested in this spike (production/dev mode tested).
  - **Auth + server actions:** logged in as dev member through `/login` (server action/cookies), reached `/dashboard` and `/dashboard/films`; watchlist toggle server action changed “Save to watchlist” → “In your watchlist”; admin login loaded `/admin`; no cookie/action failures.
  - API routes: `/api/events` 400 on `{}` (validation), `/api/progress` 204 anonymous, `/api/client-errors` 400 on `{}`, `/auth/callback` 307, `/api/cron/email` 401 unauthenticated and 200 authenticated with `CRON_SECRET`.
  - Static CSS/JS/fonts served 200 (fonts self-hosted under `/_vinext_fonts/...`).
  - Admin review pages rendered (including a submission detail page).
- **Issues requiring migration work:**
  1. **Env/secrets:** Wrangler/Vite does not automatically expose all `.env` values to the Worker. Declared bindings in `cloudflare.config.ts` (`bindings.text(...)`/`bindings.secret()`) and `.dev.vars`/secrets are required; `proxy.ts`, app code and `process.env` then work. Cloudflare injects env vars into `process.env` with `nodejs_compat` + compat date ≥ 2025-04-01; compat date 2026-12-24 enables nodejs_compat by default. YouTube secrets must be set (preview warned when absent).
  2. **Local email sink uses `node:fs`** (`lib/email/local-sink.ts`) — not available in Workers runtime. Actual due-outbox test in preview returned `local_email_sink_write_failed` and retried; production Resend path is unaffected (HTTPS fetch, no fs). For Cloudflare dev/preview, local sink needs a non-fs sink (or disable/route to a separate local Node mock).
  3. **Cache adapters are not configured by default.** Without a shared adapter, `unstable_cache` is per-isolate in-memory, so `revalidateTag`/`revalidatePath` only invalidate the isolate that handled the mutation; other isolates can serve stale data. Production must configure `responseStoreAdapter()` (R2 + SQLite Durable Object) or Workers Cache + KV data cache (`kvDataAdapter`). With `responseStoreAdapter()`, edge purge rate limit is 5/min (burst 25) shared per account; use `purgeBatchWindow` or avoid edge caching to prevent stale responses during active rating/moderation activity. Self-contained Response Store avoids a second Worker.
  4. **Image optimization:** Without an optimizer, `next/image` emits direct Supabase Storage URLs (verified in HTML), bypassing Cloudflare caching and serving full-size images; that would increase Supabase egress and client bytes. Configure `imagesOptimizer()` with Cloudflare Images binding (free 5,000 unique transformations/month; beyond that new transformations fail with error 9422; paid $0.50/1k after included). Need verify fallback behavior; alternative is to proxy/cache images or accept direct URLs at current small scale.
  5. **Cron/background job:** Netlify scheduled function is Netlify-specific. Cloudflare needs a Cron Trigger (`*/5 * * * *`; Free plan allows up to 5 cron triggers/account) with a `scheduled()` handler. vinext entrypoint is fetch-only, so implement either a small scheduled wrapper/auxiliary cron Worker that calls `/api/cron/email?limit=20` with `CRON_SECRET` via service binding/fetch, or custom worker entrypoint. The existing authenticated `/api/cron/email` route works and can remain unchanged.
  6. **`www`→apex redirect and domain:** currently Netlify/DNS handles `www` 301. On Cloudflare, configure Redirect Rule/Worker route + custom domains for apex and www explicitly. Supabase Auth redirect allow-list only needs new origins if preview hostnames are added; keep canonical `https://indiesociety.online`.
  7. **YouTube crypto / Node APIs:** Next.js build and preview load `node:crypto` AES-GCM code; docs confirm `createCipheriv`/`createDecipheriv`/HMAC/hash/`Buffer` in Workers Node compat, but the live OAuth token path was not exercised with real credentials (no production secrets used). Verify in staging before cutover.
  8. `next/font/google` worked and self-hosted fonts; no runtime Google font dependency observed in test.

### OpenNext (`@opennextjs/cloudflare`)

- `@opennextjs/cloudflare@1.21.2` peer supports Next.js `>=16.5.2` (our 16.5.3) and `wrangler@^4.160.1`; `next build` completed in our worktree.
- Cloudflare docs state **Node.js middleware** (Next.js 16 `proxy.ts`) is **not yet supported** in the official feature table; the build emitted: “Node.js middleware support is experimental in cloudflare, and not officially maintained by OpenNext maintainers. Use at your own risk.” Cloudflare recommends vinext for new/Next 16 projects.
- Local OpenNext build could not complete on this Windows machine: bundling fails with `EPERM: operation not permitted, symlink` in `.next/standalone/...` (Windows symlink privilege/Developer Mode issue, not an application error). It also failed at the same symlink step when `proxy.ts` was temporarily removed for the experiment. Full OpenNext build/preview and bundle size are therefore **not verified locally**; testing would require Linux (CI/WSL/Docker). Image optimization uses Cloudflare Images; cache setup uses OpenNext cache config.
- Assessment: viable fallback only if a vinext compatibility gap appears, but it has the same cache/image/work items plus experimental middleware support and was not runnable locally on Windows.

## 4. Cost estimate (Cloudflare vs Netlify)

Assumptions (conservative): 3 pageviews/visitor/day; ~2.5 Worker-billed requests/pageview (HTML/RSC + occasional API/analytics; images assumed served from Cloudflare image cache; static CSS/JS/fonts free/unlimited) = 7.5 Worker requests/visitor/day; 30 days/month; 15 ms CPU per Worker request (SSR/auth; must be measured on real Workers); one cache adapter (Response Store) with ~2 DO requests per Worker request at 1 ms active each; no paid add-ons.

| Traffic | Worker requests/day | Requests/month | CPU-ms/month @15ms | Cloudflare Free | Cloudflare Workers Paid | Netlify Free | Netlify Personal $9 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 100 visitors/day | 750 | 22,500 | 337,500 | $0 only if every invocation <10 ms CPU (likely exceeded by SSR/auth; risky) | **$5.00** (well within 10M req / 30M CPU) | Depends on deploy count (15 credits each); with 2–3 deploys + ~few GB bandwidth likely within 300 credits | $9 (no extra expected) |
| 1,000 visitors/day | 7,500 | 225,000 | 3,375,000 | Requests fit (7.5k/day) but 10 ms CPU cap likely fails SSR/auth | **$5.00** (included; DO/Response Store well within included) | ~45 GB/page bandwidth/mo (assuming ~0.5 MB/pageview) ≈ 450–900 bandwidth credits alone + deploys → likely exhausts 300; Personal near/over 1,000 credits depending cache/image usage | $9–extra credits (bandwidth heavy) |
| 10,000 visitors/day | 75,000 | 2,250,000 | 33,750,000 | Requests fit baseline but >100k/day on spikes/crawlers → 1027 failures; 10 ms CPU fails | **≈$5.00–$6.05**: requests included; CPU over 30M by 3.75M = $0.075 (at 25 ms CPU → +$0.525); Response Store DO requests over 1M by 3.5M ≈ +$0.53; R2 cache within free 10GB; Images ~<5k unique transformations free | 300 credits exhausted in days/weeks; Personal 1,000 credits likely exhausted by bandwidth (450–900GB/month equivalent credits = 4,500–18,000 credits at 10–20 credits/GB) → far above $10 total | Likely **far above $10/month** due bandwidth credits; not viable under budget without major image/CDN changes |

Notes:
- Free HTTP traffic beats CPU cost: network wait on Supabase/Resend does not count toward CPU, but React SSR, auth/session checks, Zod parsing and admin pages do. Cloudflare documents typical auth/SSR/parsing workloads at ~10–20 ms CPU; Free's 10 ms hard cap is a per-invocation hazard (error 1102), not an average allowance.
- Workers Paid $5 includes 10M requests and 30M CPU-ms account-wide; if spend limit is set to $5 overage, absolute worst-case bill is ~$10/month before Worker invocations are blocked (error 1103, which can cause an outage). Set a lower cap + billing alerts knowing it blocks traffic at the threshold. No purchase is authorized yet.
- Workers Paid's account-wide plan also includes KV/DO/R2 free allowances used by caching; Response Store self-contained mode needs R2 + SQLite Durable Object; verify all binding usage on the real account before relying on the estimate.
- **Supabase constraints unaffected:** Free DB 500 MB (prod 40 MB used), egress 5 GB/month (prod 0.56 GB used), 50k MAU (864 used), 1 GB storage; Cloudflare does not change them. Avoid serving all Supabase images directly without Cloudflare image caching, or Supabase egress will become the first limit.
- **Resend constraints unaffected:** free quota (100/day / 3,000/month); existing outbox guard 75/day (hard cap 90) and reserved-domain filtering remain required. Workers Paid/Free do not change Resend quota.

## 5. Recommendation

1. **Cloudflare Free is not recommended for this production app.** It can technically run the prototype on `$0` (static assets free, 100k requests/day), but the 10 ms CPU/request hard cap is likely to fail React SSR/auth/server actions/admin moderation pages under real use, and 100k/day has no graceful degradation (error 1027). It is acceptable only for a low-traffic trial after measuring real CPU <10 ms in all critical flows.
2. **Cloudflare Workers Paid ($5/month) is the preferred Cloudflare plan** if migrating. It fits comfortably within the $10/month total budget at all three traffic estimates (~$5–$6/month up to 10k daily visitors with conservative CPU assumptions), removes the 10 ms CPU cap (30 s default; can raise to 5 min), and includes 10M requests + 30M CPU-ms. Use a spend limit (e.g. $5 overage → $10 max) plus billing alerts, accepting that hitting the limit blocks invocations. Netlify Personal ($9) is unlikely to stay under $10 at 1k–10k daily visitors due bandwidth credits, and Netlify Free's 15-credit deploys are already constraining release cadence (42 credits left this cycle).
3. **Is migration worth doing?** Yes for long-term cost/reliability if you accept vinext is still beta and budget ~1–2 focused engineering days for the items below. At current small traffic, you can postpone migration and continue Netlify Free with strict manual/batched deploys; at >500–1,000 daily visitors, bandwidth credits make Netlify significantly more expensive than $5 Cloudflare Workers Paid. Do not rush a DNS switch without staging verification on Linux/Cloudflare preview.
4. **Required modifications before production cutover (not done in this spike):**
   - Replace Netlify scheduled function with Cloudflare Cron Trigger (`*/5 * * * *`) + scheduled handler/auxiliary cron Worker calling `/api/cron/email` with `CRON_SECRET`.
   - Configure a shared cache adapter (`responseStoreAdapter()` recommended, or Workers Cache + KV `kvDataAdapter()`); add cache bindings/auxiliary Worker and `purgeBatchWindow` if using edge purge; validate `revalidateTag(..., { expire: 0 })` behavior.
   - Enable Cloudflare Images optimizer (`imagesOptimizer()` + `IMAGES` binding) or add image caching/proxy; test CJK-free poster/still/avatar optimization and quota fallback.
   - Replace/disable local email file sink on Workers (keep for Node local dev; for Cloudflare preview use no-op/Resend-disabled local capture or a non-fs buffer).
   - Move env/config to `cloudflare.config.ts` bindings + Worker secrets; set `APP_ENV=production`, production Supabase URL/key, `CRON_SECRET`, feedback salt, YouTube secrets, Resend production secrets only in Cloudflare; keep dev/test values isolated.
   - Configure custom domains/routes for apex + `www` 301, preserve security headers/CSP, verify `www` redirect, `/robots.txt`, `/sitemap.xml`, canonical URLs, Supabase Auth redirect URLs.
   - Add GitHub Actions deployment workflow (Cloudflare API token/OIDC, `vinext-cloudflare deploy` / `cf deploy`), keep Netlify workflow intact during transition; verify uploads, moderation, authorization/YouTube flows on a Cloudflare staging hostname using the isolated dev/test Supabase project before production.
   - Note Windows local development: vinext builds/previews fine locally in workerd; OpenNext does not build locally without symlink privileges (Linux CI/WSL needed).
5. **Zero-downtime migration and rollback plan (document only; not executed):**
   - Keep `indiesociety.online` on Netlify untouched. Build and deploy the Worker to `*.workers.dev` (and later a test custom hostname) with isolated dev staging DB; run read-only/synthetic smoke checks; do not send real email.
   - For a production-like Cloudflare staging check, use separate Worker secrets with dev/test Supabase and `EMAIL_DELIVERY_MODE=disabled`, Supabase Auth allow-list test host, verify all critical flows.
   - Prepare Cloudflare account/zone: add `indiesociety.online` as a Cloudflare zone (nameserver change at Porkbun is the cutover), mirror all existing DNS records (A/CNAME/MX/TXT/SPF/DKIM/DMARC/verification), then attach Worker custom domains/routes for apex and www. Lower DNS TTL to 300s a day before cutover. Keep Netlify site/config/deploys intact for rollback.
   - Cut over off-peak by changing Porkbun nameservers to Cloudflare (or switching apex/www records if already Cloudflare-managed); monitor `/api/health` (`environment: production`), CSP, login, film/series pages, admin, analytics, cron (`/api/cron/email`), Resend outbox, Supabase metrics, and Worker errors/CPU.
   - Rollback: change nameservers/DNS back to Netlify (or point apex A back to Netlify `75.2.60.5` and `www` CNAME to `indie-society.netlify.app`; TTL low) and verify with read-only `smoke:prod` + manual login/page checks. No database migration is required for this hosting move; Supabase production stays unchanged. Keep both platforms configured for at least one billing cycle; do not delete Netlify site or DNS backups until stable.
6. **Manual account setup required (no purchases made):**
   - Cloudflare account + add zone `indiesociety.online`; import/verify all DNS records before nameserver change.
   - If choosing Workers Paid: explicitly approve and enable the $5/month Workers Paid plan; configure account spending limit and billing alerts; account-wide limits affect all Workers.
   - Enable Workers Subdomain (`workers.dev`), create API token / GitHub OIDC deployment credential, store Worker secrets (`SUPABASE_SECRET_KEY`/`SERVICE_ROLE_KEY`, `CRON_SECRET`, `FEEDBACK_RATE_LIMIT_SALT`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, YouTube OAuth client/secret/encryption key) in Cloudflare, and set public vars in `cloudflare.config.ts`.
   - Provision R2 bucket + SQLite Durable Object (Response Store) or KV namespace (data cache) if chosen; verify free/included quotas.
   - Enable Cloudflare Images transformations (free 5,000 unique/month) and monitor quota/error-9422 fallback.
   - Configure cron trigger and test scheduled invocation; verify Resend domain remains valid.
   - Keep existing Supabase production untouched; add only temporary preview origins to Supabase Auth redirect allow-list if testing Cloudflare custom preview hosts; remove afterwards if not needed.
   - At cutover, update Porkbun nameservers; retain Netlify for rollback and verify live health/features before removing old platform.

## 6. Prototype artifacts (local branch only)

Branch `spike/cloudflare-workers-migration` contains the non-destructive vinext Cloudflare prototype:
- `package.json` scripts (`dev:vinext`, `build:vinext`, `start:vinext`, `deploy:vinext`), dependencies (`vinext`, `@vinext/cloudflare`, `react-server-dom-webpack`, Vite 8, `@cloudflare/vite-plugin`, `cf`, Tailwind PostCSS), `type: module`.
- `vite.config.ts` (`vinext()` + Cloudflare Vite plugin).
- `cloudflare.config.ts` (Worker name `indie-society-cf-prototype`, assets, `compatibilityDate: 2026-12-24`, env bindings/secrets names).
- `postcss.config.mjs` (Tailwind PostCSS for vinext; Turbopack rule not used by Vite).
- `pnpm-workspace.yaml` allows `workerd` build; `.gitignore` ignores `/dist/`, `.vinext/`, `.cloudflare/`, `.dev.vars*` (local dev vars are gitignored and not committed).
- No Netlify files, Next config, app code, database migrations, DNS, or production config were modified; no production deploy/purchase occurred.

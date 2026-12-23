# Indie Society — Deployment Guide (Vercel + Supabase)

This guide prepares a production deployment. Deployment itself should only be performed by the project owner (do not deploy without explicit authorisation).

## 1. Supabase production project

1. Create (or use) a Supabase project. Note its **Project URL**, **publishable key** (`sb_publishable_…`) and, for tooling/tests only, its legacy **service_role** key.
2. **Apply migrations** in order (`supabase/migrations/`):
   ```bash
   # Option A — Supabase CLI
   supabase login
   supabase link --project-ref <PROJECT_REF>
   supabase db push

   # Option B — Management API token (local tooling)
   # .env.local: SUPABASE_ACCESS_TOKEN=sbp_..., SUPABASE_PROJECT_REF=<ref>
   pnpm db:push
   ```
   `pnpm db:push` records applied migrations in `supabase_migrations.schema_migrations` (same version/name convention as the CLI) and skips already-recorded files.
3. **Seed reference data** (genres + empty settings; contains no films/users):
   ```bash
   pnpm db:seed
   ```
   Never run `pnpm seed:dev` against production — it refuses non-local URLs by design.
4. **Storage buckets** are created by `20261223090300_storage.sql`: `avatars` (public), `submission-media` (**private**), `film-posters` (public), `film-stills` (public), with MIME limits and storage RLS policies. Verify in Dashboard → Storage that `submission-media` is **not** public.
5. **Authentication settings** (Dashboard → Authentication):
   - URL Configuration → **Site URL**: `https://your-domain` (production).
   - **Redirect URLs**: `https://your-domain/**` and `http://localhost:3000/**` (if local dev uses the same project).
   - Providers → Email: enabled; **Confirm email** enabled (`mailer_autoconfirm=false` for production so verification/reset emails are required).
   - Password minimum length: 8 or more.
   - Emails → **Custom SMTP**: strongly recommended. The built-in sender is rate-limited (2/hour) and not suitable for real users. Configure your SMTP provider (Resend, Postmark, SES, etc.) in Supabase Auth; no SMTP secrets belong in this repository.
   - Optional: edit the confirmation/reset email templates to mention Indie Society and link to `/verify-email` if desired.
   - Google/OAuth is not implemented in Phase 1.
6. **Administrator bootstrap**: after deploying, sign up + verify the first admin account, then run locally `pnpm admin:grant --email you@example.com` against the production project's URL and service-role key in your local `.env.local` (see `docs/ADMIN_SETUP.md`). Remove the service-role key from any deployed environment.

## 2. Vercel project

1. Import the repository into Vercel (Framework preset: **Next.js**, Node.js 22 LTS, build `pnpm build`, install `pnpm install --frozen-lockfile`, output auto-detected).
2. Environment variables (Production + Preview as appropriate):
   | Name | Value | Notes |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | public |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | public, safe with RLS |
   | `NEXT_PUBLIC_SITE_URL` | `https://your-domain` | canonical origin for metadata/sitemap/auth redirects |
   | `NEXT_PUBLIC_CONTACT_EMAIL` | real operator email | optional; `/contact` warns when blank |
   | `NEXT_PUBLIC_SOCIAL_*` | real URLs | optional; blank is not rendered |
   **Do not add** `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN` or Supabase secret keys to Vercel — the runtime application never uses them and they must never reach the browser.
3. Supabase redirect URLs must include the Vercel production domain (`https://your-domain/**`). Preview deployments use their own domains; add specific preview domains or test auth on production/one stable preview URL. `NEXT_PUBLIC_SITE_URL` should be the production domain for the production deployment.
4. Deploy. Vercel builds with Next.js 16/Turbopack; the `proxy.ts` session refresh runs on requests (Node.js runtime).

## 3. Post-deployment verification checklist

Run these against the deployed URL with a **fresh test account**, not the production admin account:

- [ ] `/` loads; hero, empty states and footer render without console errors.
- [ ] `/signup` creates an account and a verification email arrives (with custom SMTP); opening the link reaches `/auth/callback` and signs in. If email is not configured yet, do not invite real users.
- [ ] `/logout` works; `/dashboard` redirects anonymous users to `/login?next=%2Fdashboard`.
- [ ] Filmmaker profile activation works (`/dashboard/filmmaker`), profile page `/filmmakers/<username>` loads.
- [ ] Submit a test film with poster + stills; verify uploads land in private `submission-media` and a direct public URL fails; save draft, reload, resume; submit; verify `/submit` policy notice and mandatory AI declaration cannot be bypassed.
- [ ] Moderator account: `/admin/submissions`, approve/request changes/reject with AI violation category; filmmaker sees notification and feedback only (not private notes).
- [ ] Publish an approved film; verify `/films`, `/films/<slug>`, `/filmmakers/<username>`, `/sitemap.xml` include it and poster/stills load through `next/image` (requires `*.supabase.co` remote pattern already configured). Unpublish; verify 404 from `/films/<slug>` and removal from sitemap.
- [ ] Video embedding: add a YouTube/Vimeo viewing URL and a direct MP4 URL to a test film; verify inline playback on the film page, trailer dialog, and external fallback for other sites.
- [ ] Feature a film and set spotlight as admin; verify homepage; verify moderator API/RPC calls to feature are rejected.
- [ ] Reports: submit as a member, triage as moderator, verify reporter notification and target stays live unless separately unpublished.
- [ ] `robots.txt` disallows `/admin`, `/dashboard`, `/submit`, auth routes; private pages have `noindex`.
- [ ] Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db` (with service key locally), `pnpm build`, and E2E against a staging/local instance where possible.
- [ ] Confirm no server secrets appear in client bundles: e.g. search the deployed JS chunks for `SUPABASE_SERVICE_ROLE_KEY` / the legacy service key value (should never appear). The app only reads `NEXT_PUBLIC_*` in client code.
- [ ] Confirm legal pages have been reviewed and operator details/contact email inserted before public launch.

## 4. Database migration deployment workflow

- Create changes as new timestamped SQL files in `supabase/migrations/` — never edit migrations already applied to a shared project.
- Apply forward migrations in order. Do not reset or drop production data. Fetch order is filename sort order.
- Functions used by the app: `submit_film_for_review(uuid, boolean)`, `moderate_film(uuid,text,text,text,text,text)`, `set_film_publication(uuid,boolean,text,jsonb)`, `set_film_featured(uuid,boolean,integer)`, `set_featured_filmmaker(uuid)`, `review_film_revision(uuid,text,text,text,text,jsonb,text)`, `moderate_report(uuid,text,text)`, `admin_set_user_role(uuid,text)` — all granted to `authenticated` only (except read helpers to anon/authenticated) and guarded internally.
- Policy changes and RLS changes also go through migrations, so the schema and repository stay in sync.

## 5. Vercel-specific notes & limits

- `next.config.ts` allows remote images only from `*.supabase.co/storage/v1/object/public/**`. If you use a custom Supabase storage domain, add it there.
- `NEXT_PUBLIC_SITE_URL` must be the public HTTPS origin in production so canonical URLs, sitemap, Open Graph and Supabase auth redirects are correct.
- Serverless function limits are far below anything the app needs: DB operations are short; media processing is client-side validation only (no server image processing or video transcoding).
- No video files are stored in Supabase in Phase 1; no large-upload limits need raising (images capped at 10 MB, avatars at 5 MB).
- Rate limiting for reports is enforced in the database; Supabase Auth handles auth rate limits; consider adding platform-level rate limiting/WAF and CAPTCHA before large public launch.
- Transactional submission notifications are in-app only; integrating an email provider (e.g. Resend) is a Phase 2 task.

## 6. Rollback / incident notes

- Unpublish any content issue immediately from `/admin/films` or the submission review page (removes public copies and visibility).
- Demote compromised admin accounts from `/admin/users` with another admin account; rotate service-role/access tokens in Supabase Dashboard if leaked (the running app never needs them).
- Database changes: apply a new corrective migration; do not rewrite applied migrations. Restore from Supabase backups only when necessary.
- Audit entries are immutable by design; do not attempt to edit them.

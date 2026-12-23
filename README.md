# Indie Society — Phase 1

**Independent cinema deserves to be seen.**

Indie Society is a community-driven home for independent filmmakers and independent cinema, built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase (Postgres, Auth, Storage, RLS)** and **shadcn/ui-style Radix primitives**, in a dark editorial visual direction called **The Digital Darkroom**.

Phase 1 is a complete, working vertical slice: real authentication, profiles, filmmaker onboarding, a five-step film submission workflow with private uploads and saved drafts, human moderation with revisions and an append-only audit trail, publication controls, featured placement, discovery, filmmaker pages, watchlist, reporting and in-app notifications.

> **Official policy — No AI-Generated Visuals.** Films or submitted artwork containing generative AI-created visuals are not eligible for publication. A mandatory, never-preselected declaration is enforced server-side (schema + RPC + DB triggers). See [docs/AI_VISUALS_POLICY.md](docs/AI_VISUALS_POLICY.md) and `/submission-guidelines#no-ai-visuals`.

---

## What is implemented

### Public experience
- **Homepage** (`/`) — cinematic hero (a real featured film if one exists, otherwise an original typographic editorial composition), featured selections, recently added, genre browsing, filmmaker spotlight (admin-selected), submission call-to-action.
- **Film discovery** (`/films`) — server-side search by title or filmmaker, genre/decade-bucket/year/runtime filters and five sort orders, validated URL parameters, pagination, loading skeleton and error boundary. Only approved **and** published films are ever queried.
- **Film pages** (`/films/[slug]`) — cinematic header, poster, stills, synopsis, credits, content notes, filmmaker link, related films, JSON-LD, canonical/OG/Twitter metadata and **in-page video playback**:
  - YouTube / Vimeo viewing links and trailers play in privacy-enhanced embedded players on the film page (nothing loads from the provider until the viewer presses play).
  - Direct `https://` MP4 / WebM / OGV links play with a native HTML5 `<video>` player on the film page.
  - Non-embeddable URLs (e.g. a film's own website) remain clearly labelled external "Watch film" links. Indie Society does not upload, host or transcode film files.
- **Filmmakers directory & profiles** (`/filmmakers`, `/filmmakers/[username]`) and **member profiles** (`/members/[username]`).
- **Policy pages** (draft for owner/legal review): `/about`, `/guidelines`, `/submission-guidelines` (with the **No AI-Generated Visuals** section), `/privacy`, `/terms`, `/contact`.
- SEO: sitemap (published films + filmmakers with published work only), robots.txt, noindex on private routes, structured data, 404s for unknown or unapproved/unpublished films.

### Accounts and roles
- Email/password **signup, email verification, login, logout, forgot password, password reset** using Supabase Auth SSR (`@supabase/ssr`) with cookie sessions refreshed in `proxy.ts`.
- Roles: `member` → self-service `filmmaker` activation → `moderator` / `admin` granted only through trusted administrator operations.
- Dashboard: overview with live counts and profile completion, My films with status filters, filmmaker profile editor/activator, watchlist, notifications, settings (profile, avatar upload, social links, password reset link, sign-out), documented manual account-deletion request process.

### Submissions
- Five-step wizard at `/submit`: basic information → credits → media & links (poster + up to 8 stills to private `submission-media`) → rights, content & **No AI-Generated Visuals** declarations + optional creative-process notes → review & submit.
- Drafts persist in Postgres, resume after reload, can be deleted; all uploads validated for MIME, extension, size and image dimensions.
- State machine: `draft → pending_review → approved | changes_requested | rejected`; `changes_requested → pending_review`; publication is a separate step.
- Approved films cannot be edited directly. Owners propose **revisions** (`/submit/[id]?revision=1`) which stay private until a moderator approves them.

### Moderation (`/admin`, staff only)
- Live counts overview, filterable queue, full review page (private media via short-lived signed URLs, declarations, creative-process notes, links, history, audit trail).
- Decisions: approve, request changes (feedback required), reject (feedback required) with an optional **violation category** including **AI-generated visual content** (only with rejection).
- **Publish / unpublish**: publishing copies approved poster/stills to public buckets (`film-posters`, `film-stills`); unpublishing hides the film and removes public copies while keeping the record.
- **Featured placement** and homepage **filmmaker spotlight** — administrators only.
- Append-only **audit log** (`/admin/audit`) protected by a DB trigger.
- **Reports queue** (`/admin/reports`) with status + resolution notes; reporters are notified in-app. Reports never auto-remove content.

### Community foundation
- Watchlist (`/dashboard/watchlist`) with toggle buttons on film pages.
- Reporting films and filmmaker profiles (private to reporter + staff), including reason **Suspected AI-generated visuals**; rate-limited in the database.
- In-app notifications for submission received, changes requested, approved, rejected, published, unpublished, revision decisions, role changes, report updates.
- **No ratings/reviews UI** in Phase 1 (a locked-down `ratings` table foundation exists; ratings are private to the rater and staff and never shown publicly).

### Security
- RLS enabled on **every** application table; explicit column-level grants keep privileged columns (`profiles.role`, moderation status, publication fields, featured flags, policy metadata) out of ordinary clients' reach.
- Database triggers enforce invariants (draft-only owner edits, immutable audit logs, policy declaration metadata, ownership).
- All privileged operations are `SECURITY DEFINER` RPCs that re-check `auth.uid()` and the caller's role, then write audit + notification records atomically.
- Storage: private `submission-media` (owner + staff only), public `avatars`, `film-posters`, `film-stills` written only by authorised staff.
- Server-only service credentials are **never** used by the running web app and never prefixed `NEXT_PUBLIC_`.
- Policies are draft documents requiring owner legal review before public launch.

---

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16.5 (App Router, Server Components, Server Actions, Turbopack) |
| Language | TypeScript 5 (strict) |
| UI | Tailwind CSS 4, Radix UI primitives (shadcn/ui conventions), Lucide icons |
| Validation | Zod 4, React Hook Form + `@hookform/resolvers` for auth forms |
| Backend | Supabase: PostgreSQL 17, Auth (GoTrue), Storage, PostgREST, RLS |
| Supabase SDK | `@supabase/supabase-js` 2.121, `@supabase/ssr` 0.12 |
| Tests | Vitest, React Testing Library, Playwright |
| Package manager | pnpm 12 |
| Hosting target | Vercel + hosted Supabase |

---

## Getting started

```bash
pnpm install
cp .env.example .env.local
# fill NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
pnpm dev
```

Open http://localhost:3000.

### Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | client | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | client | Publishable API key (`sb_publishable_…`), safe in the browser with RLS |
| `NEXT_PUBLIC_SITE_URL` | client/server | Canonical origin (`http://localhost:3000` locally) |
| `NEXT_PUBLIC_CONTACT_EMAIL` | optional | Real operator contact email; `/contact` shows an honest warning while blank |
| `NEXT_PUBLIC_SOCIAL_*` | optional | Real social URLs only; blank values are not rendered |
| `SUPABASE_SERVICE_ROLE_KEY` | **server/tooling only** | Used by `admin:grant`, `seed:dev` and the test harness; never used by the running app, never commit |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` | **tooling only** | Used by `pnpm db:push` and `pnpm db:seed` via the Supabase Management API (alternative to Supabase CLI) |

See `.env.example` for the annotated list.

---

## Supabase setup

### 1. Project and schema
Create a Supabase project (or use an existing one) and apply the SQL migrations in `supabase/migrations/` **in filename order**:

- With the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.
- Or with a Management API access token: set `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_REF`, then run `pnpm db:push` (applies unapplied migrations and records them in `supabase_migrations.schema_migrations`).

Then apply the production-safe reference seed (genres + empty editorial settings, no films/users):

```bash
pnpm db:seed
```

Migration summary (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for details):
1. `20261223090000_platform_schema.sql` — evolves the original prototype tables into the full schema (profiles, filmmaker_profiles, films, genres, film_genres, credits, film_media, film_revisions, moderation_reviews, moderation_audit_logs, user_favorites, ratings, reports, notifications, site_settings) + views/indexes/constraints.
2. `20261223090100_functions_and_rpcs.sql` — helpers, triggers and privileged RPCs.
3. `20261223090200_rls_policies.sql` — grants + RLS policies for every table.
4. `20261223090300_storage.sql` — buckets (`avatars`, `submission-media` private, `film-posters`, `film-stills`) and storage policies.
5. `20261223090400_read_views.sql` — public read views (`filmmaker_directory`, `published_film_credits`).
6. `20261223090500_moderate_report_rpc.sql` — report triage RPC.
7. `20261223090600_service_role_grants.sql` — service_role privileges for trusted tooling.
8. `20261223090700_audit_log_fk_fix.sql` — audit log FK-maintenance fix while staying immutable.
9. `20261223090800_no_ai_visuals_policy.sql` — **No AI-Generated Visuals** policy enforcement, violation category and report reason.

### 2. Authentication settings
In Supabase Dashboard → Authentication → URL Configuration:
- **Site URL**: `http://localhost:3000` locally, your production URL in production.
- **Redirect URLs**: add `http://localhost:3000/**` and `https://your-domain/**` (the app redirects through `/auth/callback?next=…`; only same-origin relative `next` targets are accepted).
- Keep email confirmation enabled (`mailer_autoconfirm=false`) for real deployments. Password minimum length is 8.
- Supabase's built-in email sender is heavily rate-limited (2 messages/hour on the hosted default). Configure **custom SMTP** (Authentication → Emails) before inviting real users; otherwise verification/password-reset emails may not arrive.
- Google OAuth is **not** implemented in Phase 1.

### 3. Storage
The storage migration creates all four buckets with size/MIME limits (`jpeg/png/webp` only, no SVG). No manual bucket setup is required. Keep `submission-media` **private**.

---

## Development data (local only)

- `supabase/seed.sql` — safe reference data only (genres + empty settings). Applied by `pnpm db:seed`.
- `ALLOW_DEV_SEED=1 pnpm seed:dev` — creates one clearly labelled fictional filmmaker and fictional film (`[DEV SAMPLE] …`) with original geometric placeholder artwork for local UI review. **The script refuses to run unless `NEXT_PUBLIC_SUPABASE_URL` points at localhost/127.0.0.1.** Fictional films are never inserted into the hosted project. Running it again replaces the sample.
- `pnpm fixtures:generate` — regenerates the original PNG fixtures in `e2e/fixtures/` (pure geometric shapes, no AI-generated art).

---

## Admin bootstrap

See [docs/ADMIN_SETUP.md](docs/ADMIN_SETUP.md). Short version: sign up and verify the account, put `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`, then:

```bash
pnpm admin:grant --email you@example.com --dry-run
pnpm admin:grant --email you@example.com
```

The script verifies the target email is confirmed and the profile exists, grants `admin`, writes an audit entry and notification, and never exposes a web endpoint. Moderator role can then be assigned from `/admin/users` (administrators only; self-changes blocked; last administrator protected).

---

## Testing

```bash
pnpm test          # unit + component tests (Vitest + React Testing Library) — no network
pnpm test:db       # RLS / privilege / storage security tests against the linked Supabase project
pnpm test:all      # unit + DB tests
pnpm test:e2e      # Playwright end-to-end workflows against a running production build
pnpm typecheck
pnpm lint
pnpm build
```

- **Unit/component** (`tests/unit`): validation (auth, profile, film submission, AI declaration, revisions, queries, reports, moderation), URL/embed parsing (YouTube/Vimeo/direct video files), slug/username/runtime/redirect helpers, role & status state machines, rendered UI primitives.
- **Database security** (`tests/db/rls.test.ts`): real signed-in JWTs against the linked Supabase project. Proves members cannot read other users' drafts/storage, cannot moderate/approve/publish/feature, cannot change their role, cannot insert credits on another filmmaker's film, cannot read private moderation notes; owners cannot bypass moderation; moderators can moderate but not feature; admins can feature/change roles; audit logs are immutable; ratings/favorites/reports are owner/staff-only; AI declaration is required at submit/approval/publish/revision stage; moderators can reject with the AI-generated visuals category; reports for suspected AI-generated visuals work. Test accounts/films are cleaned up in `afterAll`. Because audit logs are append-only, their records remain with null actor/film references after test cleanup (safe; purgeable only by the project owner via SQL maintenance).
- **End-to-end** (`e2e/phase1.spec.ts`, serial): Workflows A–F (registration + verification + profile edit; filmmaker onboarding; submission wizard with uploads, draft resume and submit including AI declaration gate; moderation request-changes → feedback → resubmit → approve → publish; discovery + watchlist + embedded Vimeo/direct MP4/Trailer playback + reports; security boundary checks) plus a **No AI-Generated Visuals** rejection workflow and responsive overflow checks at 320/390/768/1440/1920 px with screenshots saved to `.local/screenshots/`.

### Notes for running E2E
- Start the production build first: `pnpm build && pnpm start --port 3000`.
- E2E accounts use `@indiesociety.test` addresses and are deleted afterwards. The E2E harness creates accounts via the Admin API, then exercises the real `/auth/callback` verification route with a Supabase-generated token, because the hosted project's built-in email sender cannot deliver to arbitrary test inboxes. (Set `E2E_UI_SIGNUP=1` only if custom SMTP/rate limits allow real signup email delivery; the real signUp action is still exercised by the app.)
- `SUPABASE_SERVICE_ROLE_KEY` is required in `.env.local` for the test harness only.

---

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — application, auth, DB, permissions, storage, moderation, policy and video embedding design.
- [docs/ADMIN_SETUP.md](docs/ADMIN_SETUP.md) — first administrator, roles, moderation queue, publishing, featuring, reports, audit.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Vercel + Supabase production setup and verification.
- [docs/AI_VISUALS_POLICY.md](docs/AI_VISUALS_POLICY.md) — policy wording, enforcement points and change procedure.
- [docs/PHASE_2_ROADMAP.md](docs/PHASE_2_ROADMAP.md) — future enhancements.
- [docs/DEVELOPMENT_HANDOFF.md](docs/DEVELOPMENT_HANDOFF.md) — current verified state, remaining owner actions and known limitations.

---

## Known limitations (Phase 1)

- No video file hosting or transcoding: playback is embedded from YouTube/Vimeo or streamed from a filmmaker-supplied direct MP4/WebM/OGV URL. Arbitrary websites cannot be embedded and remain external links.
- No transactional email provider for submission notifications (in-app records only). Supabase Auth handles verification/reset emails; configure custom SMTP for reliable delivery.
- No public ratings/reviews UI, comments, follows, festivals or payments yet.
- Account deletion is a documented manual request process (no automated self-service).
- Policy pages are initial drafts requiring legal/owner review; operator legal details and contact email must be supplied before launch.
- Local Supabase (Docker/WSL) was not available in the build environment, so verification was done against the linked hosted Supabase project; `pnpm seed:dev` is written for local instances and was not executed here.

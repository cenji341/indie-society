# Indie Society — Development Handoff

## Current status
Phase 1 is implemented and verified end-to-end against the linked hosted Supabase project (`indie-society`). The app is buildable, tested (unit, component, DB security, Playwright E2E, responsive) and ready to run locally or deploy following `docs/DEPLOYMENT.md`.

- Branch: `main`
- Commits: `600a612` (Phase 1 foundation), `84e4c8d` (No AI-Generated Visuals policy, inline video playback, hardening/tests), `701d88a` (Phase 1 documentation, scripts, env template), plus this handoff update
- Working tree: clean after the final commit on `main`
- Remote: none configured for this new repository (not pushed)
- Hosted database state at handoff: reference data only (10 genres, empty `featured_filmmaker` setting); zero users, films, reports, storage objects or audit rows. Test-generated audit rows were purged via owner SQL maintenance with the immutability trigger re-enabled; this is not an application-feature path.
- Stack: Next.js 16.5.3 (App Router, Turbopack), React 19.3.1, TypeScript 5 (strict), Tailwind CSS 4.3.3, Supabase JS 2.121.0 + Supabase SSR 0.12.7, Zod 4.6.7, React Hook Form 7.94.0, Vitest 5.1.2, Playwright 1.66.1, pnpm 12.30.1
- Node: 26.14.0 on the build machine (Node ≥ 20.9 required by Next 16; Node 22 LTS recommended for Vercel)

## Completed work
1. **Foundation and design system** — The Digital Darkroom tokens (`app/globals.css`), Fraunces + Inter via `next/font`, responsive layout shell, header/nav/mobile drawer/footer, UI primitives (`components/ui`), branded 404/error boundaries.
2. **Database + RLS** — 9 migrations in `supabase/migrations/` applied to the hosted project and recorded in `supabase_migrations.schema_migrations`: 15 public tables, 4 views, constraints/triggers, RLS policies for every table, explicit column grants, 4 storage buckets and 12 storage policies, append-only audit log, privileged RPCs, seed genres/settings.
3. **Authentication** — Supabase SSR cookie sessions (`proxy.ts` refresh + `lib/supabase/server.ts`), email/password signup/login/logout, email verification callback (`/auth/callback` for PKCE code and `token_hash`), forgot/reset password, resend verification, protected server-side routes (`requireUser`, `requireStaff`, `requireAdmin`), safe `next` redirects, React Hook Form + Zod forms.
4. **Profiles & roles** — auto profile creation trigger, unique usernames, member/filmmaker/moderator/admin, self-service filmmaker profile activation/deactivation (role sync trigger), protected role column, member & filmmaker public pages, profile settings, avatar upload (public bucket), social/website links (https only), role management admin-only RPC.
5. **Public experience** — home (editorial hero with real featured film or branded fallback; featured; recently added; genre grid from DB; admin-selected filmmaker spotlight or invitation; submission CTA; footer), film discovery (server-side search by title/filmmaker, genre, year, runtime buckets, 5 sorts, pagination, URL-validated params, error/loading states), film detail (cinematic header, synopsis, credits, production/release info, stills, content notes, related films, filmmaker card, canonical/OG/Twitter + Movie/VideoObject JSON-LD), filmmaker directory/search, member profiles, about/guidelines/submission-guidelines/privacy/terms/contact (draft policies flagged for review), sitemap, robots.txt, branded 404s (real HTTP 404 for unknown/unpublished films).
6. **Dashboard, submissions & drafts** — dashboard overview (live counts, profile completion, feedback, quick links), My films status-filtered list, owner film detail + timeline/feedback/artwork/declaration view, draft deletion, 5-step wizard (basic info → credits → media & links → declarations/creative notes → review & submit), private Supabase Storage uploads with client + server validation (JPEG/PNG/WebP, 10 MB, dimensions, max 8 stills, SVG rejected, generated object keys, owner-folder enforcement), draft persistence + resume, server-enforced submission state, revision proposals for approved films (one pending per film, withdrawn/edited by owner), approved content stays stable until revision approval.
7. **Moderation** — live-count `/admin` overview, filterable queue, full review workspace (signed URLs for private media, all submission fields, declarations, creative-process notes, revision preview, history, audit trail), decisions (approve / request changes with required feedback / reject with required feedback + optional violation category incl. **AI-generated visual content**), private notes vs filmmaker feedback, publish/unpublish with public storage copies creation/removal and rollback, admin-only featured placement + order + homepage spotlight, reports queue with status/resolution notes + reporter notifications, immutable audit log page.
8. **Official No AI-Generated Visuals policy** — policy v`2026-12-23.1`; statement/declaration constants (`lib/policy/ai-visuals.ts`); statement on About and Submission Guidelines; prominent **No AI-Generated Visuals** section with prohibited/permitted examples and human-review explanation on `/submission-guidelines#no-ai-visuals`; policy panel shown before the submission wizard begins; mandatory never-preselected declaration in wizard Step 4 enforced server-side and in DB (columns, constraints, triggers, submission RPC, revision approval RPC); policy version + confirmation timestamp stored; optional creative-process notes (moderators only); moderation violation category (reject only); report reason “Suspected AI-generated visuals”; human review only — no automated detection score used; terms/privacy/guidelines updated. See `docs/AI_VISUALS_POLICY.md`.
9. **Embedded video playback** — film viewing URLs play on the film page: YouTube/Vimeo via privacy-enhanced click-to-play iframe (no provider request until play), direct `.mp4`/`.webm`/`.ogv` https URLs via native HTML5 `<video>`; trailers embedded in an accessible dialog with visible Close button and Escape support; clearly labelled external fallback for non-embeddable URLs (e.g. official websites). JSON-LD VideoObject included. No video file upload/hosting/transcoding (out of Phase 1 scope).
10. **Community foundation** — favorites/watchlist (add/remove, `/dashboard/watchlist`, DB persisted, auth-gated), reports (film + filmmaker, private, validated, DB rate limit 10/hour + one open report per reporter/target), in-app notifications with read/unread/mark-all/open action, account settings with avatar upload/removal, social links, sign out, password reset via email, documented manual account deletion.
11. **SEO/accessibility/performance** — metadata everywhere, noindex private routes, sitemap, robots, structured data, semantic HTML, skip link, labelled controls/errors, focus-visible ring, Radix dialogs, reduced-motion CSS, Server Components by default, lazy images, pagination, DB indexes.
12. **Tooling & docs** — `scripts/db-push.mjs` (idempotent migration runner with migration history), `scripts/db-seed.mjs` (safe reference seed), `scripts/grant-admin.mjs` (verified/audited/idempotent local admin bootstrap), `scripts/seed-dev.mjs` (fictional dev data, refuses non-local URLs), `scripts/generate-fixtures.mjs` (original geometric test images), `.env.example`, README, docs (`ARCHITECTURE`, `ADMIN_SETUP`, `DEPLOYMENT`, `AI_VISUALS_POLICY`, `PHASE_2_ROADMAP`, this handoff).

## Test results (final local run)
| Suite | Command | Result |
| --- | --- | --- |
| TypeScript | `pnpm typecheck` | pass (0 errors) |
| ESLint | `pnpm lint` | pass (0 errors/warnings) |
| Unit + component | `pnpm test` | **72 passed** (4 files: utils, permissions, validation/URL/embed/policy, RTL components) |
| DB security (linked Supabase) | `pnpm test:db` | **20 passed** (RLS, privilege escalation, storage isolation, AI policy declaration/rejection/report, policy version parity) |
| Playwright E2E | `pnpm test:e2e` | **8 passed** (Workflows A–F + AI policy rejection + responsive 320/390/768/1440/1920 overflow checks) |
| Production build | `pnpm build` | pass |

Notes:
- E2E uses the hosted project's Admin API to create/confirm test accounts (`*@indiesociety.test`) and cleans them up (including storage objects) in `afterAll`. The `/auth/callback` verification route is exercised with a real Supabase-generated token. Fictional films are never seeded via the app/test harness into the hosted project after cleanup.
- Because audit logs are intentionally immutable, test runs leave audit rows with null film/actor references. Purge only via owner SQL maintenance if desired (`alter table ... disable trigger moderation_audit_logs_immutable; ...; enable trigger`) — never as an application feature.
- `scripts/seed-dev.mjs` was verified to refuse the hosted project; it has not been executed against a local Supabase instance (no local Docker/WSL on build machine).

## Environment configuration required
- In `.env.local` (gitignored):
  - `NEXT_PUBLIC_SUPABASE_URL=https://npxhpftsogmnwakgfrkz.supabase.co`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<hosted publishable key>`
  - `NEXT_PUBLIC_SITE_URL=http://localhost:3000`
  - Server/tooling only: `SUPABASE_SERVICE_ROLE_KEY` (legacy service_role secret; needed by `admin:grant`, `test:db`, `seed:dev`), `SUPABASE_ACCESS_TOKEN` (Management API token for `db:push`/`db:seed`), `SUPABASE_PROJECT_REF=npxhpftsogmnwakgfrkz`.
- Hosted Supabase Auth config already updated: `uri_allow_list = http://localhost:3000/**`, password min length 8, `mailer_autoconfirm = false` (email verification required). The built-in SMTP sender is rate-limited; configure custom SMTP before inviting real users.
- The actual keys live only in `.env.local` / `.local` (both gitignored) and were not committed.

## Remaining tasks / owner actions (external)
1. **Custom SMTP** for Supabase Auth emails (verification + password reset) — built-in sender is rate-limited (2/hr) and not deliverable to arbitrary test inboxes.
2. **Transactional email provider** (e.g. Resend) for submission notifications — currently in-app notifications only; architecture ready (documented).
3. **Legal/owner review** of policy pages (operator legal entity, address, contact email, jurisdiction, age limits, retention); set `NEXT_PUBLIC_CONTACT_EMAIL` etc.
4. **Production deployment** (Vercel + Supabase): follow `docs/DEPLOYMENT.md`; set environment variables, redirect URLs, run post-deploy verification; do not deploy without owner authorization.
5. **First administrator** on production: signup + verify then `pnpm admin:grant --email …` locally (see `docs/ADMIN_SETUP.md`).
6. Optional: run E2E against staging; local Supabase CLI + dev seed testing.

## Known limitations / unverified items
- No video hosting/transcoding/full-film uploads; playback is embedded from YouTube/Vimeo or direct MP4/WebM/OGV URLs; arbitrary web pages are external links.
- No public ratings/reviews UI (ratings table exists, private to rater/staff only).
- Account deletion is manual via operator request (no automated self-service).
- Google/OAuth sign-in not implemented.
- No automated AI-detection scoring (by policy; human review only).
- `scripts/seed-dev.mjs` untested against local Supabase (environment lacks Docker/WSL).
- Hosted live signup email delivery (real inbox receipt) was not verified due to free-tier SMTP rate limits; the real `/auth/callback` token verification path and all authenticated workflows were verified.
- Policy pages are drafts, not legal advice, and not GDPR/COPPA-certified.

## Exact next implementation step
Configure custom SMTP in the hosted Supabase project, deploy per `docs/DEPLOYMENT.md` after owner approval, bootstrap the first administrator, and begin Phase 2 priorities (transactional notifications, reviews/ratings UI, following filmmakers, collections/search) from `docs/PHASE_2_ROADMAP.md`.

# Indie Society — Architecture

## 1. Application architecture

Indie Society is a single Next.js 16 App Router application backed by Supabase (PostgreSQL + Auth + Storage). Almost every page is a **Server Component** that queries data through the request-scoped Supabase SSR client; Client Components are used only for interactivity (navigation drawer, menus, dialogs, forms, wizard, upload controls, players).

```
Browser
  │  HTML (RSC) + minimal client JS
  ▼
Next.js (Vercel / local `next start`)
  ├─ proxy.ts               refresh Supabase session cookies, optimistic redirects
  ├─ app/(public)/          homepage, films, filmmakers, members, policy pages
  ├─ app/(auth)/            login, signup, forgot/reset password, verify email
  ├─ app/(dashboard)/       dashboard, submit wizard, watchlist, notifications, settings
  ├─ app/admin/             moderation overview, queue, review, films & featured, reports, users, audit
  ├─ app/auth/callback/     code / token_hash exchange → session cookies
  └─ Server Actions + RPCs ── business rules in the database
  ▼
Supabase project
  ├─ Auth (GoTrue)          email/password, email verification, password reset
  ├─ PostgreSQL + RLS       tables, constraints, triggers, views, SECURITY DEFINER RPCs
  └─ Storage                4 buckets with bucket-level MIME/size limits + RLS
```

### Route groups
- `app/(public)/layout.tsx` renders `SiteShell` (header + footer).
- `app/(auth)/layout.tsx` is a focused centred auth layout with the wordmark and policy links.
- `app/(dashboard)/layout.tsx` requires a signed-in user (server-side `requireUser()`), renders `SiteShell` and shows the dashboard sidebar.
- `app/admin/layout.tsx` calls `requireStaff()` (moderator or administrator only, checked server-side from the database profile) and adds staff navigation.
- `app/(public)/films/(catalogue)/` holds the catalogue page, its `loading.tsx` skeleton and `error.tsx`. The film detail route `app/(public)/films/[slug]/page.tsx` deliberately sits outside that loading boundary so `notFound()` returns a real **HTTP 404** (not a streamed 200 soft-404) for unknown, unapproved or unpublished films.
- `app/not-found.tsx`, `app/error.tsx`, `app/global-error.tsx` provide branded error states.

### Server Actions
All mutations are Server Actions (`lib/actions/*`) validated with Zod. They use the user's session client unless the public `NEXT_PUBLIC_SUPABASE_*` key is enough. **No Server Action uses a service-role key.** Privileged writes go through database RPCs which enforce the real authorisation checks. Next.js `revalidatePath` calls refresh affected server-rendered pages after mutations.

### Video embedding architecture
- `lib/validation/urls.ts → parseVideoEmbed()` allowlists YouTube (`youtube.com`, `youtu.be`, `youtube-nocookie.com`, including `watch`, `shorts`, `embed`, `live`) and Vimeo (`vimeo.com`, `player.vimeo.com`) and builds privacy-enhanced embed URLs (`youtube-nocookie.com`, `player.vimeo.com`).
- `parseViewingVideo()` returns either an iframe descriptor (YouTube/Vimeo) or a direct-file descriptor for `https://` URLs whose path ends in `.mp4`, `.webm` or `.ogv` (public https only; credentials/localhost/private IPs rejected).
- `components/films/film-player.tsx` (Client Component):
  - YouTube/Vimeo: renders a click-to-play facade over the first approved still/poster. Nothing is requested from the provider until the viewer presses play; the iframe then loads with `autoplay=1` (and `dnt=1` for Vimeo) plus an explicit external fallback link.
  - Direct file: renders a native `<video controls preload="metadata" playsinline>` with `<source src>` plus a fallback link.
- `components/films/trailer-player.tsx` embeds trailers from YouTube/Vimeo only inside an accessible dialog with a visible Close button (focus lands on Close, Escape works, focus returns to trigger).
- Non-embeddable viewing URLs remain clearly labelled external links. Indie Society does not upload, host or transcode film files.

### Observability & error handling
- Expected validation failures are returned as typed action results and displayed inline (`role="alert"` / `role="status"`).
- Unexpected failures are logged server-side (`console.error`) and rendered through error boundaries; internal database details are never shown to users.

---

## 2. Authentication flow

Supabase Auth via `@supabase/ssr`:

1. **Signup** (`/signup` → `signUpAction`): Zod validates display name, email, password confirmation and explicit Terms/Privacy acceptance. `supabase.auth.signUp` sends a verification email (Supabase Auth) with `emailRedirectTo = /auth/callback?next=/dashboard`. A database trigger `handle_new_user` creates a `profiles` row (`role = 'member'`, unique username generated from display name + random suffix) on `auth.users` insert.
2. **Email verification** (`/auth/callback` route handler): exchanges either a PKCE `code` (`exchangeCodeForSession`) or a `token_hash` + `type` (`verifyOtp`); only an allowlist of OTP types is accepted. On failure it redirects to `/login` with a generic message. `next` is validated by `safeRedirectPath` (same-origin relative path only → prevents open redirects).
3. **Login** (`/login` → `loginAction`): `signInWithPassword`; unverified-email errors are explained. On success the proxy sets HttpOnly cookies and the user is redirected to a validated `next` (default `/dashboard`).
4. **Session refresh**: `proxy.ts` creates an SSR client on each request, calls `supabase.auth.getUser()` (validates the JWT with Supabase Auth rather than trusting the cookie), refreshes cookies, and performs optimistic redirects for `/dashboard*`, `/submit*`, `/admin*`. Actual authorization is **always re-checked server-side** in layouts/pages/actions and in the database.
5. **Password reset**: `/forgot-password` calls `resetPasswordForEmail` with redirect `/auth/callback?next=/reset-password`; `/reset-password` requires a valid recovery session and calls `updateUser({ password })`, then signs out and asks the user to sign in. Dashboard settings can trigger the same email flow.
6. **Logout**: `signOutAction` clears the session server-side and redirects home; available from the account menu and settings.
7. **Resend verification**: `/verify-email` offers rate-limit-aware resend.

`lib/auth/session.ts` (`server-only`, React `cache`) exposes `getAuthContext()`, `requireUser()`, `requireStaff()` and `requireAdmin()`. They verify the user with `getUser()` and load the profile from the database; role checks use `lib/permissions/roles.ts`.

**OAuth (Google etc.) is not implemented in Phase 1.** Optional env-driven social links in the footer only render when real URLs are configured.

---

## 3. Database structure

Migrations live in `supabase/migrations/` and are applied with `supabase db push` or `pnpm db:push` (Management API). All tables use UUID primary keys (except `film_genres`/`user_favorites` composite keys), timestamptz timestamps and explicit FK/cascade behaviour.

| Table | Purpose / key columns |
| --- | --- |
| `profiles` | Public profile & role. `id` → `auth.users(id)` cascade. `username` unique (case-insensitive index + format check), `display_name`, `bio`, `avatar_path`, `location`, `website_url`, `social_links` jsonb, `role` in `member/filmmaker/moderator/admin`, timestamps. No email column. |
| `filmmaker_profiles` | Self-service filmmaker page data (`professional_name`, `biography`, `public_location`, `website_url`). `user_id` PK → profiles cascade. |
| `films` | Submission + catalogue record. `owner_id` → profiles cascade. Content fields, `poster_path` (private), `poster_public_path` (public copy), external URLs, moderation/publication state, `slug` (unique when present), featured fields, timestamps, AI declaration fields (`no_ai_visuals_confirmed`, `no_ai_policy_version`, `no_ai_confirmed_at`, `creative_process_notes`), declarations and `genre_slugs` cache. |
| `genres` | Data-driven genre taxonomy (10 seeded). |
| `film_genres` | Film ↔ genre join (composite PK, restricted genre delete, cascade film delete). Trigger keeps `films.genre_slugs` in sync. |
| `credits` | Film credits (`person_name`, `credit_type` director/writer/producer/cast/other, `display_order`, optional `profile_id`). |
| `film_media` | Stills: `storage_path` (private), `public_path` (approved copy), `alt_text`, `display_order`, unique `(film_id, storage_path)`. |
| `film_revisions` | Proposed edits to an approved film (`proposed_data` jsonb, status pending/approved/rejected/withdrawn, submitter, reviewer feedback/notes, AI declaration columns). Partial unique index: one `pending` revision per film. |
| `moderation_reviews` | Every decision row (approved / rejected / changes_requested, optional revision link, `private_notes`, `filmmaker_feedback`, `violation_category`). |
| `moderation_audit_logs` | Append-only audit (`action`, `previous_status`, `new_status`, `reason`, `metadata`). Trigger blocks UPDATE/DELETE (except FK `ON DELETE SET NULL` maintenance). |
| `user_favorites` | Watchlist. Composite PK `(user_id, film_id)`. |
| `ratings` | Five-star ratings (0–5 in 0.5 increments, explicit 0 allowed) for exactly one published film or published series per row (`film_id` XOR `series_id`). Unique per user/target, private to rater + staff; public views expose only server-computed aggregate average/count for published works. |
| `reports` | Private reports for films or filmmakers (`target_type`, `target_id`, `reason` incl. `ai_generated_visuals`, `details`, status, `resolution_notes`, `handled_by`). Partial unique index: one open/under-review report per reporter/target. |
| `notifications` | In-app notifications (type allowlist incl. submission/approval/changes/rejection/publication/revision/report/role). |
| `site_settings` | Editorial key/value settings (`featured_filmmaker`). |

### Views
- `published_films` (`security_invoker`): joins films + profiles + primary genre, exposing **only** `moderation_status='approved' AND publication_status='published'` rows, plus server-computed `rating_count`/`rating_average` aggregates from `published_work_rating_summary`. Used by the public catalogue, detail page, sitemap, filmmaker pages.
- `published_series` (`security_invoker`): approved published series with at least one approved published episode, plus `rating_count`/`rating_average` for the series as a whole (series are rated, not individual episodes).
- `filmmaker_directory` (`security_invoker`): active filmmaker profiles joined with profiles where `role='filmmaker'`.
- `published_film_credits` (`security_invoker`): credits restricted to published films.
- `my_film_feedback` (definer): exposes decisions/feedback/violation category to the film owner and staff only — **never** `private_notes`.

### Key constraints & triggers
- `films_published_requires_approval` (published requires approved + slug), `films_featured_requires_published`, `films_no_ai_declaration_recorded` / `_consistent`, `films_submitted_requires_no_ai_declaration`, `films_published_requires_no_ai_declaration`.
- `films_before_insert` / `films_before_update`: owners can only create private drafts; owners cannot alter moderation/publication/featured/slug/public-poster/policy metadata; owner edits only allowed while `draft` or `changes_requested`; confirmation metadata (`no_ai_policy_version`, `no_ai_confirmed_at`) is written by the trigger (current policy version + timestamp when confirmed, cleared when unchecked).
- `film_revisions_apply_no_ai_declaration`: derives declaration columns from `proposed_data` while pending; frozen once reviewed; adds canonical version/timestamp into jsonb.
- `sync_filmmaker_role`: inserting a `filmmaker_profiles` row promotes `member → filmmaker`; deleting it demotes `filmmaker → member` (staff roles untouched).
- `protect_profile_fields`: blocks `profiles.role` changes unless via trusted service role or explicit transaction flag.
- `reports_before_insert` / `reports_before_update`: enforces reporter = auth.uid, target must be published film / public filmmaker profile, rate-limit (10 reports/hour), no duplicate open report, resets status to open, prevents content edits after submission.
- `prevent_audit_log_mutation`: blocks all update/delete except database FK SET NULL maintenance.

### RPCs (`SECURITY DEFINER`, role re-checked from `auth.uid()`)
| RPC | Caller | Behaviour |
| --- | --- | --- |
| `submit_film_for_review(film_id, guidelines_confirmed)` | Film owner | Requires draft/changes_requested, complete fields, poster, director credit, genre, rights declarations, **current AI declaration**, guidelines; sets pending_review, slug, submitted_at; audits + notifies. |
| `moderate_film(film_id, decision, private_notes, filmmaker_feedback, reason, violation_category)` | Moderator/admin | Only pending_review. Rejection/changes require feedback; violation category only on rejection and AI category requires rejection. Updates review + audit + notification. |
| `set_film_publication(film_id, publish, poster_public_path, media_public)` | Moderator/admin | Publish only approved films with AI declaration & poster copy; stores public paths atomically. Unpublish clears public paths, featured state; audit + notify. |
| `set_film_featured(film_id, featured, order)` | **Admin only** | Only published films; order 0–10000; audit. |
| `set_featured_filmmaker(user_id)` | **Admin only** | Homepage spotlight; validates active filmmaker; audit. |
| `review_film_revision(revision_id, decision, feedback, private_notes, poster_public_path, media_public, violation_category)` | Moderator/admin | Approve requires current AI declaration; applies text/credits/genres/media; rejection requires feedback and may record category; audit + notify. |
| `moderate_report(report_id, status, notes)` | Moderator/admin | Update status/notes/handler; closure requires notes; audit + notifies reporter. |
| `admin_set_user_role(user_id, role)` | **Admin only** | Blocks self-change and last-admin demotion; syncs filmmaker profile when granting filmmaker; audit + notify. |

---

## 4. Permissions and RLS

RLS is **enabled on every public table**; policies were dropped and rebuilt from scratch in the migration. Table privileges are granted explicitly (no implicit defaults). Column-level grants keep privilege-bearing columns unreachable by ordinary clients.

| Role | Capabilities |
| --- | --- |
| `anon` | Read `published_films`, `genres`, `site_settings`, public `profiles`, active `filmmaker_profiles`/directory, public credits/stills metadata; read public storage objects (avatars, approved posters/stills). No writes. |
| `member` (authenticated) | Read own profile, update own public profile columns only (`username, display_name, bio, avatar_path, location, website_url, social_links`); cannot update `role`, `id`, timestamps. Manage own favorites and own ratings (0–5 half-star ratings only for published films or published series as a whole; unable to change rating owner/target). Insert reports as themselves (validated), read **only own** reports. Read own notifications; mark own notifications read. Insert/delete own `filmmaker_profiles` (self-activation). No film access beyond RLS (only published films). |
| `filmmaker` | Everything above + insert drafts (`owner_id = auth.uid()`, forced draft/unpublished/unfeatured), edit own draft/changes_requested films via safe columns, manage credits/genres/stills of own editable films, delete own drafts, propose/edit/delete own pending revisions on approved films, call `submit_film_for_review` for own drafts. RLS hides other users' drafts/revisions/feedback. Cannot set status, publication, featured, slug, public poster path, policy metadata; cannot read moderation_reviews/audit logs. |
| `moderator` | Read all films/revisions/reviews/audit logs/reports (RLS via `is_moderator()`); moderate pending submissions, publish/unpublish, review revisions, triage reports; read private `submission-media`. **Cannot** feature films, change homepage spotlight, or change roles. |
| `admin` | Everything moderators can do + `set_film_featured`, `set_featured_filmmaker`, `admin_set_user_role`, `/admin/users`. |

Security properties verified by `tests/db/rls.test.ts` (see README). Profile role changes are blocked at three levels: no column privilege, trigger guard, admin-only RPC. All audit logs are staff-read-only and immutable. Favorites/ratings/reports are scoped to the owner (plus staff for reports/ratings); all policies were tested with real signed-in JWTs against the hosted project.

---

## 5. Storage strategy

| Bucket | Public? | Contents | Policies |
| --- | --- | --- | --- |
| `avatars` | Public read | Profile photos | Insert/update/delete only by the owner inside `<auth.uid()>/…`; JPEG/PNG/WebP only, 5 MB limit. |
| `submission-media` | **Private** | Raw filmmaker poster/still uploads under `<uid>/<filmId>/<uuid>.<ext>` | Read: owner folder or moderators/admins. Write: authenticated filmmaker only inside own folder; MIME allowlist (JPEG/PNG/WebP), 10 MB limit; SVG rejected. Signed URLs (1 hour) used by owner dashboard + moderator review. |
| `film-posters` | Public read | Approved poster copies `<filmId>/poster-<stamp>.<ext>` | Read public; insert/update/delete only staff (`is_moderator()`) and only `.jpg/.jpeg/.png/.webp`; 10 MB limit. Populated only through the publish action. |
| `film-stills` | Public read | Approved still copies `<filmId>/still-<stamp>-<n>.<ext>` | Same as posters. |

**Privacy rule:** pending, rejected and unpublished uploads exist only in the private `submission-media` bucket; there is no public URL for them. On publish, the server action copies the poster and stills into the public buckets using generated paths; on unpublish it deletes those copies and clears DB paths. Uploaded images are validated client-side (MIME + size + dimensions) and again server-side (ownership of path, allowed extension, MIME allowlist enforced by bucket). Original filenames are never used — object keys are generated UUIDs. Replacing/removing media triggers best-effort cleanup of unreferenced private objects, accounting for pending revision references.

Generated fixture images for tests/dev are original geometric PNGs produced by `scripts/generate-fixtures.mjs`; the UI poster fallback is a pure CSS/typographic placeholder. No AI-generated artwork is used anywhere.

---

## 6. Moderation workflow

```
                 ┌──────────────── request changes (feedback) ───────────────┐
                 ▼                                                           │
draft ──submit──► pending_review ──approve──► approved ──publish──► published
  ▲                  │  │                        ▲        ◄─unpublish──┘
  │                  │  └─reject──► rejected     │
  │                  └─request changes──► changes_requested ──owner edits + resubmit┘
  └── owner edits draft / changes_requested only

approved film + owner proposes revision → film_revisions(pending) [public film unchanged]
     moderator approves → changes applied atomically (declaration must be current)
     moderator rejects  → feedback, film unchanged
```

- **Owners** can edit drafts and changes-requested films, save drafts at any wizard step, delete drafts, and resubmit. They cannot set moderation/publication status, featured flags, slug, public poster path or policy metadata. Once submitted, direct edits are blocked by RLS + trigger.
- **Moderators** see the oldest-unreviewed queue, review all submission data (private media through signed URLs), record approve / changes requested / rejected with required feedback for the latter two, optional private notes, optional audit reason, and on rejection an optional violation category (AI-generated visual content, rights, misleading, inappropriate, other). Decisions write `moderation_reviews`, `moderation_audit_logs` and a filmmaker `notification` in one transaction.
- **Publication is separate from approval.** Publishing requires approved status, a current AI declaration and a public poster copy; the server action copies assets then calls `set_film_publication`. Unpublishing removes public copies and featured state but keeps the record, so it can be re-published.
- **Revisions** keep approved content stable. Only one pending revision per film; approval applies title/tagline/synopsis/year/runtime/genres/country/language/links/production info/creative notes/credits/media atomically and requires the revision's AI declaration to be confirmed under the current policy version. On a published film, new media is copied to public buckets and replaced/removed public assets are deleted.
- **Featured & spotlight** are admin-only (`set_film_featured`, `set_featured_filmmaker`) and audited.
- **Audit log**: every submit, moderation decision, publish/unpublish, featured change, revision decision, report update, role change, spotlight change and admin bootstrap is recorded. Immutable at the database layer.
- **Notifications** are stored in-app records. Transactional email is not configured; the architecture isolates notification creation in SQL so an email provider can later hook into the same events.

---

## 7. SEO, accessibility, performance

- **SEO:** per-route `generateMetadata` with canonical URLs, Open Graph/Twitter, `sitemap.ts` (static routes + published films + filmmakers with published films only), `robots.ts` disallowing private routes, noindex on auth/dashboard/admin pages, JSON-LD Movie/VideoObject/Person on film and filmmaker pages. Unapproved film URLs return real 404s with noindex metadata.
- **Accessibility:** semantic landmarks, skip link, single H1 per page, labelled form controls with error `role="alert"` and `aria-invalid`/`aria-describedby`, visible focus ring, Radix dialogs with focus trap/escape/restore, keyboard-usable horizontal filter scrollers with wrapping links, `aria-current`, reduced-motion media query, touch targets ≥ 40px.
- **Performance:** Server Components by default; static editorial shell for auth layout; minimal client bundles; lazy loading for below-the-fold images via `next/image` with explicit sizes; click-to-load video facades (no third-party iframe or cookie until play); pagination on catalogue and admin queue; indexes on FKs/filter columns/trigram search; published films appear immediately after publish because server components re-query the DB and `revalidatePath` invalidates the affected routes (no shared cache for private content; dashboard pages are per-request dynamic and never cached publicly).
- **Forms:** React Hook Form + Zod on auth/forgot/reset forms; other forms use client handlers that submit `FormData` to server actions and keep entered values on errors (React 19 resets native `<form action>` fields after an action completes).

---

## 8. Known limitations

See README "Known limitations" and `docs/DEVELOPMENT_HANDOFF.md`. Highlights: no video hosting/transcoding (embedded external players + direct file URLs only), no transactional email provider for submission events, no written reviews/moderation UI for reviews, manual account deletion, policy pages pending legal review, local-only dev seed not executed in this environment.

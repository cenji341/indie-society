# Indie Society Global Navigation

Last updated: 24 December 2026

## Goal

Indie Society uses one shared application shell across the streaming catalogue, filming/series pages, discovery, filmmaker profiles, watchlist/settings, creator dashboard, submission workflows and staff pages. The single fixed left rail (desktop) and top header + accessible drawer (mobile/tablet) ensure the brand logo and Home always return to `/`, without duplicate global headers or overlapping navigation.

## Implementation

- `components/layout/site-shell.tsx`: single shared shell used by:
  - `app/(public)/layout.tsx` — homepage, films, film details, series, episode playback, discover/search, filmmakers, legal/public pages
  - `app/(dashboard)/layout.tsx` — dashboard, settings, watchlist, notifications, filmmaker profile, submissions (`/submit`, `/submit/[id]`, `/submit/series/[id]`) and series management
  - `app/admin/layout.tsx` — staff moderation, series/episodes, authorizations evidence, YouTube, reports, feedback, users, audit and analytics
  - `app/not-found.tsx` — branded 404
- `components/layout/side-rail.tsx`: existing Classic Darkroom 64px desktop rail reused everywhere:
  - Brand mark links to `/` (`aria-label="Indie Society home"`)
  - Primary navigation: Home `/`, Discover `/films`, Films A to Z `/films?sort=title_asc`, Series `/series`, Filmmakers `/filmmakers`
  - Library: Watchlist `/dashboard/watchlist`, Submit Project `/submit`
  - Staff-only Moderation link `/admin` rendered only for moderator/admin roles
  - Consistent icon sizes (19px), hover/focus tooltips, active gold indicator and `aria-current="page"`
- `components/layout/site-header.tsx` + `mobile-nav.tsx`: top bar and responsive right-side drawer available on public, dashboard, submission and staff pages:
  - Accessible menu button with `aria-label`, `aria-expanded`, Escape-to-close, close button and focus-managed Radix Dialog
  - Drawer includes search, Home, Discover films, Films A to Z, Series, Filmmakers, Feedback & reporting, About, plus Watchlist, Submit a project and Dashboard (signed-in) and account links (My projects, Notifications, Settings, staff Moderation only for staff)
  - Drawer closes on link click and search submit; opening/closing does not touch form state
- Content offsets: desktop content is offset by `lg:pl-16`; dashboard grid uses responsive sub-navigation column (`210px` at lg, `236px` at xl) so creation/inspection forms remain wide and readable. Submission layout stays `max-w-5xl`.
- Auth pages (`app/(auth)/layout.tsx`) retain their focused sign-in/up composition with the logo linking home; they do not render the staff/dashboard chrome.
- Not-found and error shells retain the global rail and mobile drawer so users can always return home.

## Active states and role visibility

- Side rail and mobile drawer highlight the current section (`aria-current="page"`) using exact and prefix matching; Discover also covers `/browse`, Series covers detail/playback paths, Watchlist covers `/dashboard/watchlist`, Submit covers `/submit` and edit paths, and Moderation covers `/admin/**`.
- Staff-only destinations (`Moderation`) are hidden from members, filmmakers and anonymous visitors; server layouts/actions/RLS still enforce staff authorization independently.

## Unsaved submission changes

`components/submissions/use-unsaved-changes.ts` is used by both `SubmissionWizard` (film) and `SeriesSubmissionWizard` (series):

- Tracks explicit `dirty` state for every field, artwork upload, season/episode edit and declaration.
- When dirty, same-origin link clicks (including the global sidebar, logo, header, footer and in-app Back links) show a confirmation dialog; cancelling keeps the user on the form with all entered values intact.
- Native `beforeunload` protection covers reload/close.
- Successful **Save draft** sets `dirty` to false and shows the saved timestamp; navigating away afterwards never shows an unsaved-changes warning. Failed saves keep the warning active.
- Existing film/series resubmission flows preserve a current active YouTube distribution authorization for existing works (new works and new episodes still require affirmative acceptance before submission).

## Verification

- `e2e/navigation.spec.ts` (serial, Chromium): desktop rail across public/dashboard/submission/staff pages, logo/Home navigation, no duplicate global banner, staff-only link visibility, anonymous rail, mobile drawer links and form-state preservation, unsaved-change confirmation for film and series, no warning after draft save.
- `e2e/phase2.spec.ts`: asserts rail presence on public series detail, episode playback, creator series dashboard/submission result and staff series pages.
- `e2e/phase1.spec.ts`: existing desktop rail/mobile drawer/private page checks and responsive 320–1920 px overflow checks.
- Commands: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm test:e2e`.

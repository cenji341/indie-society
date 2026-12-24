# Phase 1.7 — Cinematic Streaming and Discovery Polish

Date: 24 December 2026

## 1. Design system and visual direction

- Classic Darkroom palette remains exact: background `#0E0E0D`, surfaces/cards `#181816`, primary text `#F2EFE9`, muted text `#8F8C84`, primary gold `#D4AF37`, alternate gold `#C9A44C`; gold is used sparingly for CTAs, active navigation, ratings-free selection badges and focus accents.
- Fraunces/Inter typography, film-frame wordmark, real artwork only, reduced-motion support, visible focus rings and responsive layouts preserved. No AI-generated posters/stills/portraits were created.

## 2. Homepage improvements

- Hero uses real published films (admin-featured first, otherwise newest up to 4), real film still backdrop or poster fallback, title, synopsis, year/runtime/genre/creator, Watch Film / More info / Watchlist actions, selectable thumbnail stack and dots; no autoplay video/audio.
- **Small-catalogue repetition fix** (`lib/queries/home.ts`): the catalogue has 8 published films and all are under 20 minutes, so the old homepage rendered "Short Films" identical to "Recently Added" plus 5 near-duplicate genre rows. Now:
  - Recently Added shows up to 12 newest real films.
  - Short Films is omitted while every published film is a short; it returns when longer films enter the catalogue.
  - Genre rows require ≥2 films, omit genres covering ≥75% of the catalogue, deduplicate identical film sets and cap at 3 rows (currently Drama, Comedy, Science Fiction).
  - Featured Films appears only when an administrator has featured films (no fabricated "Staff Picks").
- **Continue Watching** row appears for signed-in viewers with saved in-progress published films (progress bar overlay, most recent first); completed and unpublished films are excluded.
- `WebSite` JSON-LD with `SearchAction` added; homepage metadata updated for streaming/beta; footer carries subtle "Public beta — the catalogue is growing." messaging.

## 3. Navigation

- Desktop 64px rail: Home, Discover, Films A–Z, Filmmakers, Watchlist, Submit Film, Discord invite, account; active gold indicator and tooltips.
- Compact top bar with global search. Mobile/tablet top bar keeps search icon and menu; mobile drawer now includes an accessible search form (`GET /films`), Home, Discover, Filmmakers, Feedback & reporting, About, Discord invite, auth/account controls. No horizontal overflow at 320–1920 px.

## 4. Film cards and detail pages

- Poster cards keep 2:3 ratio, next/image responsive sizing/lazy loading, alt text, hover/focus feedback, optional progress bar for Continue Watching, and metadata visible without hover (mobile-friendly).
- Detail pages keep real backdrop/poster, truthful badges (Curated Open-Licensed Film, Official Selection only when featured, Human-Created Film), Watch film, watchlist, report, synopsis, credits, stills, full "Film credits & licensing" section for curated works, details/watchlist/report sidebar, related films, JSON-LD using real media only.
- Added a direct link to report a copyright, attribution or metadata concern on every film page (links to `/feedback?category=…&film=slug`).
- Curated films remain clearly distinguished from filmmaker submissions; no fake filmmaker profile is created for curated creators.

## 5. Video player improvements (`components/films/film-player.tsx`)

- **Direct HTML5 video (Wikimedia Commons WebM / direct MP4/WebM/OGV):**
  - Play/pause, seeking, volume/mute, fullscreen and mobile native controls preserved.
  - Loading/buffering indicator; error overlay with human-readable cause and "Try again" + "Open source file" fallback (no unrelated video substitution).
  - Duration / current-time display, playback speed selector (0.75×–2×), keyboard shortcuts (K/Space play/pause, ←/→ ±5 s, M mute, F fullscreen).
  - **Resume for signed-in viewers:** initial position loaded server-side, resumes when meaningful (`shouldResumeFrom`: ≥5 s, not completed, not within final 10 s/2%), shows "Resumed at mm:ss · Start over"; progress saved at ≥10 s changes (~10–15 s), on pause and via `sendBeacon` on page hide/visibility change; completion marked on ended/final second; replay resets completion.
  - Anonymous viewers can watch without an account; no progress is stored for them.
  - Error and completion analytics events; playback start tracked once.
- **YouTube/Vimeo embeds:** privacy-enhanced click-to-load preserved (no iframe/network request before click), loading state while iframe initializes, provider open link fallback, playback-start analytics; provider-side progress/completion is not available without loading provider APIs and is deliberately not tracked. CSP frame-src remains limited to youtube-nocookie.com and player.vimeo.com.
- **Playback reliability:** missing `viewing_url` shows an honest message; non-embeddable links open on the filmmaker's platform with host label; embed/source failures show fallback links.
- **Video hosting:** no download/re-upload/transcoding/proxying of full films; Wikimedia Commons / official Blender YouTube embeds preserved; no paid video services enabled.

## 6. Search and filtering

- `published_films` view now exposes `credit_names` and `search_text` (title, tagline, synopsis, creator/filmmaker names, credits/cast, country, language, production company) while keeping `security_invoker` and the approved+published filter.
- Search uses `search_text` (sanitised input) so director/cast/synopsis/country/language searches work (e.g. "Colin Levy" → Sintel; "lighthouse" → synopsis match).
- Added **Country** and **Language** filters populated only from real published-film values alongside genre chips, year, runtime, sort, active-filter removal chips, pagination, loading skeleton, error boundary and empty state.
- Search page tracks privacy-conscious search events (query length + result count only; no raw query text).

## 7. Watchlists and playback progress

- Existing authenticated watchlist (`user_favorites`, RLS owner-only, Add/Remove/View in `/dashboard/watchlist`) preserved; unpublished/removed films are filtered out through `published_films` and cannot be added.
- New `user_film_progress` table (migration `20261223130000_engagement_and_beta.sql`): PK `(user_id, film_id)`, FKs cascade from profiles/films, bounds checks, trigger `updated_at`, RLS own-only read/insert/update/delete plus insert/update policy requiring the film to be approved+published. Staff cannot read viewing progress.
- `/api/progress` route (POST) accepts cookie-authenticated progress only; anonymous → 204 and no write; validates with Zod, upserts with user session/RLS. `savePlaybackProgressAction` provides the same validated server action for app code.
- `lib/queries/engagement.ts`: `getFilmProgress`, `listContinueWatching` (excludes completed/unpublished), `getProgressMap`.
- Dashboard and homepage show Continue Watching for signed-in users; completing a film removes it.

## 8. Accessibility and responsiveness

- Verified no horizontal overflow at 320, 390, 768, 1024, 1440, 1920 px on production (home, catalogue, film detail, feedback) and locally across all routes (19+ routes × 8 viewports in E2E).
- Real production checks: 22/22 homepage images loaded with alt attributes, 0 unnamed controls, single h1; mobile drawer search, feedback link and Discord link; keyboard focus styles preserved; reduced-motion global rules; native video controls + labelled custom controls (`aria-label` on speed, progressbar/aria-valuenow on watch progress, status/alert roles on loading/error).
- Player resume/error states on mobile fit without overflow; touch targets for nav/search/menu are 40px+.

## 9. Verification

- Unit tests (`tests/unit/engagement.test.ts`): image signatures, progress validation/resume logic, feedback validation, analytics validation, search filters, IMDb URL validation.
- DB tests (`tests/db/engagement.test.ts`): progress ownership/publication/RLS; feedback write path/RLS/rate limit; analytics RPC/RLS; view search fields.
- E2E: homepage no-duplicate rows, playback/progress/Continue Watching flow (Phase 1.7–1.9 test), existing streaming layout, and responsive suite.
- Production browser: real Wikimedia video playback + seeking verified on `https://indiesociety.online/films/travelling-light`; Sintel YouTube nocookie iframe loaded after click; all images loaded; screenshots saved in `.local/screenshots/prod-*`.

## 10. Known limitations

- Playback progress/completion is tracked only for direct HTML5 video streams (currently the 3 Wikimedia Commons films); embedded YouTube/Vimeo films do not expose progress without third-party scripts, which were intentionally avoided for privacy/CSP.
- Netlify Free cold starts can make the first page view slower; warm responses are sub-second (see Phase 1.9).
- Netlify's injected free-plan HUD/badge script is blocked by CSP (console-only noise; no user-facing breakage).

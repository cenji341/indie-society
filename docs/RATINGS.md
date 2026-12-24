# Five-Star Ratings (Phase 2.1)

## Scope

Signed-in members can rate **published films** and **published series as a whole**
(not individual episodes) from **0.0 to 5.0 in 0.5 increments**, including an
explicit **0** rating. Visitors see aggregate averages and counts and a sign-in
prompt that returns to the exact film or series page.

## Data model

The existing `public.ratings` table is extended additively by
`supabase/migrations/20261224020000_five_star_ratings.sql`:

- `score` is now `numeric` with a check constraint allowing only `0`–`5` in
  exact half steps (`score * 2 = trunc(score * 2)`).
- `film_id` is nullable and `series_id` was added (`references series(id) on delete cascade`).
- `ratings_target_check` enforces exactly one of `film_id` or `series_id`.
- Existing uniqueness for `(film_id, user_id)` is preserved; a unique index on
  `(series_id, user_id)` enforces one active series rating per member.
- `user_id` references `profiles(id) on delete cascade`; deleting a member,
  film or series cascades its ratings.
- `created_at`/`updated_at` remain and the existing update trigger refreshes
  `updated_at`.

## RLS and write security

Raw rating rows remain private to the rater and staff through the existing
`select` policy. Writes are owner-only:

- `insert`/`update` policies require `user_id = auth.uid()`, exactly one target,
  and that the target is currently approved + published. Series additionally
  require at least one approved published episode (matching `published_series`).
- `update` grants cover only `score`, so members cannot retarget a rating or
  change `user_id`/`film_id`/`series_id`.
- `anon` has no table access.
- Server actions derive identity from the authenticated session and never trust
  a client-supplied user id. They update first, insert a new row if missing, and
  retry the update on a unique-constraint race, so concurrent duplicate submits
  still produce one rating.

Unpublishing or rejecting a work hides its aggregate and blocks new/changed
ratings while preserving existing rows for a possible republish. Owners may
still delete their own rating.

## Public aggregates

`public.published_work_rating_summary(p_target_type, p_target_id)` is a
`security definer` SQL function with `set search_path = ''`. It returns only
`rating_average numeric(3,1)` and `rating_count integer`, rounded to one decimal
server-side, and returns no row for unpublished/draft works or series without a
published episode. Empty rating sets produce a null average with count 0.

`published_films` and `published_series` expose:

- `rating_count integer` (`0` when unrated)
- `rating_average numeric(3,1)` (`null` when unrated; `0.0` when members rated zero)

No user ids or individual scores are exposed through the public views or RPC.

## UI

- `components/ratings/rating-display.tsx`: compact card summaries and larger
  detail summaries with fractional star fill (for example 4.7 fills the fifth
  star to 70%). A count of 0 shows **"Not yet rated"**; a submitted zero average
  with count > 0 shows **"0.0 / 5"** and the count.
- `components/ratings/rating-control.tsx`: detail-page interactive control with
  hover/focus preview, half-star selection, an explicit `0` option, keyboard
  arrow/Home/End navigation, submit/change/remove buttons, and a signed-out
  sign-in prompt carrying the current path as `next`.
- Ratings are shown on film/series detail pages, film/series cards, homepage
  rows, catalogue/browse search cards, filmmaker work grids and the watchlist.
  Episodes are not individually rateable.
- Classic Darkroom tokens are used throughout (`#0E0E0D`, `#181816`, `#F2EFE9`,
  `#8F8C84`, `#D4AF37`).

Server actions live in `lib/actions/ratings.ts`; validation/format helpers live
in `lib/validation/ratings.ts`.

## Verification

- Unit: `tests/unit/ratings.test.tsx` (validation, formatting, fractional fill,
  compact/detail states, hover/keyboard/zero/change/remove flows, auth expiry).
- Database: `tests/db/ratings.test.ts` (constraints, RLS/privacy/impersonation,
  zero ratings, guard against unpublished works/series, server rounding,
  concurrency, deletes/cascades, unpublish/republish).
- Browser: `e2e/ratings.spec.ts` (visitor prompt/redirect, film and series
  flows, keyboard, explicit zero, change/remove, cards/homepage/browse/watchlist,
  mobile 390px viewport).
- Existing Phase 1/2/security tests remain in place and pass.

## Operations

Before applying the migration to production, an encrypted backup was created
and verified with an isolated restore/checksum test:

```powershell
node scripts/backup.mjs --out .local/backups/pre-ratings-deploy.enc
node scripts/verify-backup.mjs --file .local/backups/pre-ratings-deploy.enc
pnpm db:push
```

No ratings exist on real production titles unless real members submit them.
Test ratings must only ever be created on temporary test works and cleaned up
after verification.

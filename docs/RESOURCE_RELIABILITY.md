# Resource reliability and free-tier safeguards

Last updated: 24 December 2026

This document records the safeguards added after the 24 December 2026 Resend
quota exhaustion, Netlify credit usage and Supabase Disk IO investigation.

## 1. Root causes addressed

- **Testing/QA activity reached production systems.** The local E2E/dev server
  and production scheduled worker shared the production Supabase project.
  Automated UA/test accounts queued notifications and staff alerts, and local
  test scripts used the production Resend key/SMTP. Most of the 107 Resend
  sends on 24 December were automated/test traffic and routine staff alerts,
  not legitimate user notifications.
- **Routine staff alerts were emailed.** Every film submission emailed all
  staff (`staff_new_submission`), producing dozens of Gmail alerts. Staff now
  receive these only in the in-app moderation queue.
- **No quota guardrails.** The worker had bounded retries but no daily budget,
  no priority ordering, no reserved-domain block, and treated a 429/quota
  exhaustion as an ordinary failed attempt.
- **Every public page performed per-request Supabase Auth and data lookups.**
  Anonymous requests validated auth cookies/network calls, and public
  catalogue/detail queries used the cookie-bound Supabase client without
  caching.
- **Analytics amplification.** Each page view triggered a rate-limit RPC plus
  one `record_platform_event` RPC, and each event was a separate HTTP request.
- **Submission double-click/retry risk.** Submit buttons relied only on React
  state to disable clicks; a rapid double click or network retry could invoke a
  second submit before the disabled state rendered.

## 2. Email safeguards

- **Reserved domains never send or queue provider email.** `.test`, `.invalid`,
  `.example`, `example.com/org/net`, `localhost` and disposable QA domains
  (`guerrillamailblock.com`, `guerrillamail.com`, `sharklasers.com`, `grr.la`,
  `mailinator.com`, `yopmail.com`) are skipped by the database outbox trigger
  and blocked again in the worker/provider before any Resend request.
- **Auth email endpoints do not spend quota for reserved domains.** Signup,
  verification resend and password reset actions refuse/no-op for those
  addresses without calling Supabase Auth.
- **Staff new-submission alerts are in-app only.** `staff_new_submission`
  notifications remain in the moderation dashboard and are excluded from
  `email_outbox`.
- **Priority and daily budget.** Outbox rows carry priority (`role_changed=10`,
  moderation decisions/publication=20, other transactional=40); claims order by
  priority then age. The worker stops claiming at `EMAIL_OUTBOX_DAILY_LIMIT`
  (default **75**, hard ceiling **90**), preserving Resend free-tier capacity
  (100/day) for Supabase Auth verification/password-reset messages.
- **Quota/rate-limit deferral.** HTTP 429 responses (and mid-batch daily budget
  releases) use `defer_email_outbox`, returning the row to `queued` with a
  bounded delay and **restoring the attempt count** — quota exhaustion does not
  burn retries or mark emails permanently failed.
- **Durable/idempotent state machine.** `email_outbox` remains unique per
  `notification_id`; Resend requests use `Idempotency-Key:
  indie-society-email-<outbox-id>`; retryable network/5xx failures use bounded
  exponential retry; stale locks recover after 15 minutes; administrators can
  view masked rows and requeue failed rows at `/admin/emails`.
- **Provider acceptance ≠ delivery.** `sent` means Resend accepted the message
  and returned an id. No delivery webhook is configured, so inbox placement is
  not claimed.

## 3. Submission safeguards

- Client wizards use synchronous ref locks in addition to disabled button
  state, preventing duplicate save/submit calls before React re-renders.
- Server actions treat an owned submission already in `pending_review` as an
  idempotent success, so a network retry does not surface a false error.
- Database submission RPCs retain row locks and state checks.
- `notifications` carry a logical `event_key` unique per
  `(user_id, type, event_key)`. Duplicate submission/staff notifications for the
  same work and `submitted_at` are silently skipped; a later resubmission
  timestamp remains a distinct logical event.

## 4. Caching, auth isolation and analytics

- Public read queries (`published_films`, series/episodes, filmmakers/members,
  genres, home data, sitemap data) use the shared cookie-less public Supabase
  client through `unstable_cache` with 60–600s TTLs and tags.
- Mutations call `revalidatePublicContent()` (`revalidateTag(..., { expire: 0 })`)
  for `public-home`, `public-films`, `public-series`, `public-filmmakers` in
  addition to path revalidation. This covers publication, moderation, removal
  resolution, revisions, curation, profile/avatar/username changes, filmmaker
  activation/deactivation and rating changes.
- Arbitrary search terms bypass the shared data cache to prevent unbounded cache
  key growth.
- Anonymous requests without a Supabase `sb-<ref>-auth-token` cookie return no
  auth context without creating a client or calling Supabase Auth. The proxy
  refreshes sessions only when an auth cookie exists; protected-area redirects
  and database RLS/authorization remain unchanged.
- Client analytics batches events (up to 12) into one request; `/api/events`
  uses the anonymous public client and one combined
  `record_platform_events_limited` RPC (rate limit + event inserts) instead of
  one auth lookup + two RPCs per event.
- Next.js metadata and page renders reuse request-level data via React `cache` +
  `unstable_cache`.

## 5. Monitoring and alerts

- `GET /api/health` returns coarse capability flags and now includes
  `checks.email_delivery` (`ok` / `backlogged` / `degraded` / `unknown`). It
  returns HTTP 503 when the database is unavailable or email delivery is
  degraded/backlogged. It exposes no recipient data, counts, keys or traces.
- `get_email_delivery_health()` thresholds: any `failed` row or stale `sending`
  lock (>15 min) = `degraded`; more than 20 queued rows older than 30 minutes =
  `backlogged`.
- `/admin/emails` shows failed/pending/backlog warnings, daily outbox usage
  versus the guardrail, last error, masked recipients and requeue controls.
- Structured server logs redact keys/tokens/emails and include worker summary
  events (`scheduled_email_worker`, deferred/quota-blocked counters).
- Uptime monitors should probe `/api/health` (expect HTTP 200 and
  `checks.email_delivery != degraded/backlogged`) and alert on non-200 or
  `status != ok`. Also monitor Resend daily usage/domain health, Supabase
  database/API metrics and Netlify Usage & Billing credits (deploy = 15 credits
  on Free).

## 6. Local/isolated load testing rules

- Do not run signup, submissions, comments, ratings or authenticated load tests
  against production Supabase without isolated test/staging infrastructure.
- Public read-only smoke/load checks may target a local production build with
  anonymous requests (analytics are disabled on localhost and no provider email
  is involved).
- Never invoke production email worker or Supabase Auth signup/reset endpoints
  from automated tests. Test accounts use `.test` addresses, are provisioned via
  Admin API, and are blocked by the database trigger; DB integration tests clean
  up all fixtures and use synthetic non-reserved domains only for outbox
  queueing assertions.

## 7. Series/episode draft-save reliability (1 January 2027)

**Symptom:** Creators saving a multi-episode series draft saw
`We couldn't save your series right now` or
`S2 E4: Couldn't confirm the episode save. Keep this tab open and try again.`
The failure reproduced on phone and desktop even with a healthy connection and
occurred around the later episodes in a multi-episode save.

**Root cause:** The series wizard saves the series, each season and each
episode as separate sequential requests. Every draft save called
`revalidateSeries()` — four `revalidateTag()` calls plus eight
`revalidatePath()` calls — and every authorization acceptance called three more
`revalidatePath()` calls. Private draft saves and authorizations do not change
any public page, but on the Cloudflare Worker each revalidation writes a KV tag
marker. Workers KV allows only **one write per second per key** and **1,000
writes per day** on the free plan. Saving an 8-episode series rewrote the same
KV keys 11 times in rapid succession; KV returned `429 Too Many Requests` and
vinext's route-handler boundary rethrew the failed cache invalidation after the
database write had already committed, producing an HTTP 500 that the client
reported as a failed save. Transport-only fixes (server actions → JSON route)
left the revalidation storm in place, which is why the error persisted.

**Fix:**
- Draft saves, deletions, submissions for review and authorization records no
  longer schedule public/dashboard cache invalidation. Public cache invalidation
  remains on actual moderation/publication/profile/rating mutations.
- The Cloudflare KV data-cache adapter now wraps the KV handler
  (`lib/cache/resilient-kv-handler.ts`): reads fall back to cache misses on KV
  failure, rate-limited (`429`) invalidations retry once after the one-second
  window, and any remaining cache read/write/invalidation failure is logged
  instead of failing an already-committed request. Successful public
  invalidations still behave as before.
- `/api/series/draft` accepts `application/json` with optional `charset`,
  rejects cross-origin requests, returns non-cacheable JSON errors (`no-store`)
  and logs unexpected failures with the redacting structured logger.
- Regression tests cover draft saves scheduling zero cache invalidations,
  route origin/content-type/error handling, and KV `429`/daily-limit/failure
  resilience.

**Trade-off / monitoring:** If Workers KV is rate-limited or over its daily
write allowance, public caches may serve slightly stale content until their TTL
expires (or the next successful invalidation), while user mutations and saves
still succeed. Check Worker logs for `kv_cache_*_failed` events and Cloudflare
KV write usage if public content appears stale.

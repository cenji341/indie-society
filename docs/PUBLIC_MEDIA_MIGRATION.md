# Public media bandwidth incident — 30 December 2026

## Verified baseline

The Supabase organization usage dashboard for 23 Dec 2026–23 Jan 2027 showed:

| Metric | Organization | Production project |
| --- | ---: | ---: |
| Cached egress | 5.971 / 5 GB | 5.711 GB |
| Uncached egress | 2.129 / 5 GB | 1.913 GB |
| Log ingestion | 0.834 / 1 GB | 0.621 GB |
| Database size | 0.045 / 0.5 GB | 0.045 GB |
| Average storage size | 0.049 / 1 GB | 0.046 GB |

95.6% of cached egress belongs to production. These are organization-wide
quotas; the isolated dev project also contributes. The dashboard states that
restrictions may begin on **28 January 2027**, not 29 January.

Read-only SQL metadata inventory (actual current objects, not the billing-period
average) showed:

| Bucket | Public | Objects | MiB | Largest MiB |
| --- | --- | ---: | ---: | ---: |
| submission-media | No | 126 | 92.18 | 5.19 |
| film-stills | Yes | 66 | 53.86 | 5.19 |
| film-posters | Yes | 20 | 12.15 | 2.89 |
| avatars | Yes | 4 | 1.62 | 1.29 |
| series-media | Yes | 3 | 0.75 | 0.39 |

Public bucket total: 93 objects / approximately 68.38 MiB. The number of
**currently published and referenced** objects can be lower than the bucket
count. Do not copy the full bucket blindly. Recent storage telemetry showed
public film stills and a series thumbnail being requested, as well as signed
private submission previews. Several of the largest stills are PNGs of
4.7–5.2 MiB; the largest poster is 2.89 MiB. Free-plan observability only
retains one day; the seven-day historical file-by-file bandwidth breakdown is
not available, so an exact cumulative per-file attribution is not claimed.

The existing legacy media handler repeatedly downloaded original files for
different output widths and never cached transform failures. The local fix
validates and caches the original for one hour, normalizes format cache keys,
isolates projects, caches fallback responses, and refuses private/no-store
responses. This is a mitigation, not a replacement for R2 delivery.

## Infrastructure status

Cloudflare R2 Standard was activated by the owner. Two separate buckets and
custom domains were created and their custom-domain status was verified Active:

- `indie-society-public-media` → `https://media.indiesociety.online`
- `indie-society-media-staging` → `https://media-staging.indiesociety.online`

Both buckets were empty when checked. The existing apex, email, auth, cron and
Supabase storage were not changed. The production `/api/health` response
reported `status: ok`, `environment: production`, database and email healthy.
The shell smoke command could not fetch external sites in this workspace.
The zone-level Browser Cache TTL setting was changed from 4 hours (14400) to
`0` (Respect Existing Headers) so the R2 object metadata (`public,
max-age=300, s-maxage=86400`) is served unchanged by the custom domains;
production HTML remains `no-store`.

The dashboard confirmed 10 GB-month, 1 million Class A operations and 10
million Class B operations per month included for Standard, with free internet
egress. Current public storage is less than 1% of the R2 storage allowance even
before optimization. At this scale, expected R2 cost is $0 if account-level
operation/storage allowances are not exceeded. The dashboard also announced
the Standard storage rate changing to $0.0185/GB-month for new subscriptions
from Jan 1, 2027 and existing subscriptions from Mar 15, 2027. Do not enable
Infrequent Access, paid image products or other add-ons.

## Local migration preparation

The inventory script selects only anonymous, RLS-visible profiles and approved
published film/series/episode references plus published film stills. It never
uses a service role key, never reads the private submission bucket and never
downloads image bodies. Output is in gitignored `.local/media-migration`.

```powershell
node scripts/media-inventory.mjs --env development
node scripts/media-copy.mjs --manifest .local/media-migration/<dev-manifest>.json
node scripts/media-copy.mjs --manifest .local/media-migration/<dev-manifest>.json --copy
```

The copy script is dry-run by default. It re-reads anonymous published
references before copying, uses local Sharp to decode, resize and encode WebP,
preserves aspect ratio/transparency, strips metadata, limits input/output size,
uses content-hashed R2 object keys, checks the delivered bytes against SHA-256,
and saves a resumable checkpoint and old/new reference map. It never changes
database rows or deletes either source or destination data. For actual copies,
configure a scoped `R2_COPY_API_TOKEN` (only the appropriate bucket) and
`CLOUDFLARE_ACCOUNT_ID` in the guarded local environment. Use Standard buckets
only. Actual HTTP cache-control and CDN HIT/MISS behavior remain to be verified
before any reference switch; the REST upload's requested header is not proof
that Cloudflare has stored or served it.

Production inventory and copy require explicit flags and the verified project
identity. Do not use these until isolated copy/storage integration and staging
tests are complete and a fresh encrypted production backup has been verified.

```powershell
node scripts/media-inventory.mjs --env production --confirm-production-read-only
node scripts/media-copy.mjs --manifest .local/media-migration/<production-manifest>.json
# Only after staged verification, verified backup and owner release approval:
node scripts/media-copy.mjs --manifest .local/media-migration/<production-manifest>.json --copy --confirm-production-copy
```

The Worker now has a separate R2 binding for staging and production.
`lib/media/publication-runtime.ts` integrates film publication, revision
approval, series/episode publication and avatars with the R2 image processor.
New writes are **disabled by default**: enable `PUBLIC_MEDIA_R2_WRITES=true`
only after configuring the environment-scoped `MEDIA_PURGE_API_TOKEN` and
`MEDIA_PURGE_ZONE_ID` and verifying isolated staging. Unique publication
versions prevent rollback from deleting concurrent publication copies.
The existing private submission store and authorization flow remain intact.
R2 output uses a short browser cache (300 seconds) and a one-day shared cache,
with exact-URL CDN purge on cleanup. The reference check refuses deletion on
query errors or remaining references. Failed cleanup is logged for retries.
Existing Supabase image paths still work while writes are disabled.

The new `media_reference_migration_audit` table and service-role-only RPC
are additive, and must be applied and verified in isolated dev first. The
switch script defaults to a zero-write dry run and checks anonymous catalogue
references, actual R2 bytes, cache metadata and checksums immediately before
the audited compare-and-swap RPC. If any reference has changed, the entire
transaction fails. Rollback uses the same reviewed copy checkpoint in reverse;
it refuses to restore paths if the work is no longer publicly referenced.

```powershell
node scripts/media-switch.mjs --checkpoint .local/media-migration/<dev-manifest>.copy.json
node scripts/media-switch.mjs --checkpoint .local/media-migration/<dev-manifest>.copy.json --apply
# Only after staging, real CDN checks, app deployment, approved migration,
# and fresh encrypted production backup verification:
node scripts/media-switch.mjs --checkpoint .local/media-migration/<production-manifest>.copy.json --apply --confirm-production --backup-verified <report> --staging-verified <staging-switch-report>
```

The production reference switch requires `PRODUCTION_MIGRATION_APPROVED=YES`,
an existing passing backup report less than 24 hours old and a verified
isolated staging switch report. Verify catalogue cache refresh after the switch.
Original Supabase objects are preserved, including on rollback.

## Verification status (30 December 2026)

Completed and verified on isolated environments:

- Disposable Supabase migration, RLS/privilege, atomic switch and rollback
  tests passed (`Isolated public media database verification`, run
  `52808158362`).
- Additive migration `20261230180000_media_reference_migration_audit.sql` was
  applied to the isolated development project `uyjtemlieyigayejfjkh`; the dev
  RPC/RLS integration test passed (anonymous and authenticated callers denied;
  stale two-reference batch rolled back; audited switch and rollback
  verified).
- Real R2 copy/CDN verification passed in `Isolated R2 copy and catalogue
  verification`, run `52817492708`: one synthetic public avatar was uploaded,
  resized to WebP, copied to the staging R2 bucket, verified by checksum over
  public HTTPS with delivered cache metadata (`public, max-age=300,
  s-maxage=86400`, cf-cache-status HIT), switched via the audited RPC, and
  rolled back. The synthetic dev user/source object was cleaned up. The
  pre-upload probe uses a unique query string so a 404 miss cannot poison the
  public URL cache; a cached 404 caused the earlier
  `delivery_not_found_after_upload` failures.
- Staging Worker `indie-society-staging` was deployed from commit `9f26456`;
  staging smoke passed 19/19 and browser verification passed public pages,
  homepage film-before-series ordering, search/browse, playback, member follow/
  unfollow and following list, watchlist page, filmmaker dashboard and
  submission entry, moderator/admin dashboards, first-visit popup, mobile
  layouts, image delivery, and 404 handling. No console or page errors occurred.
  Google/Discord OAuth button initiation redirected to the providers; full
  external OAuth login and email delivery were not exercised in staging.

Remaining blockers before enabling R2 writes or switching production references:

- Configure an environment-scoped `MEDIA_PURGE_ZONE_ID` and
  `MEDIA_PURGE_API_TOKEN` with Zone Cache Purge permission in the staging and
  production GitHub environments. The current account-level deployment token
  cannot purge zone cache (HTTP 401 on `/purge_cache`), so
  `PUBLIC_MEDIA_R2_WRITES` remains `false` and production references remain on
  Supabase Storage. Without purge, deleted or replaced R2 objects could remain
  reachable at the CDN cache; the cleanup guard intentionally refuses to
  pretend cleanup succeeded.
- Exercise the integrated Worker URL-writing publication/avatar paths with
  real R2 writes and exact CDN purge on staging before enabling production
  writes, then take and verify a fresh encrypted production backup and perform
  the approved production reference copy/switch and staged rollback.
- Track cached/uncached egress and log ingestion daily until Jan 28, and review
  R2 storage and operation counts after deployment. Billing-cycle totals cannot
  be reversed; measure the new daily consumption rate. Do not assume the grace
  warning disappears until Supabase confirms it.

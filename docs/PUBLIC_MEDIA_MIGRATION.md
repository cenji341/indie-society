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

Completed and verified:

- Disposable Supabase migration, RLS/privilege, atomic switch and rollback
  tests passed (`Isolated public media database verification`, run
  `52808158362`).
- Additive audit migration `20261230180000_media_reference_migration_audit.sql`
  and the follow-up `20261230190000_fix_media_switch_owner_id.sql` fix (renames
  the ambiguous PL/pgSQL `owner_id` variable for film/series updates) were
  applied to the isolated development project `uyjtemlieyigayejfjkh` and to
  production. Each production migration was preceded by a fresh verified
  encrypted backup stored in the private backup repository
  (`backup-20261230T195135Z-media-reference` and
  `backup-20261230T200950Z-media-reference`). The database integration test
  covers anonymous/authenticated denial, stale-batch atomic rollback, and
  audited profile, film and series switch/rollback.
- Real R2 copy/CDN verification passed in `Isolated R2 copy and catalogue
  verification`, run `52817492708`: one synthetic public avatar was uploaded,
  resized to WebP, copied to the staging R2 bucket, verified by checksum over
  public HTTPS with delivered cache metadata (`public, max-age=300,
  s-maxage=86400`, cf-cache-status HIT), switched via the audited RPC, and
  rolled back. The pre-upload probe uses a unique query string so a 404 miss
  cannot poison the public URL cache; a cached 404 caused the earlier
  `delivery_not_found_after_upload` failures.
- Staging Worker `indie-society-staging` was deployed with
  `PUBLIC_MEDIA_R2_WRITES=true`, scoped `MEDIA_PURGE_API_TOKEN` and
  `MEDIA_PURGE_ZONE_ID`. Staging verification passed 123/123 R2 integration
  checks: synthetic avatar upload/replacement/duplicate/removal with failed
  upload rejection and missing-file 404, film poster/still publication and
  re-publication, series poster/episode publication, WebP resizing and
  checksums, cache metadata and CDN HIT, source cleanup, and exact CDN purge
  after every deletion. A full development-catalogue rehearsal copied and
  switched 31 references to staging R2, verified the live staging film page
  served the R2 URL, verified 31 audit rows and preserved Supabase originals,
  then rolled back all 31 references with 31 rollback audit rows verified.
  Staging smoke passed 19/19 and browser journeys passed public, member,
  filmmaker, moderator and admin flows. Full external OAuth consent and
  staging email delivery were not exercised.
- Production pre-switch backup
  (`backup-20261230T201050Z-pre-media-switch`, encrypted file retained in the
  private backup repository and locally) verified 43 restored tables / 4231
  rows with 0 checksum mismatches and 219 storage objects / 168,365,650 bytes
  with 0 SHA-256 mismatches.
- Production public-media inventory found 93 referenced objects (93 unique
  references) across avatars, film posters, film stills and series media. All
  93 were copied and verified to the production R2 bucket with 0 failures;
  optimized WebP output reduced 71,703,176 original bytes to 6,104,028 bytes.
  The audited RPC switched all 93 references in one transaction
  (`batch id 277d8c8b-3ee8-4384-b066-d9cc82e7ef48`, 93 audit rows). Because
  the series poster and one episode thumbnail had identical content/owner,
  they share one content-hashed R2 object, yielding 92 unique R2 objects. All
  92 R2 objects were verified over `https://media.indiesociety.online` and all
  93 original Supabase objects remain preserved and reachable.
- Production Worker `indie-society` was redeployed with
  `PUBLIC_MEDIA_R2_WRITES=true`, `EMAIL_SCHEDULER_ENABLED=true`, and
  `MEDIA_PURGE_ZONE_ID` / `MEDIA_PURGE_API_TOKEN` configured (Worker version
  `f9004167-208b-4869-a143-d614c24278b5`). Production smoke passed all checks
  and production browser QA passed 60/60 checks across public pages, search,
  filtering, film/series media, playback, public/filmmaker/member profiles,
  OAuth initiation, member watchlist and follow/unfollow, filmmaker pages,
  moderator/admin pages, mobile layouts, security headers, health and database
  checks. A temporary production member avatar upload, replacement and removal
  passed 19/19 checks: new uploads went to R2 as optimized WebP with verified
  checksums/cache metadata, Supabase upload sources were cleaned, and replaced
  or removed CDN URLs returned 404 after exact cache purge. Temporary test
  users were removed and production row counts matched the pre-QA baseline.

Operational notes:

- Original Supabase Storage objects remain preserved. Do not delete or bulk
  mutate source media unless a later owner-approved cleanup step verifies
  that R2 copies and backups are sufficient.
- Rollback remains available through the reviewed copy checkpoint and audited
  RPC; full-catalogue rollback was executed and verified on staging. It was
  not executed on production; production originals remain intact for rollback.
- Keep `MEDIA_PURGE_API_TOKEN` scoped to Zone Cache Purge on the
  `indiesociety.online` zone only, and keep `PUBLIC_MEDIA_R2_WRITES=true` in
  staging and production.
- Track cached/uncached Supabase egress and log ingestion daily until Jan 28,
  and review R2 storage and operation counts after deployment. Billing-cycle
  totals cannot be reversed; measure the new daily consumption rate. Do not
  assume the grace warning disappears until Supabase confirms it.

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

`lib/media/r2-provider.ts` is a tested foundation for the eventual Worker
binding and upload processor. `lib/utils/public-media.ts` defines direct
versioned references. Existing Supabase paths remain supported. Neither the
provider nor the copy checkpoint changes live reference data automatically.

## Release blockers and remaining work

- Restore isolated dev/test/staging environment files and ops configuration
  securely; no `.env.local`, no production keys in non-production profiles.
- Wire and exercise the Worker binding and final upload processor through all
  film, series, episode, avatar and moderation workflows. Private uploads stay
  private. Implement reference-aware deletion and explicit CDN purge for revoked
  public media; never delete an object used by another record.
- Verify copy API cache metadata and direct CDN delivery on staging; do not
  switch any database references until all published flows and rollback pass.
- Implement reviewed compare-and-swap reference updates with audit entries and
  a verified encrypted backup. Original Supabase files remain in place.
- Test a staged application release including real desktop/mobile browser
  rendering, then merge/deploy only through the existing approved workflow with
  the email scheduler enabled. Do not treat a draft PR as a production release.
- Track cached/uncached egress and log ingestion daily until Jan 28, and review
  R2 storage and operation counts after deployment. Billing-cycle totals cannot
  be reversed; measure the new daily consumption rate. Do not assume the grace
  warning disappears until Supabase confirms it.

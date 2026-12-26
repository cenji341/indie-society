# Website-only exceptions (admin-only)

Last updated: 26 December 2026.

## Plain-English behavior

An administrator can mark an individual **film** or **series** as **Website only**
instead of **Standard**. This is an internal, staff-only status used when a
creator has documented permission for Indie Society to feature the work on its
website using the existing approved external video embed, but does **not** want
(or has not cleared) the work for the official Indie Society YouTube channel.

- **Standard** (default): existing authorization, moderation, publication,
  manual upload and automatic-upload rules apply unchanged.
- **Website only**: the work remains eligible for website publication under the
  existing moderation/artwork/publication checks, but every YouTube channel
  upload path is blocked server-side for that work:
  - manual/automatic queueing, manual preparation and rights-review confirmation;
  - linking an official YouTube URL, API ownership verification and publication;
  - automatic upload state transitions (`uploading`, `ready_for_publication`,
    `publishing`, `published`);
  - website-only works are filtered out of the staff "queueable works" lists.
- **Series inheritance**: an exception on a series applies to every episode in
  that series. Episodes cannot be individually exempted and cannot bypass the
  series restriction. Per-episode rights declarations, viewing-source validation,
  moderation, authorization evidence and publication checks still apply.
- **Existing uploads are never changed automatically**: historical queued,
  uploaded, linked or published YouTube records remain visible with their
  publication history. Admins see warnings on the film/series pages and on
  `/admin/youtube`. Further upload/verify/publish actions are blocked, while
  existing unpublish/removal controls remain available so an admin can manually
  hide an already-published official embed if needed. (Public film and episode
  pages still prefer a published official embed over the external source, so an
  existing published embed must be manually unpublished if it should not appear.)
- **Private notes**: the required internal note, optional permission/conversation
  reference and website-permission documentation are visible only on staff admin
  pages and through staff-only RLS. Filmmakers and the public cannot read them and
  there is no public "website only" option. Only administrators can create,
  change or remove an exception; moderators can read the status/note but cannot
  modify it.
- **Audit**: create/update/remove actions are written to the append-only
  `moderation_audit_logs` (`website_only_exception_created`,
  `website_only_exception_updated`, `website_only_exception_removed`).

## Required evidence and publishing checks

Creating an exception requires an administrator to record:

1. a required internal note;
2. an optional permission/conversation reference;
3. explicit confirmation that website-feature permission is documented; and
4. required details describing the documented website permission.

Publishing a website-only **film**, **series** or new **episode** additionally
requires, in both the server action and database RPC:

- an active exception whose website-feature permission documentation is present;
- a valid https external viewing video source accepted by the existing
  `parseViewingVideo` security rules (YouTube, Vimeo, or direct MP4/WebM/OGV
  file on a public host). The database mirrors this allowlist in
  `public.viewing_video_url_allowed(text)`.

The admin publication actions also perform a best-effort availability check
using the public YouTube/Vimeo oEmbed endpoints and block publication when the
provider explicitly reports the video as unavailable, private, removed or
embedding-disabled. Indeterminate network/provider failures allow publication
with a warning notice. Direct video files are not fetched server-side (to avoid
SSRF/unbounded downloads); they are validated by the URL rules and handled by
the in-page player. Nothing is ever downloaded or re-uploaded automatically.

Public submission wording, the YouTube Distribution Agreement version/text and
YouTube authorization rules were not changed. Automatic YouTube uploads remain
disabled by the server feature flag.

## Admin UI locations

- `/admin/submissions/[id]` — film review page: status/notes/evidence, existing
  upload warnings, viewing-source validation and admin set/update/remove forms.
- `/admin/series/[id]` — series review page: series status/evidence, inherited
  episode status, per-episode missing-source warnings, existing upload warnings
  and admin forms. Per-episode rights/moderation checks remain displayed.
- `/admin/submissions`, `/admin/films`, `/admin/series` — staff badges/note.
- `/admin/youtube` — active exceptions summary, existing-channel-upload warnings,
  and upload cards show the website-only state; blocked workflow controls are
  hidden while historical records remain visible.

## Migration

New migration (additive/backward-compatible, no existing migration files edited):

`supabase/migrations/20261226000000_website_only_exceptions.sql`

It adds the `website_only_exceptions` table with staff-only read RLS and
admin-only security-definer RPCs, the viewing-source allowlist helper, audit
entries, and updated YouTube/publication RPC guards. Existing Standard works and
existing upload history are unaffected.

### Development verification (isolated dev project only)

```powershell
pnpm.cmd env:check
pnpm.cmd db:push:dev
pnpm.cmd typecheck
pnpm.cmd lint
pnpm.cmd test
pnpm.cmd test:db
pnpm.cmd verify:migrations
pnpm.cmd build:local
```

Never run `db:push:dev` with production credentials; it targets the isolated dev
project `uyjtemlieyigayejfjkh` only.

### Production deployment (requires explicit owner approval; not yet performed)

Do not apply to production or deploy until the owner explicitly approves the
release in the current request. Follow `docs/DEVELOPMENT_WORKFLOW.md` and
`docs/PRODUCTION_OPERATIONS.md`:

1. Merge the approved feature branch through the PR/CI process (CI does not
   deploy or migrate production).
2. Take and verify a fresh encrypted production backup:
   ```powershell
   pnpm.cmd backup -- --out .local/backups/pre-release.enc
   pnpm.cmd backup:verify -- --file .local/backups/pre-release.enc > .local/backups/pre-release.verify.json
   ```
3. Apply the migration only after explicit approval, with the required guard
   flags:
   ```powershell
   $env:PRODUCTION_MIGRATION_APPROVED="YES"
   pnpm.cmd db:push:prod -- --confirm-production --backup-verified .local/backups/pre-release.verify.json
   Remove-Item Env:PRODUCTION_MIGRATION_APPROVED
   ```
4. Run the owner-approved production release workflow
   (`Cloudflare production release (manual approval)` on `main`, type
   `RELEASE_CLOUDFLARE`) and verify with:
   ```powershell
   pnpm.cmd smoke:prod
   ```
   (plus `GET https://indiesociety.online/api/health`).

The migration is backward-compatible with the previous app version, so the
database can be expanded before the app deploy; no immediate rollback migration
is required. If an app rollback is needed, the database migration does not need
to be undone for the old app to function. Do not reset/seed production or use
production credentials for tests.

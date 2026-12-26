# Indie Society — Administrator & Moderation Setup

## 1. Creating the initial administrator

Administrator access is **never** granted automatically to the first signup, and there is **no admin registration page or bootstrap HTTP endpoint**. Use the trusted local CLI script below (or the equivalent SQL) from the operator's machine.

### Prerequisites
1. The target person has created an account at `/signup` and **verified their email address** (their `profiles` row is created automatically by the `handle_new_user` trigger).
2. Your operator environment has `.env.local` with:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (Supabase Dashboard → Project Settings → API Keys → legacy `service_role` secret; **server-side only, never commit or expose to the browser**)
3. `pnpm install` has been run.

### Option A (recommended): local CLI bootstrap

```bash
# Preview only — verifies the account and prints the planned change
pnpm admin:grant --email you@example.com --dry-run

# Grant administrator
pnpm admin:grant --email you@example.com
# or by verified auth user id
pnpm admin:grant --user-id <auth-user-uuid>
```

What the script does:
- Finds the account by exact email (or id) and **requires `email_confirmed_at` to be set**.
- Requires the profile row to exist.
- Refuses silently if the account is already an administrator (idempotent).
- Updates `profiles.role = 'admin'` using the service-role key (server-side operation, trigger permits `service_role`).
- Writes an append-only `moderation_audit_logs` row (`action = 'admin_bootstrapped'`, actor null, metadata with target id/username) and an in-app notification.
- Never prints keys or tokens.

Then sign in at `/login` and open `/admin`. If you were already signed in, sign out and back in (or refresh) so the header picks up the new role.

### Option B: explicit owner SQL (Supabase SQL Editor / `psql`)

Run this as the project owner with a **verified** user id. It uses the same trigger flag the trusted RPC uses, and records an audit row:

```sql
-- Replace with the verified target auth user UUID (Dashboard → Authentication → Users)
begin;

select set_config('app.allow_role_change', 'on', true);

update public.profiles
set role = 'admin'
where id = '<VERIFIED-AUTH-USER-UUID>'
  and exists (
    select 1 from auth.users u
    where u.id = profiles.id and u.email_confirmed_at is not null
  );

-- Verify exactly one row was updated, then record the bootstrap:
insert into public.moderation_audit_logs (actor_id, action, new_status, metadata)
select null, 'admin_bootstrapped', 'admin', jsonb_build_object('method', 'owner_sql', 'target_user_id', p.id)
from public.profiles p
where p.id = '<VERIFIED-AUTH-USER-UUID>' and p.role = 'admin';

commit;
```

Do not share or commit this SQL with real user ids; never leave a web endpoint that performs it.

### After the first administrator exists
All further role management happens inside the application at **`/admin/users`** (administrators only):
- Administrators can assign `member`, `filmmaker`, `moderator` or `admin` via `admin_set_user_role`.
- An administrator cannot change their own role.
- The **last remaining administrator cannot be demoted**.
- Granting `filmmaker` creates a filmmaker profile if missing; every change is audited and notifies the user.
- Moderators have **no** access to `/admin/users` and cannot feature films or change the homepage spotlight.

The CLI script should not be needed again after this; you may remove `SUPABASE_SERVICE_ROLE_KEY` from `.env.local` when not running tests/scripts.

---

## 2. Accessing moderation tools

- Sign in with a `moderator` or `admin` account and open **`/admin`** (also available from the account menu → **Moderation**; staff also see a slim staff bar under the header).
- Route access is enforced server-side (`requireStaff()` in `app/admin/layout.tsx` plus per-page checks) **and** by database RLS/RPC role checks. Hiding links is not the security boundary.
- Non-staff who visit `/admin` are redirected to `/dashboard?error=forbidden` with an explanatory banner. Anonymous visitors are redirected to `/login`.

Staff navigation:
| Route | Purpose |
| --- | --- |
| `/admin` | Live counts (pending, changes requested, approved, published, rejected, drafts, users, filmmakers, open reports), pending queue preview, recent audit activity, quick links. |
| `/admin/submissions` | Filterable queue (all / draft / pending review / changes requested / approved / rejected). Desktop table + mobile cards. |
| `/admin/submissions/[id]` | Full review workspace. |
| `/admin/films` | Approved films with **Publish / Unpublish** and (admins only) featured toggle + ordering. |
| `/admin/reports` | Community report triage queue. |
| `/admin/users` | **Administrators only** — homepage filmmaker spotlight + role management. |
| `/admin/audit` | Read-only paginated audit log. |

---

## 3. Reviewing a submission

Open a pending item from the queue. The review page shows:
- Title, tagline, submitter (`@username` link to member profile), submitted/created dates, film metadata and status badges.
- **Synopsis**, **Artwork submitted** (poster + stills loaded through 1-hour signed URLs from the private `submission-media` bucket; nothing is public), **Credits**, **Declarations & links**, and the **No AI-Generated Visuals declaration block**:
  - Whether the filmmaker confirmed the declaration, the stored policy version, the confirmation timestamp, and the filmmaker's optional **creative process notes** (moderators only).
  - Policy reminder: human review only; never reject on an automated AI-detection score alone; filmmakers may clarify their process via feedback or a resubmission.
- **Pending revision** (if the film is an approved film with proposed changes): diff-style summary of proposed fields, poster, stills, credits, and whether its AI disclosure is inherited from the original approval or confirmed in the revision (including legacy policy versions). A single alert explains if approval is blocked because the original disclosure is undocumented or a material change needs a current updated confirmation.
- **Moderation history** (reviews with public feedback, private notes, violation category) and **Audit trail**.

### Recording a decision (pending submissions only)
Choose one radio option, complete the fields, click **Record decision**:
- **Approve** — feedback optional. Film becomes `approved` but **stays unpublished** until explicitly published.
- **Request changes** — feedback for the filmmaker is **required** (≥5 chars). Film becomes `changes_requested`; the filmmaker can edit and resubmit. Optional private notes/audit reason. Use this when you need clarification or evidence of creative process.
- **Reject** — feedback is **required**. Optional **Violation category**:
  - `AI-generated visual content` (only selectable with Reject) — marks the submission rejected under the **No AI-Generated Visuals** policy. The filmmaker's notification and feedback show this category. Rejected films cannot be published or approved later without a new submission.
  - Rights or ownership concern, Misleading information, Inappropriate content, Other policy concern.
  - If the category is AI-generated visual content, explain your human review in the feedback (what you observed and how the filmmaker's declaration/notes were considered).
- **Private moderation notes** are only visible to staff. **Audit reason** is an optional short line stored in the audit log.

Every decision writes a `moderation_reviews` row, an audit log entry (with policy version metadata where relevant) and a notification for the filmmaker.

### Approving / rejecting revisions on approved films
Revisions appear inside the film's review page under **Proposed revision**:
- **Approve & apply changes** accepts the approved film's documented original Human-Created Film Policy disclosure for ordinary revisions (even if recorded under an earlier policy version), or a current-policy confirmation in the revision for material AI/rights/ownership changes or missing original evidence. On approval the changes are applied atomically while preserving published status and original moderation/rights history; for a published film, new stills/poster are copied to public buckets and replaced copies removed.
- **Reject proposal** requires feedback and optionally a violation category (including AI-generated visual content).
- The public film page is unchanged while a proposal is pending or rejected. Pending revisions also appear in the **Changes requested** staff queue filter.

---

## 4. Publishing and unpublishing

Approval ≠ publication. Go to `/admin/films` (or use the buttons in the film's review header):
- **Publish** — available for approved, unpublished films. The server action:
  1. Copies the approved private poster to `film-posters` and every still to `film-stills` using generated paths.
  2. Calls `set_film_publication` to atomically set `publication_status='published'`, `published_at`, store public paths, and write audit + notification.
  3. On failure, rolls back copied public objects. A film without a public poster copy cannot be published.
- **Unpublish** — asks for confirmation, then clears public paths/featured state, deletes the public copies from both buckets and writes audit + notification. The film remains in the filmmaker's dashboard and can be published again later.
- Published films appear immediately in `/films`, genre filters, search, filmmaker pages, homepage sections and the sitemap; unpublished/rejected/pending films are never exposed publicly and their URLs return 404.

---

## 5. Featuring films & homepage spotlight (administrators only)

- `/admin/films` and the film review page show a **Featured placement** control to administrators: tick Featured, set an integer **Featured order** (0–10000; lower sorts first on the homepage) and **Save placement**. Unpublishing clears featured state. Moderators do not see an editable control and calling the RPC returns permission denied.
- `/admin/users` contains **Homepage filmmaker spotlight**: select an active filmmaker (or “No spotlight” to hide the homepage spotlight) and **Save spotlight**. Stored in `site_settings.featured_filmmaker`; validated that the selected user is an active filmmaker. Audited.

---

## 6. Community reports

`/admin/reports` lists reports newest first with status filter and counts. Each card shows:
- Target (film title linked to its public page when published, or filmmaker profile), reporter name/username, date, reason label (including **Suspected AI-generated visuals**), and the reporter's details.
- Update form: **Status** (`open`, `under_review`, `resolved`, `dismissed`) + **Resolution notes**. Notes are required when resolving or dismissing. Updating records the handler (`handled_by`), writes an audit entry with report metadata, and notifies the reporter in-app.
- Reports **never** remove content automatically. If a film violates policy, handle it through the film review page (reject a pending submission or unpublish an approved/published film). Do not treat a report as proof; review the target and ask for the filmmaker's clarification through feedback/creative-process notes.
- Reporters see only their own reports; anonymous users cannot create reports; DB rate limit is 10 reports/hour and duplicate open reports per reporter/target are rejected.

---

## 7. Audit log

`/admin/audit` shows timestamp, actor, action, linked film (when still present), previous → new status and reason, newest first, 30 per page. Actions include:
`submitted`, `approved`, `changes_requested`, `rejected`, `published`, `unpublished`, `featured`, `unfeatured`, `revision_approved`, `revision_rejected`, `report_<status>`, `role_changed`, `spotlight_set`, `spotlight_cleared`, `admin_bootstrapped`.
Records cannot be updated or deleted through the application, RPCs, service role or SQL by any user (trigger); only FK `ON DELETE SET NULL` maintenance is allowed when referenced users/films are removed.

---

## 8. Transactional email delivery (administrators, Phase 1.5)

- `/admin/emails` (visible to administrators in the admin nav as **Emails**) shows counts for `queued`, `sending`, `sent` and `failed`, plus the latest 100 delivery records.
- Recipient addresses are **masked** in the UI (e.g. `e******@indiesociety.test`); full addresses are never rendered to staff in this view. Notification title/body snapshots exclude private moderation notes.
- Warnings appear if `RESEND_API_KEY`/`EMAIL_FROM` or `CRON_SECRET` are not configured. Unconfigured rows stay queued and no send is attempted.
- A **failed** row shows its last error and a **Requeue** button. Requeue calls `admin_requeue_email` (admin-only, audited as `email_requeued`), resets attempts/status to queued and clears the previous error/sent fields. Only failed rows can be requeued; only an administrator can call the RPC (moderators can view moderation tools but not `/admin/emails`).
- The worker endpoint `/api/cron/email` is never publicly callable: it requires `Authorization: Bearer $CRON_SECRET`.
- Full provider/SMTP setup and verification steps are in `docs/EMAIL_SETUP.md`.

---

## 9. Curated open-licensed films (administrators, Phase 1.5)

- `/admin/curated` (admin nav: **Curated open films**) is the administrator-only import workflow for complete, legally reusable open-licensed films. It never creates filmmaker accounts, sets `owner_id NULL`, and labels records **Curated Open-Licensed Film** so they are never presented as filmmaker submissions.
- **New curated import** / **Edit curated record** records title, synopsis, year/runtime (minutes + exact seconds), country/language/genres, verified full-film viewing URL (YouTube/Vimeo/direct HTTPS), poster/still uploads (private `submission-media`), credits, original creator/studio, exact license name/URL, required attribution, copyright notice, license exceptions, modifications, original source/video source/evidence URLs, No AI visual compliance evidence, verification date, artwork source/usage notes and playback/end-credit notes.
- Each edit page includes a staff-only private playback preview so staff can verify controls, seeking, audio and the original credits roll before review. Nothing is public while draft.
- Saving keeps the record private (`draft`, `unpublished`). **Submit for review** (admin only) validates completeness + current No AI policy declaration and moves it to `pending_review`; staff then approve or reject it on `/admin/submissions/[id]` (curated records cannot be sent back via "changes requested"; rejected records are reopened for editing by saving again). **Publish** on the staff review page remains a separate moderator/admin action and copies private poster/stills to public buckets. Admin-only **Featured placement** works after publication.
- Audit log actions include `curated_created`, `curated_updated`, `curated_reopened`, `curated_submitted`, `approved`/`rejected`, `published`/`unpublished`, `featured`/`unfeatured`. Service-role preparation (trusted local import script) is flagged in metadata; only real staff accounts can submit/approve/publish.
- Public curated film pages display the **Curated Open-Licensed Film** badge, creator/studio (no fake filmmaker profile link), original source/license links and a **Film credits & licensing** section (attribution, copyright, exceptions, modifications, artwork notes, No AI evidence, verification date).
- **Current status:** five verified films are prepared as private drafts awaiting a real administrator's review/publication: see `docs/CURATED_OPEN_FILMS.md`.

---

## 10. YouTube film upload quality requirements (manual-first workflow)

Before queuing/uploading any film to the official Indie Society YouTube channel, staff must follow the full checklist in `docs/YOUTUBE_UPLOAD_QUALITY_CHECKLIST.md`:

- Confirm the specific film's creator YouTube distribution authorization is current/active and approved, with no open dispute or removal request.
- Download the filmmaker's original file when available; otherwise use the creator-approved source at its highest available resolution/frame rate/quality (never accept a low default download quality; merge high-quality video/audio streams correctly without unnecessary re-encoding).
- Verify the local file's actual resolution, frame rate, duration, video/audio tracks and playback before uploading; do not upscale or claim an unverified resolution. Record any genuine source limitation.
- Upload with the verified title, description, creator attribution/credits, thumbnail and settings; wait for YouTube HD/4K processing to finish before judging playback quality.
- Check YouTube checks/claims and restrictions (never file a false dispute or bypass a restriction). Verify the highest playback quality actually offered and the public film page official embed. For replacements, keep the old upload public until the new upload and page link are verified, then make the old duplicate unlisted (do not delete it) and record old/new URLs.

For managed content/UI updates, the `/admin/youtube` page includes a local quality checklist reminder prepared for the next approved app release; no production deploy is performed for routine manual uploads.

## 11. Current administrator setup status (23 December 2026)

- Hosted database has **0 users / 0 profiles / 0 films**. No administrator account has been created yet; the first real administrator must sign up, verify their email, and be granted admin with `pnpm admin:grant --email …` after deployment.
- The earlier exposed Supabase default secret key was rotated and deleted; the replacement server key (`indie_society_server`) is stored only in gitignored local config. Legacy `SUPABASE_SERVICE_ROLE_KEY` remains for local scripts/tests; prefer `SUPABASE_SECRET_KEY` for the deployed email worker.
- `/admin/emails` was verified in E2E: admin can read records, recipients are masked, a simulated failed row can be requeued with audit; moderator access to `/admin/emails` is denied.

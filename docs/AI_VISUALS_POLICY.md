# Official Policy: No AI-Generated Visuals

**Status:** Active platform policy in Phase 1. Policy version: `2026-12-23.1` (stored in code and database).

## Statement

> **Indie Society is dedicated to human creativity. We do not accept films or artwork containing AI-generated visuals.**

Indie Society supports human-created filmmaking and visual artistry. Films containing generative AI-created visuals are **not eligible for publication**.

## What is prohibited

Generative AI-created visual content in the film or any submitted visual material, including:

- AI-generated video footage, scenes or shots
- AI-generated animation, characters, backgrounds or environments
- AI-generated visual effects
- AI-generated film posters, thumbnails, promotional imagery or other submitted visual assets
- AI-generated visuals that have merely been edited by hand afterwards — human editing does not make them eligible

## What remains permitted

- Traditional CGI and 3D animation built with conventional modelling/animation tools
- Digital illustration, painting, photography and film scans
- Practical effects, miniatures, prosthetics and in-camera work
- Compositing, colour grading, rotoscoping, matte painting and non-generative editing tools
- Software that includes AI-assisted features **as long as no generative AI-created visual content is used** in the film, artwork or other submitted visual materials

Do not automatically prohibit a work merely because the creator used software that has AI-assisted features. The restriction applies to generated visual content.

## Mandatory filmmaker declaration

Exact wording (checkbox is **never preselected**; filmmaker must actively tick it):

> **I confirm that my film and all submitted visual materials contain no generative AI-created imagery, footage, animation, or other visual creative content.**

The declaration, its policy version (`2026-12-23.1`) and the confirmation timestamp are stored in Supabase. The same confirmation is required again when an approved film's owner proposes a revision with new visual materials (the revision form resets the declaration to unchecked).

## Where the policy is displayed

- `/submission-guidelines#no-ai-visuals` — full section titled **No AI-Generated Visuals** with plain-language explanation, prohibited/permitted technique lists, declaration text, human-review note and consequences.
- `/submit` and `/submit/[id]` — a visible policy panel is shown above the wizard before the filmmaker begins (every mode: new, edit, revision).
- Wizard Step 4 — required declaration checkbox (highlighted, never preselected) + policy link + optional **creative process notes** for moderators.
- Wizard Step 5 — declaration summary shown before submission; confirmation of submission guidelines required.
- `/about` — the official statement and explanation.
- `/guidelines` — rules for filmmakers and the "content we will not publish" list.
- `/terms` — filmmaker representations and enforcement consequences.
- Homepage submission section — short statement and policy link.
- `/privacy` — describes stored declaration/version/timestamp and creative-process notes.
- Report dialog — allows reporting suspected AI-generated visuals; explains human review, no automated detection score.
- Reviewer page (`/admin/submissions/[id]`) — declaration status, policy version, confirmation timestamp, creative process notes, and policy reminders.
- Reviewer decision form — **AI-generated visual content** violation category (available only with Reject) with tailored guidance.

## Server-side and database enforcement

| Layer | Enforcement |
| --- | --- |
| Validation (`lib/validation/film.ts`) | `declarationsSchema.noAiVisualsConfirmed` boolean; `submissionReviewSchema` requires it true (exact declaration message); `revisionProposedDataSchema` requires `no_ai_visuals_confirmed: true` and current `no_ai_policy_version` if supplied. |
| Server actions (`lib/actions/films.ts`) | Draft save persists declaration; revision submission validates via schema. Policy version/timestamp are never accepted from clients. |
| `films` columns | `no_ai_visuals_confirmed`, `no_ai_policy_version`, `no_ai_confirmed_at`, `creative_process_notes`. |
| Constraints | `films_no_ai_declaration_recorded` / `_consistent` (confirmed ⇔ version + timestamp present), `films_submitted_requires_no_ai_declaration` (pending_review/approved/rejected require confirmation), `films_published_requires_no_ai_declaration` (published requires confirmation). |
| Triggers | `films_before_insert` / `films_before_update` write the canonical version (`current_no_ai_policy_version()`) and `now()` when the owner actively confirms, clear them when unchecked, block clients from spoofing metadata, and lock changes once the film is no longer draft/changes_requested. |
| RPC `submit_film_for_review` | Refuses submission without confirmation, timestamp, or current policy version. |
| RPC `set_film_publication` | Refuses publish without confirmation and timestamp (matches constraint). |
| RPC `moderate_film` / `review_film_revision` | Approve/reject/change decision recorded with optional `violation_category`; category allowed only with rejection; AI category requires rejection (RPC + CHECK constraints). |
| Revision triggers / RPC | `film_revisions` stores declaration + version + timestamp derived from proposal JSON (never client-supplied metadata); `review_film_revision` approval requires confirmed declaration, timestamp, and current policy version; rejection may carry violation category. |
| `my_film_feedback` view | Exposes `violation_category` to the owner (never private notes). |
| Reports | `reports.reason` CHECK includes `ai_generated_visuals`; `reportSchema` requires at least 10 characters of description for this reason. |

## Human review — no automated rejection

- The platform has **no** automated AI-detection scoring and no code path rejects or removes content based on a score.
- Reports and moderator decisions are made by humans. Reviewer UI explicitly reminds moderators: never reject based solely on an automated AI-detection score.
- Filmmakers can supply **creative process notes** (moderators only) and can respond to feedback/change requests with clarification or evidence of their process. The moderation decision form accepts Feedback for the filmmaker and private notes. Rejection feedback can explain the observed issue and invite the filmmaker to contact the team with evidence of process if they believe the decision is in error.
- Any future detector integration must remain a review aid only — never an automatic decision-maker.

## Moderation outcome and consequences

- A pending submission may be rejected with the **AI-generated visual content** violation category and required feedback. Rejected films are ineligible for publication; `set_film_publication` refuses non-approved films and `published_films` excludes them.
- Revisions proposing AI-generated visuals are rejected; the public film stays unchanged.
- If a published film is found to violate the policy, moderators unpublish it (removing it from public catalogue, search, sitemap and public storage copies); the record and audit history remain.
- Reports of suspected AI-generated visuals are reviewed by a moderator; reports never auto-remove content.

## Changing the policy or version

Policy text and version must change together:
1. Update `NO_AI_VISUALS_*` constants in `lib/policy/ai-visuals.ts`.
2. Add a migration that updates `public.current_no_ai_policy_version()` (same value).
3. Pending revisions created under an older version cannot be approved until the filmmaker resubmits with confirmation under the new version (handled automatically by the version checks). Existing drafts must re-confirm at submission. Existing published films with older version remain published until reviewed/unpublished; if re-confirmation is required for all content, add an explicit editorial process.
4. Update the statements on `/about`, `/submission-guidelines`, `/guidelines`, `/terms`, `/privacy` if wording changes, and run all test suites.

## Test coverage

- Unit: declaration wording exact, not preselected, submission rejected without it; revision proposal requires confirmed declaration/current version; AI category only with rejection; report reason requires details; URL/provider tests for embedded playback.
- Database security: submission blocked without declaration; metadata cannot be spoofed by owners; declaration locked after submit; revision approval blocked without current confirmation; moderator rejection with AI category recorded in `moderation_reviews`/`moderation_audit_logs`/notification; rejected films cannot be published and are absent from `published_films`; report reason `ai_generated_visuals` accepted and private; rejected film cannot be reported; DB policy version equals app constant.
- E2E: policy notice visible before wizard; declaration never preselected and blocks continuing when unticked; declaration/meta/creative notes stored on submit; reviewer sees declaration/creative notes and AI category select; moderator rejects a submission with AI category; filmmaker sees category & feedback, not private notes; 404 on rejected film; public statements on About and Submission Guidelines.

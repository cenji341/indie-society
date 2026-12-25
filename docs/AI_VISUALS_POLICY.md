# Official Policy: Human-Created Films

**Status:** Active platform policy (supersedes the strict "No AI-Generated Visuals" policy from `2026-12-23.1`). Policy version: **`2026-12-23.2`** (stored in code and database).

## Official statement

> **Indie Society is a platform dedicated to human creativity and independent filmmaking. We welcome films that use AI as a minor supporting tool, but we do not accept films where AI-generated visuals make up a substantial part of the creative work. Our focus is on celebrating real filmmakers, original storytelling, and human artistic expression.**

AI may be used as a minor supporting tool, but films must remain predominantly human-created. Judge the actual contribution of AI to the finished film — do not reject a film simply because AI was used somewhere in its workflow.

## Allowed

- Traditional filmmaking and animation.
- Human-created digital art and visual effects.
- AI-assisted editing, restoration, or cleanup.
- AI-powered audio cleanup and technical enhancements.
- Minor AI-generated visual effects.
- Small amounts of incidental AI-generated background imagery.
- AI-assisted production tools that do not replace the filmmaker's primary creative work.

## Not accepted

- Primarily AI-generated films.
- Films with substantial AI-generated scenes or sequences.
- Films that depend on AI-generated imagery as their main visual identity.
- Films that present largely AI-generated animation as human-created work.
- Filmmakers who misrepresent the extent of generative AI used.

Minor AI assistance does **not** automatically prevent approval. Moderators evaluate the overall creative contribution rather than enforcing an arbitrary percentage threshold.

## Submission disclosure

Filmmakers answer one required question on Step 4 of the new-submission wizard. Ordinary revisions of already-approved films inherit the approved film's documented disclosure (including a legacy policy version) and do not require re-accepting the policy. A new, current-policy disclosure is requested only when a revision materially changes AI involvement, rights or ownership, or when the approved film has no documented disclosure:

> **Was generative AI used to create any visual elements in this film?**
>
> - **No.**
> - **Yes, for minor supporting elements.**
> - **Yes, for substantial visual content.**

There is no preselected answer. Choosing minor supporting elements reveals an optional explanation field; choosing substantial visual content shows a warning that the film may not qualify. Selecting minor or substantial does not automatically block submission — the disclosure and the finished film are reviewed by a human moderator.

The disclosure stores `ai_visual_use` (`none`, `minor_supporting`, or `substantial`), optional `ai_visual_use_explanation`, the canonical policy version, and the confirmation timestamp. Filmmakers may also provide optional private creative-process notes. Legacy columns (`no_ai_visuals_confirmed`, `no_ai_policy_version`, `no_ai_confirmed_at`) remain in the schema and are kept in sync for compatibility.

## Where the policy is displayed/used

- `/submission-guidelines#human-created-films` — official statement, allowed/not-accepted lists, submission disclosure options and human-review explanation (legacy anchor `#no-ai-visuals` retained).
- `/submit` and `/submit/[id]` — policy panel before the wizard and radio-group disclosure in Step 4 for new submissions and edits; revision proposals show their inherited original disclosure (or require an updated confirmation only for material changes/missing original evidence).
- Step 5 — review summary shows the selected AI-use disclosure and the substantial-use warning when applicable.
- `/about`, `/guidelines`, `/terms`, `/privacy` — updated policy wording, filmmaker responsibilities and data descriptions.
- Public film cards/hero/detail pages — **Human-Created Film** badge (replaces the old No AI badge) for approved, published films; Official Selection remains featured-only.
- `/admin/submissions/[id]` — shows the filmmaker's AI-use answer, explanation, policy version, timestamp, legacy/current metadata, substantial-use warning for reviewers, and proposed revision disclosure.
- `/admin/curated` — curated records record AI use plus **Visual authorship & AI disclosure notes** (available information rather than requiring exhaustive proof of zero AI).
- Reports — reason label updated to "Suspected primarily/substantially AI-generated visuals"; report dialog explains human review and no automated detection score.
- Moderation violation category internal value `ai_generated_visuals` retained for compatibility, label updated to "Primarily or substantially AI-generated visuals".

## Server-side and database enforcement

- `lib/validation/film.ts`: `declarationsSchema` includes `aiVisualUse` and `aiVisualUseExplanation`; `submissionReviewSchema` requires a non-empty `aiVisualUse` for new submissions; `revisionSubmissionSchema` allows ordinary revisions to inherit the original disclosure; `revisionProposedDataSchema` accepts null/empty explanations and legacy policy versions for inherited/legacy proposals.
- `lib/policy/revision-disclosure.ts`: evaluates revision inheritance, material AI/rights/ownership changes, legacy policy versions, and missing original disclosures; `lib/actions/films.ts` requires and records an updated current disclosure only when needed; `lib/actions/moderation.ts` and the staff review page use the same evaluation.
- `lib/policy/ai-visuals.ts`: version `2026-12-23.2`, statement, question, labels, allowed/prohibited lists, human-review note and moderation categories. Legacy `NO_AI_*` export aliases map to the updated wording for compatibility.
- Migration `20261224140000_revision_disclosure_inheritance.sql`: adds `film_revisions.ai_disclosure_source`, makes the revision trigger inherit documented original disclosures/approval timestamps for ordinary updates (including legacy policy versions), and updates the revision approval gate to accept inherited disclosures while requiring current confirmations for material changes or missing original evidence.
- Migration `20261223120000_human_created_film_policy.sql` + fix `20261223120100_fix_human_created_trigger_sync.sql`:
  - adds `ai_visual_use`, `ai_visual_use_explanation`, `ai_policy_version`, `ai_confirmed_at` on `films` and `film_revisions`;
  - updates `current_human_created_film_policy_version()` and keeps `current_no_ai_policy_version()` as a compatibility wrapper;
  - backfills existing confirmed records to `none` with version `2026-12-23.2`; existing drafts with no disclosure stay unanswered;
  - drops the old strict constraints and adds validity, length, consistency, submission-time and publication-time disclosure constraints;
  - `films_before_insert` / `films_before_update` derive policy version/timestamps and sync legacy columns; clients cannot spoof metadata; disclosures are locked after submission (revisions use the separate revision flow);
  - `film_revisions` trigger derives disclosure metadata from `proposed_data` and keeps legacy columns consistent;
  - `submit_film_for_review` blocks submission without a disclosure and current policy version;
  - `set_film_publication` blocks publication without a current disclosure;
  - `moderate_film` / `review_film_revision` update notifications and audit metadata; rejection category still requires rejection (revision inheritance/approval gate superseded by `20261224140000_revision_disclosure_inheritance.sql`);
  - `admin_set_curated_ai_disclosure` lets administrators record AI-use disclosure for curated drafts/rejected records; `admin_save_curated_film` remains the curated data entry RPC;
  - `curated_film_metadata.visual_authorship_notes` stores available visual-authorship/AI notes (legacy `no_ai_evidence` column kept in sync).

## Human review — no automated rejection

- No automated AI-detection score can reject, approve or remove content.
- Moderators distinguish human-created films, human-created films with minor AI assistance, and primarily/substantially AI-generated films.
- Minor AI assistance must not automatically prevent approval; moderators review the actual contribution of AI and the film as a whole.
- Filmmakers can provide clarification or evidence through feedback; reports require human review before any action.

## Existing curated imports (Commons films)

The updated policy was applied to four Wikimedia Commons imports. Available evidence was reviewed against each Commons file page, creator/source pages and the film visuals; exhaustive zero-AI proof was not demanded.

| Film | Creator | Source / Commons file | License | Policy / rights status |
| --- | --- | --- | --- | --- |
| Travelling Light (2017) | Alok Utsav | YouTube `ZO-0FnM_IuM` / `File:Travelling_Light_-_Stopmotion_Film.webm` | CC BY 3.0 (manual LicenseReview 2018-09-27) | Qualifies — documented hand-made stop motion (13,000 frames, 20+ shooting days, 24 fps), human credits and soundtrack verified; **approved & published** 23 Dec 2026 |
| The Day I Helped Save the World (2012) | Gary Mirabelle | Vimeo 53899310 / `File:The_Day_I_Helped_Save_The_World.webm` | CC BY 3.0 (VimeoReview 2021-06-06) | Qualifies — hand-made stop motion at 24 fps with conventional CG effects, made alone over ~2 years; all credits (writing/directing/producing, camera, lighting, model making, CG, music) verified; **approved & published** 23 Dec 2026 |
| Breakfast at the Bodega (2022) | Marina Elise Barham (Marina Elise) | Vimeo 763150738 / `File:Breakfast_at_the_Bodega.webm` | CC BY 3.0 (human LicenseReview by King of Hearts 2025-08-09) | Qualifies — live-action 4K short filmed in Brooklyn with named cast/crew, original score by Bradley Thomas Turner, conventional VFX by Jesse Threatt; no third-party music/footage/artwork credits; **approved & published** 23 Dec 2026 |
| Hands (2009) | Ramin Mazur | Vimeo 7467573 / `File:Hands_short_film.webm` | CC BY 3.0 (VimeoReview 2020-08-06) | **Unresolved / blocked** — no on-screen credits, production notes or visual-creation evidence; original Vimeo source is unavailable; audio track has no documented music/sound/third-party permissions. Private draft with `ai_visual_use = NULL` (unanswered) so it cannot be submitted, approved or published until a human resolves soundtrack/third-party rights and visual-authorship evidence. |

Full verification details are in `docs/WIKIMEDIA_FILMS.md` and `docs/CURATED_OPEN_FILMS.md`. Travelling Light, The Day I Helped Save the World and Breakfast at the Bodega are **approved and published** with public pages and originals/attribution displayed; Hands remains unpublished. Redistribution rights: all three published films are resolved under CC BY 3.0 with required attribution; Hands remains unresolved for the reasons above. No fake filmmaker accounts were created.

## Copyright and licensing

The policy change does **not** relax copyright or licensing verification:

- Films must have appropriate permissions for hosting and redistribution.
- Creative Commons films must satisfy license requirements (attribution, license link, exceptions).
- A film being free to watch does not grant permission to host it.

## Moderation outcome and consequences

- A pending submission may be rejected with the **Primarily or substantially AI-generated visuals** category (internal `ai_generated_visuals`) and required feedback.
- Rejected films are ineligible for publication.
- Revisions proposing content that breaches the policy are rejected; the public film stays unchanged.
- Published films found to breach the policy may be unpublished by a moderator (removing public catalogue/storage copies); the record and audit history remain.
- Reports are reviewed by a moderator; reports never auto-remove content.

## Changing the policy or version

1. Update the constants in `lib/policy/ai-visuals.ts`.
2. Add a migration that updates `public.current_human_created_film_policy_version()` (and compatibility wrapper if still present) to the same value.
3. Ordinary revisions inherit documented disclosures recorded under earlier policy versions; do not invalidate them solely because the original policy version is older. Material changes (AI involvement, rights or ownership) and missing original disclosures require a current-policy confirmation. Existing drafts must answer at submission. Existing published films remain published until reviewed/unpublished unless an editorial re-confirmation process is explicitly started.
4. Update public policy pages and run all test suites.

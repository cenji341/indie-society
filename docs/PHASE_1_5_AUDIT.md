# Indie Society — Phase 1.5 Baseline Audit

Date: 23 December 2026
Repository: `C:\Users\bellc\indie-society` (branch `main`, no remote configured)

## 1. Repository and Git baseline

- Starting working tree: clean at commit `8944b38` (`docs: record final verification state...`), with local history `600a612 → 84e4c8d → 701d88a → 8944b38`.
- **Critical finding (remediated before new work):** three root-level junk files whose **filenames were Supabase key material** (legacy anon JWT, publishable key, and a `sb_secret_…` secret key) were tracked in the initial Phase 1 commit. Their contents were not key values (short path-like text), but the secret filename itself was in Git trees/history.
  - Removed the files from the working tree and rewrote the local-only Git history (`git filter-branch` index filter + reflog expiry + aggressive GC) to remove them from every commit. No remote exists; no shared history was rewritten.
  - Verified `0` tracked paths and `0` reachable/all Git objects containing the current secret values.
  - **Rotated the exposed secret key** via the Supabase Management API: created replacement `indie_society_server`, updated local `.env.local`/`.local/keys.json` without printing values, deleted the old default secret key, and verified the old key returns HTTP 401 while the new key returns HTTP 200. No new secret value is stored in the repository.
  - Because history changed locally, baseline commit hashes are now `8fcc0e4 → 197d8d5 → d2c315e → cf88365` (content otherwise identical).
- No remote repository or Vercel deployment exists. No deployment or remote creation was performed (requires owner approval).
- Environment: Windows 11, Node.js v26.14.0, pnpm 12.30.1, Git 2.51.0. Docker/WSL are not available, so local Supabase CLI stack is not usable; hosted Supabase project `indie-society` (`npxhpftsogmnwakgfrkz`, PostgreSQL 17, us-west-2, ACTIVE_HEALTHY) is used for integration/security/E2E verification.
- `.env.local` is present and gitignored; required public Supabase values, tooling-only `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, and rotated `SUPABASE_SECRET_KEY` are configured locally. `.env.example` is tracked after un-ignoring explicitly.
- `AGENTS.md` (Next.js 16 agent rules) present; no unrelated code found. No legacy framework versions to resolve.

## 2. Baseline checks (before Phase 1.5 changes)

| Check | Result |
| --- | --- |
| `pnpm typecheck` | PASS (0 errors) |
| `pnpm lint` | PASS (0 errors) |
| `pnpm test` | PASS — 72 tests / 4 files |
| `pnpm build` | PASS — production build compiled |
| Hosted DB baseline | Clean: 0 users, profiles, films, reports, storage objects, reviews; 10 genres; empty spotlight setting (audit rows from Phase 1 tests purged via owner SQL maintenance with immutability trigger re-enabled) |
| `pnpm db:push` migration history | 9 migrations applied & recorded in `supabase_migrations.schema_migrations` |

Not rerun as part of this baseline snapshot: `pnpm test:db` (20 tests) and `pnpm test:e2e` (8 tests) were green at Phase 1 handoff; they are re-run in Phase 1.5 verification.

## 3. Functional and security gaps found

### A. Critical / high
1. **Tracked secret material in filenames** (above) — remediated and key rotated.
2. **No Content Security Policy or security headers** — `next.config.ts` only disables `X-Powered-By`; `proxy.ts` sets no CSP/HSTS/Referrer-Policy/X-Content-Type-Options/Permissions-Policy/clickjacking protection.
3. **No transactional email delivery** — submission/moderation/report/role notifications exist only as in-app records; no outbox, retry/dedupe mechanism, provider configuration, worker endpoint, or notification preference. Supabase Auth built-in SMTP remains rate-limited and unverified for real inbox delivery.
4. **Production diagnostics absent** — no health endpoint, no structured/redacted server logging, no admin view/requeue workflow for failed emails. Backups: Management API reports `walg_enabled=true`, `pitr_enabled=false`, `backups=[]`; backup-schedule endpoint requires Enterprise plan → **do not claim automated backups/PITR are available**. Document manual backup/recovery limitations.

### B. Medium
5. **Design system superseded** — tokens are the old red-accent Darkroom palette (`#0b0b0d`, `#d64a43`) and hardcoded red/gray colors appear in ~25 components (`red-dot`, `#d2cfc8`, `#f3b0aa`, etc.). Must migrate to mandatory Classic Darkroom palette: `#0E0E0D` bg, `#181816` surfaces/cards, `#F2EFE9` text, `#8F8C84` muted, `#D4AF37` primary gold, `#C9A44C` secondary brushed gold, with accessible dark text on gold buttons.
6. **Public experience below Phase 1.5 direction** — homepage is an editorial hero + grids; it lacks a full-bleed real-film featured hero with Watch Film/Details/Watchlist actions and horizontal Netflix-style film rows (Featured, Recently Added, populated genre rows) with accessible carousel controls; no route-level homepage skeleton; no "Official Selection" public badge treatment or public "No AI-Generated Visuals" trust badge; featured labeling needs alignment with designated selections.
7. **Contact page** has no operator email configured (shows honest warning). Either a secure contact mechanism or clear pending state + owner action is required. No contact destination can be invented.
8. **Legal/policy pages** are initial drafts requiring owner/legal review; operator legal entity/address/contact email are deliberately blank. No certifications claimed.
9. **`.env.example` encoding artifacts** — punctuation was mangled (UTF-8 vs console encoding) in some comments; clean it and document new email/cron/security variables.
10. **Vercel deployment prep** — no `vercel.json`, no cron definition for email worker, no env validation of production canonical URL guidance, no deployment smoke script/checklist.

### C. Verified strengths to preserve
- No AI-Generated Visuals policy (version `2026-12-23.1`, exact declaration, server/DB enforcement, human review, violation category, report reason, revision reset) — must remain intact. Policy docs/tests exact.
- RLS on all tables, column-level grants, security-definer RPCs, immutable audit log, private/public storage separation, role protections (self-role change blocked, last-admin protected, admin-only role/feature/spotlight RPCs).
- Auth SSR patterns, open-redirect protection, Supabase Auth email verification/reset configuration; form handling fix (manual submit handlers preserve values on errors).
- Embedded video privacy model: click-to-play YouTube nocookie/Vimeo, direct MP4/WebM/OGV native `<video>`, external fallback for non-embeddable sites.
- 404 protection for unpublished/rejected/unknown films (real HTTP 404 via separate catalogue route group), sitemap/robots/noindex rules, structured data.
- Unit/RLS/E2E test suites and helpful docs from Phase 1.

## 4. Phase 1.5 implementation plan (checklist)

- [x] Inspect baseline, read docs/config/migrations/tests; baseline lint/typecheck/test/build.
- [x] Remediate tracked secret filenames (local history rewrite) and rotate exposed Supabase secret key; verify revocation.
- [ ] Add email outbox migration (table, RLS, trigger, claim/sent/failed/admin-requeue RPCs, notification preference column).
- [ ] Implement branded HTML/text email templates, Resend HTTP adapter (server-only), idempotent/retryable worker, secret-protected cron route, admin outbox page, settings email preference, tests.
- [ ] Add CSP nonce + security headers in `proxy.ts`, force dynamic auth pages for nonce compatibility, health endpoint, redacted structured logging, error/failure observability hooks, `.env.example`/vercel/cron config.
- [ ] Classic Darkroom gold palette tokens + replace hardcoded colors/classes across UI; accessible gold buttons/statuses/badges.
- [ ] Public redesign: Netflix/IMDb-inspired featured-film hero with real artwork/actions, horizontal accessible film rows (Featured, Recently Added, populated genres), homepage skeleton, polished film cards/hover+focus states, film detail structured info/badges, filmmaker/profile polish, auth/dashboard/admin palette consistency.
- [ ] Audit contact/legal/SEO pages; keep owner-review markers accurate; verify zero-film metadata/sitemap behavior; add regression tests.
- [ ] Backup/recovery, incident response, email setup, security checklist, deployment docs, launch checklist, final report.
- [ ] Re-run full tests (typecheck/lint/unit/DB/E2E/build) and visual browser inspection at 320/375/390/430/768/1024/1440/1920 px; fix defects; commit clean history.

## 5. Launch blockers expected to remain owner-driven
Custom SMTP + verified sending domain; Resend/provider account + `RESEND_API_KEY`/`EMAIL_FROM`/`CRON_SECRET` configuration and real inbox delivery test; Vercel/GitHub account authorization for remote/deployment/custom domain; legal review and real operator legal/contact details; backup plan decision (PITR/Enterprise or manual dump procedure); first real administrator creation after owner registration/verification.

## 6. Phase 1.5 implementation & final verification addendum

All planned Stage 1–13 work plus the film-first homepage correction and curated open-film import were implemented and verified locally (details in `docs/PHASE_1_5_FINAL_REPORT.md` and `docs/LAUNCH_CHECKLIST.md`):

- Security/incident: secret cleanup/key rotation verified; CSP/security headers; canonical redirect origin; health endpoint; redacted logger; docs.
- Email: outbox migration/triggers/RPCs/RLS; templates/provider/worker; authenticated cron route; admin `/admin/emails`; settings preference; docs (`EMAIL_SETUP.md`); provider not configured and real delivery not verified.
- Design: mandatory Classic Darkroom gold palette; desktop left rail + global search; film-first hero/rows/right discovery sidebar/discord invite/footer; audience-first empty-catalogue hero with no submission CTA; film detail/licensing/credits; dashboard/admin palette consistency; reduced motion and tested responsiveness.
- Curated films: admin-only import workflow, metadata/RLS/audit, public licensing UI, entity-aware player, five verified private drafts (Sintel, Tears of Steel, Big Buck Bunny, Spring, Elephants Dream) with real-browser playback/end-credit verification; intentionally unpublished pending real admin review.
- Verification: 0 TS/ESLint errors; production build passes; 95 unit tests, 29 DB tests, 12 Playwright E2E tests (including 320/375/390/430/768/1024/1440/1920px responsive checks). Hosted test data cleaned; five curated drafts remain private drafts; audit test rows purged with owner maintenance SQL.
- Remaining blockers are external/owner actions (production deployment/domain, real SMTP/Resend delivery test, legal/contact details, backups/PITR, first real admin and curated-film publication).

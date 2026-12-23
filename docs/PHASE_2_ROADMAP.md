# Indie Society — Phase 2 Roadmap

Phase 1 delivers a secure foundation: real auth, profiles, filmmaker onboarding, film submissions with drafts/uploads, human moderation, revisions, publication, featured/spotlight, discovery, watchlist, reports, in-app notifications, the No AI-Generated Visuals policy, and embedded in-page playback from YouTube/Vimeo/direct video URLs. Phase 2 builds community and depth on these foundations. Items are ordered by likely value and dependency readiness.

## 1. Community engagement
- **Ratings & reviews UI** — activate the existing locked-down `ratings` table: public aggregate scores, per-member rating (1–5 with review text), edit/delete own ratings, spoiler flags, moderation/reporting for reviews. Must keep RLS (owner-only writes) and expose only aggregated/public review data.
- **Public watchlists & lists** — share watchlist or curated lists; privacy toggle per list.
- **Follow filmmakers** — follow/unfollow, follower counts, activity feed of newly published films.
- **Comments / discussions** — per-film discussion threads with reporting, moderation tools, rate limiting, and email/in-app notifications. Requires careful moderation design and costs.
- **Filmmaker-to-filmmaker collaboration** — callouts/crew listings, messaging or contact requests with anti-spam limits.

## 2. Editorial, curation & discovery
- **Curated collections** — admin/moderator-edited collections (“Seasons”, “Debut shorts”, “Documentary focus”) with editorial copy and artwork slots, scheduled homepage modules.
- **Editorial content** — interviews, festival notes, filmmaker journals (admin-edited pages, SEO structured data, RSS).
- **Advanced discovery** — Postgres full-text search (`tsvector` + GIN) across title, synopsis, credits; multi-select genre exclusion; mood/theme tags curated by moderators; saved searches; recommendations based on favorites/ratings (privacy-conscious).
- **Personalized homepage** — “Because you saved…” for signed-in members.

## 3. Film hosting & playback
- **Direct video uploads** — Supabase Storage or a dedicated video provider (Mux/Vimeo OTT/Cloudflare Stream): resumable uploads, transcoding, adaptive streaming, thumbnails, storage quotas, signed playback URLs, takedown workflow. Requires cost/abuse planning.
- **Playlist/continuous screening mode** and festival “screenings” with limited-time windows and ticketing.
- **Subtitles/captions** and transcripts (accessibility and SEO).
- **Integrity note:** if uploads are added, the No AI-Generated Visuals declaration and human review must extend to uploaded masters; keep policy versioning and re-confirmation workflows.

## 4. Festivals, competitions & recognition
- **Festivals & events** — festival pages, submission windows, deadlines, entry categories/fees (only if commerce is in scope), jury assignments.
- **Audience awards & voting** — verified-member voting with one-vote constraints, anti-fraud controls, results publication.
- **Badges & laurels** — official selections, winners, “Featured by Indie Society”, displayed on film pages and filmmaker profiles.

## 5. Notifications & communications
- **Transactional email provider** (e.g. Resend) for submission received/approved/changes/rejected/published/revision/report updates, with verified sender domain. Phase 1 already persists notification records with types suitable for mapping to templates.
- **Notification preferences** and email digest; unsubscribe controls; bounce handling.
- **Web push / PWA** optional.

## 6. Trust, safety & policy operations
- **Appeals workflow** for rejected films / policy violations, including evidence uploads and second-reviewer assignment; keep human-only decisions and audit trail.
- **AI policy process upgrades** — policy version acceptance tracking, re-confirmation campaign tooling if policy changes, evidence/creative-process attachment support, moderator guidance exports.
- **Advanced moderation** — duplicate submissions detection (assistive only), content notes taxonomy, user suspension states, automated rate-limit tuning, report SLA dashboard.
- **Optional assistive AI-detection tools** — may be added only as triage signals for human reviewers; never automatic rejection/removal. Must be documented in policy and privacy notices.
- **Legal & compliance** — finalise Terms/Privacy/Guidelines with counsel, operator entity/contact details, age policy, data-subject request tooling, automated account deletion/export (GDPR/CCPA review), cookie/consent review if analytics added.

## 7. Accounts & access
- **OAuth providers** (Google, Apple) via Supabase Auth; account linking.
- **Automated account deletion & data export** with grace period and retention rules for moderation/audit records.
- **Two-factor authentication** for staff accounts (e.g. MFA via Supabase Auth) and staff action confirmation for destructive operations.
- **Creator analytics** — private dashboard for filmmakers: views (privacy-friendly aggregate), saves, referrers, watchlist additions, notification engagement.

## 8. Platform & performance
- **Observability** — structured error reporting, Vercel analytics/Speed Insights, Supabase logs/alerts, uptime checks.
- **Caching** — `use cache`/tag invalidation for public catalogue queries if scale requires; keep private data uncached.
- **Internationalization** — localized UI and metadata; timezone-aware dates.
- **Accessibility audit** — external WCAG 2.2 AA review, screen-reader testing of all workflows, captions/transcripts for trailers.
- **Security hardening** — Content Security Policy (allow YouTube/Vimeo frames + Supabase), bot protection/CAPTCHA on auth and reports, penetration test, dependency scanning in CI.
- **API & integrations** — public read API/webhooks for approved films (with explicit filmmaker consent), embeddable film badges/widgets.

## 9. Optional monetization (only with explicit product decision)
- Voluntary filmmaker subscriptions / supporter memberships, festival entry fees, tickets, or tipping — requires payments provider, tax handling, legal review, and transparent fee policy. Not planned for Phase 1.

## Near-term priorities (suggested order)
1. Configure production SMTP + transactional email for submission events and notification preferences.
2. Reviews & ratings UI with moderation hooks.
3. Follow filmmakers + activity feed.
4. Collections/editorial and advanced full-text search.
5. Appeals workflow + evidence attachments for AI policy decisions.
6. Automated account deletion/export and MFA for staff.
7. Direct video uploads/streaming only if hosting is a confirmed product priority (cost & moderation planning first).

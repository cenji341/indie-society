# Indie Society — Transactional Email Setup

Last updated: 24 December 2026. The provider, SMTP, scheduler and outbox delivery are **configured and verified in production**; this guide remains the reference for setup/troubleshooting and for re-verifying after credential or DNS changes.

## 1. Current delivery status

| Item | Status on 24 December 2026 |
| --- | --- |
| In-app notifications (source of truth) | Working and verified end-to-end |
| Database outbox + `notifications` trigger | Applied (`20261223100000_email_outbox.sql`) and verified |
| Worker endpoint `/api/cron/email` | Implemented; rejects unauthenticated requests; scheduled via Netlify `email-worker` every 5 minutes |
| `RESEND_API_KEY` / `EMAIL_FROM` / reply-to | Configured in Netlify production env (values server-only, not documented) |
| Outbound provider delivery | Verified: scheduled worker delivered a controlled notification; Resend auth signup/reset emails delivered to real inbox |
| Supabase Auth custom SMTP | Configured with Resend verified domain; signup verification and password reset verified |
| Admin outbox page `/admin/emails` | Working and verified (masks recipients; requeue tested) |
| Member email preference | Working (`Dashboard → Settings`); verified opt-out/in in DB and E2E |
| Contact forwarding | `contact@indiesociety.online` → owner mailbox configured and displayed on `/contact` |

If provider config is ever removed, notifications still work in-app and email rows stay `queued`; the worker returns HTTP 503 `email_provider_not_configured` and never pretends a send succeeded.

## 2. Architecture

1. An existing notification is inserted into `public.notifications` by a server action/RPC (submission received, changes requested, approved/rejected, published/unpublished, revision decisions, report updates, role change).
2. The `notifications_enqueue_email` trigger copies **only** the notification snapshot (`title`, `body`, `link_path`, `type`) into `public.email_outbox` for the user's auth email, unless `profiles.email_notifications_enabled = false`.
3. `public.email_outbox` is unique per `notification_id` (idempotent enqueue). Clients have no write access and only administrators can read rows under RLS.
4. The authenticated worker (`/api/cron/email`) uses a server-only Supabase secret/service key to call service-role RPCs:
   - `claim_email_outbox(p_limit)` — locks due `queued` rows (`SKIP LOCKED`), sets `sending`, increments attempts, recovers stale locks after 15 minutes;
   - `mark_email_outbox_sent(p_id, p_provider_message_id)`;
   - `mark_email_outbox_failed(p_id, p_error, p_retryable, p_retry_delay_seconds)` — retries retryable failures with exponential backoff (60s, 120s, 240s / capped by 4 attempts) and marks permanent failures `failed`.
5. The worker renders a branded HTML + plain-text email using only the notification snapshot (never private moderation notes, credentials or internal fields) and sends it through Resend's HTTPS API with an idempotency key tied to the outbox row.
6. Administrators can review masked records on `/admin/emails` and requeue a `failed` row via `admin_requeue_email` (audited as `email_requeued`). Requeue resets attempts and status to `queued`.

Retry/backoff and state transitions are covered by `tests/db/email-outbox.test.ts` and `tests/unit/email.test.ts`.

## 3. Required server-only environment variables

Add these in Vercel (Production and Preview as appropriate) and locally in `.env.local`:

| Variable | Purpose |
| --- | --- |
| `RESEND_API_KEY` | Resend API key (`re_...`) with sending permission. Server-only; never prefix `NEXT_PUBLIC_`. |
| `EMAIL_FROM` | Verified sender, e.g. `Indie Society <notifications@your-domain.com>` |
| `EMAIL_REPLY_TO` | Optional monitored reply address |
| `CRON_SECRET` | Long random secret shared with the scheduler. Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `SUPABASE_SECRET_KEY` **or** `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase key used by the worker for service-role outbox RPCs. Prefer the newer `sb_secret_...` key. Never expose to the browser. |
| `NEXT_PUBLIC_SITE_URL` | Canonical `https://` production origin used to build links inside emails |

Do **not** put `SUPABASE_ACCESS_TOKEN` or `SUPABASE_PROJECT_REF` in Vercel; those are local tooling only.

## 4. Resend setup (transactional email worker)

1. Create a Resend account and **add your sending domain** (e.g. `your-domain.com`) under Domains.
2. Add the exact DNS records Resend displays for that domain:
   - SPF (TXT),
   - DKIM (TXT record(s)),
   - a DMARC record if you do not already have one (for example `v=DMARC1; p=none; rua=mailto:dmarc@your-domain.com` — adjust with your DNS/email advisor; these values come from your provider/DNS host, not from this repository).
3. Wait until Resend shows the domain as **Verified**.
4. Create an API key restricted to sending (Sending access) for this domain.
5. Set `RESEND_API_KEY`, `EMAIL_FROM` (must be on the verified domain), and optionally `EMAIL_REPLY_TO` in Vercel/local env.
6. Schedule the worker:
   - `vercel.json` includes a cron for `GET /api/cron/email` every 5 minutes (`*/5 * * * *`). Vercel Cron sends `Authorization: Bearer $CRON_SECRET` automatically when `CRON_SECRET` is set and the plan supports the schedule. **Check your Vercel plan limits before deploying**; on plans that restrict cron frequency, change the schedule or call the endpoint from an external scheduler.
   - External scheduler/curl:
     ```bash
     curl -fsS -X POST https://your-domain.com/api/cron/email \
       -H "Authorization: Bearer $CRON_SECRET"
     ```
   - Local/manual invocation:
     ```bash
     pnpm email:worker        # reads CRON_SECRET and NEXT_PUBLIC_SITE_URL from .env.local or environment
     pnpm email:worker 20     # optional p_limit 1–50
     ```
7. The endpoint accepts `GET` and `POST` and rejects missing/wrong credentials with `401`. If `CRON_SECRET` is absent it returns `503`; if the email provider is absent it returns `503 { "ok": false, "error": "email_provider_not_configured" }` without claiming rows.
8. No webhook/open/bounce tracking is implemented. `sent` means the provider accepted the message and returned a message id; it is not a guarantee of final inbox placement.

## 5. Supabase Auth email (verification and password reset)

Auth emails are sent by Supabase Auth, **separately** from the transactional outbox:

1. Supabase Dashboard → Authentication → Emails → SMTP Settings → enable **Custom SMTP**.
2. Use your provider's SMTP credentials. For Resend SMTP the documented settings are:
   - Host: `smtp.resend.com`
   - Port: `465` (SSL) or `587` (STARTTLS)
   - Username: `resend`
   - Password: a Resend API key with sending access
   - Sender email/name: an address on the verified domain (e.g. `Indie Society <notifications@your-domain.com>`)
3. Authentication → URL Configuration:
   - Site URL: `https://your-domain.com`
   - Redirect URLs: `https://your-domain.com/**` (and `http://localhost:3000/**` only if you use the same project locally)
4. Keep Confirm email enabled (`mailer_autoconfirm=false` in production). Password minimum length 8+.
5. Optionally update the Supabase confirmation/reset email templates to mention Indie Society and link to `/verify-email` / `/reset-password`.

The built-in Supabase SMTP sender is rate-limited (about 2 messages/hour) and unsuitable for real users. Configure custom SMTP before inviting filmmakers.

## 6. Member email preferences

- Every profile has `email_notifications_enabled` (default `true`).
- Members can switch it off under `Dashboard → Settings → Email notifications`. The setting applies only to transactional notifications; Supabase Auth security emails (verification, password reset) are always sent.
- When disabled, the trigger does not enqueue new outbox rows. In-app notifications continue.
- Changing the setting is included in profile validation, server action and RLS-protected column updates.

## 7. Testing without sending real email

- `pnpm test` — unit tests for HTML escaping, safe links, brand template, Resend request shape, retry/permanent/network error classification, worker claim/send/retry/failure paths and redaction.
- `pnpm test:db` — real database tests for the notification trigger, preference opt-out, RLS/grants, service-role claim/retry/sent state machine and admin requeue/audit.
- `pnpm test:e2e` — browser test for `/admin/emails` (warning when unconfigured, masked recipient, requeue) and cron endpoint auth behavior (401 unauthenticated; 503 provider not configured with local secret).
- None of the automated tests send real outbound email.

## 8. Exact owner go-live verification (required before claiming email works)

1. Complete Resend domain verification and Supabase Auth custom SMTP (Sections 4–5).
2. Add `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` (optional), `CRON_SECRET` and `SUPABASE_SECRET_KEY` (or legacy service role) to the production environment.
3. Set `NEXT_PUBLIC_SITE_URL=https://your-real-domain` and redeploy.
4. Sign in with a real non-admin test account and use a real monitored test inbox.
5. Trigger one genuine notification (for example, ask a moderator/test filmmaker to submit or resubmit a real test film). Do not fake activity in production if the project is live to the public; use a staging project or clearly test accounts.
6. In `/admin/emails`, confirm the row transitions `queued → sending → sent` with a provider message id and that the recipient address is masked in the UI.
7. Confirm the actual email arrives in the test inbox, links point to the canonical HTTPS domain, and the footer contains the No AI-Generated Visuals statement. Check spam/junk as well.
8. While signed in as that account, turn off email notifications, trigger another notification, and confirm no new outbox row is created; turn it back on and confirm new rows queue.
9. If a delivery fails, test `Requeue` from `/admin/emails` and verify the audit log records `email_requeued`.
10. Record the date, provider message id and result in your launch notes. Until step 7 succeeds, email delivery remains **NOT VERIFIED** and a launch blocker.

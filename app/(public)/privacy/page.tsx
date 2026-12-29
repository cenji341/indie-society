import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/shared/legal-page";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "How Indie Society collects, uses, stores and protects personal data, including mandatory YouTube distribution authorization evidence. Draft for legal review.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Privacy policy"
      description="What data Indie Society collects, why, where it is stored, and the choices you have."
      updated="29 December 2026"
    >
      <h2>1. Who is responsible for your data</h2>
      <p>
        Indie Society is an independent film platform currently operating as a public beta. The legal entity,
        registered address and formal privacy contact that will act as data controller have not yet been
        finalised by the site owner and must be inserted here before commercial launch (owner/legal review
        required). Until then, privacy requests can be sent through the{" "}
        <Link href="/feedback">feedback and reporting page</Link>.
      </p>

      <h2>2. Data we collect</h2>
      <h3>Account and authentication data</h3>
      <ul>
        <li>Your email address and password. Passwords are handled and hashed by Supabase Auth; Indie Society never sees your plain-text password.</li>
        <li>Session tokens stored in secure cookies so you stay signed in, and email verification / password reset tokens processed by Supabase Auth.</li>
        <li>Account identifiers, timestamps and account role (member, filmmaker, moderator or administrator).</li>
      </ul>
      <h3>Profile and filmmaker data</h3>
      <ul>
        <li>Display name, username, biography, optional location, website and social links you choose to add.</li>
        <li>Profile photo, if you upload one.</li>
        <li>Filmmaker profile: professional name, biography, optional public location and website.</li>
        <li>These profile fields are public by design. Your email address is never displayed on public profiles.</li>
      </ul>
      <h3>Submissions and uploaded images</h3>
      <ul>
        <li>Film information (title, tagline, synopsis, year, runtime, genres, country, language), credits, external links and your answers to rights and content declarations.</li>
        <li>Your required AI visual-use disclosure (No; Yes, for minor supporting elements; or Yes, for substantial visual content), any optional explanation, the policy version you confirmed, the confirmation timestamp, and any optional creative process notes you provide. Disclosure records are used for moderation and are not shown on the public film page; creative process notes are visible to moderators and never displayed publicly.</li>
        <li>Moderation decisions and, where a submission is rejected, any recorded policy violation category (which may be shown to you together with the moderator&apos;s feedback).</li>
        <li>Poster and still images you upload. Raw uploads are stored in a private storage bucket accessible only to you and moderators. When a film is approved and published, approved copies are placed in public storage buckets so visitors can view them; they are removed from the public buckets if the film is unpublished.</li>
        <li>Drafts, moderation status, feedback shown to you, revision proposals, moderation reviews (including private moderator notes, which you cannot see), and an audit log of moderation actions.</li>
      </ul>
      <h3>Series, episodes and mandatory YouTube distribution authorization evidence</h3>
      <ul>
        <li>
          Series and episode information (titles, synopses, seasons, episode numbers, credits, artwork, viewing
          sources and content declarations), together with the status of drafts, submissions, moderation
          decisions and publication.
        </li>
        <li>
          For every new creator film and every series episode, the mandatory YouTube Distribution Agreement
          acceptance evidence: your authenticated account ID, the account email at the time of acceptance,
          the specific Work identity and title, the agreement version, the exact agreement text and its SHA-256
          hash, the UTC acceptance timestamp, your two affirmative checkbox acceptances, your rights
          declarations (music, footage, artwork, performances, other third-party material and optional notes),
          your IP address and browser user-agent string when collected, and the authorization status and event
          history (including superseded, withdrawn, disputed or revoked statuses).
        </li>
        <li>
          Removal, withdrawal and dispute requests: work identity and title, requested scope (YouTube only,
          website only or both), reason, details, request status, staff notes, resolution actor and timestamps.
          Staff-only evidence records include staff who reviewed and approved rights, upload method (manual
          through YouTube Studio or automated through the YouTube API), official channel ownership
          verification, official YouTube video ID/URL, privacy status, publication/unpublication and removal
          history, and related audit logs.
        </li>
        <li>
          <strong>Official YouTube channel OAuth credentials:</strong> only an authorised administrator connects
          the official Indie Society YouTube channel. Google OAuth access and refresh tokens for that official
          channel are stored encrypted in a server-only database table that browser sessions cannot read. They
          are used solely to identify the connected official channel, verify that linked videos belong to it,
          and (when automatic uploads are enabled or a removal is completed) manage official uploads. They are
          never exposed to creators, viewers or the browser, and are never logged. Creators and viewers do not
          connect Google accounts to Indie Society.
        </li>
        <li>
          Public playback metadata for verified official uploads (YouTube video ID, title, work association
          and publication timestamp) is shown on public work pages when staff publish the official embed.
        </li>
      </ul>
      <h3>Community data</h3>
      <ul>
        <li>Watchlist entries, series favorites, notifications and their read status.</li>
        <li>
          Viewing progress for signed-in members on direct HTML5 video streams: film identifier, last
          position, duration, completion flag and timestamps. Progress is saved in visits of roughly 10–15
          seconds while playing, on pause and when leaving the page. It is used only to resume films and
          show your Continue Watching row. Anonymous visitors&apos; progress is not stored on our servers.
        </li>
        <li>
          Reports you submit while signed in (reason, details, target and timestamp). Reports are visible to
          you and staff, never publicly.
        </li>
        <li>
          Feedback or takedown reports submitted through the public form: topic, subject, message, any page
          or film you reference, optional reply email (only if you provide one), your account id if signed
          in, and a one-way salted hash derived from your IP address used solely to throttle spam for one
          hour. The raw IP address is not stored with the message. Messages are visible to staff only.
        </li>
        <li>
          Account deletion requests: your account id, optional reason, request status and staff resolution
          notes. Visible to you and staff only.
        </li>
        <li>
          Ratings you submit for published films or series: your account id, the rated film or series,
          your rating from 0 to 5 in half-star steps, and timestamps. Your individual rating is visible to
          you and staff; other visitors see only the aggregate average and count.
        </li>
      </ul>
      <h3>Technical data, analytics and advertising measurement</h3>
      <ul>
        <li>Our infrastructure providers process standard request logs (such as IP address, browser type, timestamps and requested URLs) to deliver and secure the service.</li>
        <li>
          Indie Society records first-party, cookieless aggregate product events (page views, film page
          views, playback starts/errors/completions, search length and result count, submission starts and
          completions). Events store an event name, optional public film id, public page category (rather than the full page path) and
          small numeric/technical metadata. They do not store IP addresses, account identifiers, raw search
          text, advertising identifiers or cookies, and private areas (dashboard, submission wizard, admin,
          authentication) are excluded from page-view tracking. Submission totals may be recorded without the private path. Third-party video providers are only contacted when you choose to
          play an embedded film or trailer.
        </li>
        <li>
          <strong>Google Tag Manager and Google Ads measurement:</strong> On public pages (including film,
          series, browse, public member and filmmaker profiles, and login/signup pages), Indie Society loads
          Google Tag Manager container <code>GTM-NBWGGMDW</code>. The container loads tags configured by the
          operator, including Google Ads conversion measurement and, where configured, Google Analytics
          measurement. Through those Google tags, Google may receive the page URL and title, referrer,
          device and browser information, approximate location derived from your IP address, timestamps, and
          cookie or similar identifiers, and may set or read first-party cookies or local storage for
          traffic measurement and ad-conversion reporting. Passwords, authentication tokens, private
          account fields, submission contents and private member, submission or staff dashboard pages are
          not sent through this integration; Google Tag Manager is not initialized on the member
          dashboard, submission wizard or staff/admin routes. Advertising personalization and remarketing
          are not enabled by this integration without the consent handling required in the relevant
          jurisdiction.
        </li>
        <li>
          Application errors are logged in redacted structured form (error message, route, request path
          without query string, timestamp) so staff can diagnose failures. Passwords, tokens, cookies, email
          addresses and private notes are never logged.
        </li>
      </ul>

      <h2>3. Why we use it</h2>
      <ul>
        <li>To create and secure your account, verify your email and let you reset your password.</li>
        <li>To display your public profile, filmmaker page and published films and series.</li>
        <li>To run the submission, mandatory YouTube authorization, rights-review and moderation workflow, including feedback, notifications, official upload verification, publication/removal records and audit history.</li>
        <li>To provide your watchlist, series favorites, episode progress and Continue Watching row, and handle feedback, removal/dispute requests and reports about content.</li>
        <li>To operate the official Indie Society YouTube channel integration (manual uploads through YouTube Studio and, when enabled by an administrator, automated YouTube API uploads), including verifying that an official video belongs to the connected official channel.</li>
        <li>To measure aggregate product usage and reliability without tracking individuals.</li>
        <li>To protect the platform against abuse, fraud and security threats.</li>
      </ul>
      <p>
        Where data protection law requires a legal basis, we rely on performance of our contract with you
        (providing the service), our legitimate interests in operating and securing a safe platform, your
        consent where requested (for example for public profile fields), and legal obligations where
        applicable. How these bases apply in each jurisdiction requires owner legal review.
      </p>

      <h2>4. Where your data is stored and who processes it</h2>
      <ul>
        <li><strong>Supabase</strong> provides authentication, the PostgreSQL database, file storage and APIs. Data is hosted in the Supabase project region (currently US West / Oregon).</li>
        <li><strong>Cloudflare</strong> provides primary application hosting (Cloudflare Workers), edge routing and scheduled background processing, and processes standard request logs and request metadata. Netlify is retained only as a rollback host.</li>
        <li>
          <strong>Google LLC (Google Tag Manager, Google Ads and Google Analytics):</strong> provides tag
          management and advertising conversion/site measurement on public pages. Google processes this data
          under its own privacy policy at{" "}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer" className="underline underline-offset-4">
            policies.google.com/privacy
          </a>
          ; you can manage ad personalization at{" "}
          <a href="https://adssettings.google.com" target="_blank" rel="noreferrer" className="underline underline-offset-4">
            adssettings.google.com
          </a>
          . Google may process data outside your country.
        </li>
        <li>
          <strong>YouTube and Vimeo</strong> receive requests when you play an embedded film, episode or trailer
          on Indie Society (embedded players load only after you choose to play). If a filmmaker supplies a direct
          MP4/WebM/OGV file link, your browser requests the video from that file&apos;s host, and an explicit
          link lets you open the provider&apos;s own page. Those providers&apos; own privacy policies apply.
        </li>
        <li>
          <strong>Google / YouTube API Services:</strong> Indie Society uses YouTube Data API v3 to verify official
          channel ownership and, when automatic uploads are enabled by an administrator, to upload private videos
          and update visibility/metadata for the official Indie Society channel. Authorized staff connect the
          official channel via Google OAuth. Google user data obtained through the official channel connection is
          used only for these channel-integration purposes, is not sold, and is handled in accordance with the
          Google API Services User Data Policy, including its Limited Use requirements. YouTube&apos;s own terms and
          privacy policy apply to videos hosted on YouTube.
        </li>
        <li>Submission notifications are stored in-app; a transactional email provider (Resend) is used for notification emails only when the operator configures it. Supabase Auth sends verification and password-reset emails through the configured SMTP provider.</li>
        <li>Wikimedia Commons, YouTube and Vimeo host or embed the films themselves; request metadata is processed by those hosts when you load or play a film from them.</li>
      </ul>
      <p>
        Depending on where you live, these providers may process data outside your country. Appropriate
        safeguards for international transfers must be confirmed by the owner before launch (owner review
        required).
      </p>

      <h2>5. How long we keep data</h2>
      <p>
        Account, profile and submission data are kept while your account exists. Published films and series remain until
        unpublished or removed. Viewing progress can be cleared by finishing the film or asking staff to
        remove it; it is deleted when your account or the film is deleted. Feedback, reports and account
        deletion requests are kept while staff review them and for a reasonable period afterwards to
        document decisions and prevent abuse. Aggregate analytics events contain no account identifiers and
        are kept for operational reporting (target: no longer than 13 months; old rows may be cleared in
        bulk). Moderation and audit records may be retained after content is removed to protect the
        community and demonstrate fair process. Mandatory YouTube distribution authorization acceptances and
        their original acceptance fields are immutable and retained with their event history, upload/publication
        records and removal/dispute records to document consent and respond to legitimate rights inquiries;
        withdrawn or revoked authorizations do not erase historical acceptance evidence. Official channel OAuth
        tokens are overwritten or deleted when the channel is disconnected or authorization is revoked. Uploaded
        objects removed through the app are deleted from active storage; backup copies expire on the provider&apos;s
        backup cycle. Automated backups are not currently guaranteed — see the operator notes. Specific retention
        periods must be finalised before commercial launch (owner/legal review required).
      </p>

      <h2>6. Your choices and rights</h2>
      <ul>
        <li>You can view and update your profile, filmmaker profile, submissions, watchlist and notifications from your dashboard.</li>
        <li>You can request a copy of your personal data or ask for corrections by contacting the operator through the <Link href="/contact">contact page</Link>.</li>
        <li>
          <strong>Account deletion:</strong> Signed-in members can submit a deletion request from{" "}
          <Link href="/dashboard/settings">Account settings</Link>. Staff verify your identity first, then
          remove your account, profile, drafts, unused uploads, watchlist, viewing progress and
          notifications. Published films are unpublished before account removal so attribution and
          moderation history are not silently destroyed; moderation, audit and licensing records may be
          retained where necessary for community protection or legal obligations. This is a recorded request
          workflow, not instant automated deletion.
        </li>
        <li>
          <strong>YouTube distribution authorization and removal requests:</strong> You can review your recorded
          authorizations and submit a withdrawal, dispute or removal request from the film or series dashboard,
          and you can contact staff through the <Link href="/contact">contact page</Link> or{" "}
          <Link href="/feedback">feedback and reporting page</Link>. While a YouTube withdrawal or dispute request
          is open, new YouTube uploads of that work are blocked while staff review it.
        </li>
        <li>
          <strong>Feedback and reports:</strong> You can contact staff without an account through the{" "}
          <Link href="/feedback">feedback and reporting page</Link>. Providing a reply email is optional.
        </li>
        <li>
          You can block or delete cookies and local storage through your browser, and manage Google ad
          personalization through Google Ads Settings. Blocking measurement cookies does not affect core site
          features.
        </li>
        <li>You may have additional rights under local law (for example access, rectification, erasure, restriction, portability or objection). Indie Society does not claim certification under any particular privacy framework.</li>
      </ul>

      <h2>7. Security</h2>
      <p>
        Access to application tables is controlled with Row Level Security, privileged actions run through
        server-side checks and database functions, private uploads require authorised access, uploaded
        images are verified server-side by file signature, and service credentials are never shipped to the
        browser. No system is perfectly secure; if you believe you have found a vulnerability, please report
        it privately through the <Link href="/feedback?category=security">feedback page</Link> and avoid
        testing against other people&apos;s data.
      </p>

      <h2>8. Children</h2>
      <p>
        Indie Society is intended for filmmakers and film audiences and is not directed to children. Age
        thresholds and any parental-consent requirements must be confirmed by the owner before launch (owner
        legal review required).
      </p>

      <h2>9. Changes to this policy</h2>
      <p>
        We will update this page when our data practices change and adjust the &ldquo;last updated&rdquo; date.
        Material changes affecting your rights will be highlighted on the platform.
      </p>

      <h2>10. Contact</h2>
      <p>
        Privacy questions and requests can be sent through the <Link href="/feedback">feedback and reporting
        page</Link> or the <Link href="/contact">contact page</Link>. The responsible legal entity and formal
        contact details will be published here once confirmed by the site owner.
      </p>
    </LegalPage>
  );
}

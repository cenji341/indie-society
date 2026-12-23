import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/shared/legal-page";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "How Indie Society collects, uses, stores and protects personal data in Phase 1. Draft for legal review.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Privacy policy"
      description="What data Indie Society collects, why, where it is stored, and the choices you have."
    >
      <h2>1. Who is responsible for your data</h2>
      <p>
        Indie Society is an independent film platform currently in its Phase 1 launch stage. The legal entity,
        registered address and formal privacy contact that will act as data controller have not yet been
        finalised by the site owner and must be inserted here before public launch (owner review required).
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
      <h3>Community data</h3>
      <ul>
        <li>Watchlist entries, notifications and their read status.</li>
        <li>Reports you submit (reason, details, target and timestamp). Reports are visible to you and moderators, never publicly.</li>
        <li>If the ratings foundation is enabled in a future phase, ratings you submit. No ratings feature is exposed in Phase 1.</li>
      </ul>
      <h3>Technical data</h3>
      <ul>
        <li>Our infrastructure providers process standard request logs (such as IP address, browser type, timestamps and requested URLs) to deliver and secure the service.</li>
        <li>Phase 1 does not configure advertising trackers or third-party analytics. If analytics are added later, this policy will be updated first.</li>
      </ul>

      <h2>3. Why we use it</h2>
      <ul>
        <li>To create and secure your account, verify your email and let you reset your password.</li>
        <li>To display your public profile, filmmaker page and published films.</li>
        <li>To run the submission and moderation workflow, including feedback, notifications and audit records.</li>
        <li>To provide your watchlist and handle reports about content.</li>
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
        <li><strong>Vercel</strong> is the intended application hosting provider when deployed; server logs and request metadata are processed there.</li>
        <li>
          <strong>YouTube and Vimeo</strong> receive requests when you play an embedded film or trailer on
          Indie Society (embedded players load only after you choose to play). If a filmmaker supplies a direct
          MP4/WebM/OGV file link, your browser requests the video from that file&apos;s host, and an explicit
          link lets you open the provider&apos;s own page. Those providers&apos; own privacy policies apply.
        </li>
        <li>No transactional email provider is currently configured for submission notifications; those notifications are stored in-app only. If an email provider is added, this policy will be updated.</li>
      </ul>
      <p>
        Depending on where you live, these providers may process data outside your country. Appropriate
        safeguards for international transfers must be confirmed by the owner before launch (owner review
        required).
      </p>

      <h2>5. How long we keep data</h2>
      <p>
        Account, profile and submission data are kept while your account exists. Published films remain until
        unpublished or removed. Moderation and audit records may be retained after content is removed to
        protect the community and demonstrate fair process. Uploaded objects removed through the app are
        deleted from active storage; backup copies expire on the provider&apos;s backup cycle. Specific
        retention periods must be finalised before launch (owner review required).
      </p>

      <h2>6. Your choices and rights</h2>
      <ul>
        <li>You can view and update your profile, filmmaker profile, submissions, watchlist and notifications from your dashboard.</li>
        <li>You can request a copy of your personal data or ask for corrections by contacting the operator through the <Link href="/contact">contact page</Link>.</li>
        <li>
          <strong>Account deletion:</strong> Phase 1 does not offer automated self-service deletion. To request
          deletion of your account and associated content, contact the operator via the{" "}
          <Link href="/contact">contact page</Link>. Once your identity is confirmed, the operator will arrange
          deletion of your account, profile, drafts, uploads, watchlist and notifications, while retaining
          records that are necessary for moderation integrity or legal obligations.
        </li>
        <li>You may have additional rights under local law (for example access, rectification, erasure, restriction, portability or objection). Indie Society does not claim certification under any particular privacy framework.</li>
      </ul>

      <h2>7. Security</h2>
      <p>
        Access to application tables is controlled with Row Level Security, privileged actions run through
        server-side checks and database functions, private uploads require authorised access, and service
        credentials are never shipped to the browser. No system is perfectly secure; if you believe you have
        found a vulnerability, please report it privately through the <Link href="/contact">contact page</Link>.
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
        Privacy questions and requests can be sent through the <Link href="/contact">contact page</Link>. The
        responsible legal entity and formal contact details will be published here once confirmed by the site
        owner.
      </p>
    </LegalPage>
  );
}

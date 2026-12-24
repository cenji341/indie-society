import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/shared/legal-page";

export const metadata: Metadata = {
  title: "Terms of use",
  description:
    "The terms that govern your use of Indie Society, including filmmaker ownership, the limited display licence and mandatory YouTube distribution authorization. Draft for legal review.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Terms of use"
      description="The agreement between you and Indie Society when you use the platform, create an account or submit a film."
    >
      <h2>1. About these terms</h2>
      <p>
        These Terms of Use govern access to Indie Society (the &ldquo;platform&rdquo;). The operator&apos;s legal
        name, entity details and formal notice address have not yet been finalised and must be completed here
        before public launch (owner review required). By creating an account or using the platform, you agree
        to these terms and to the <Link href="/privacy">Privacy Policy</Link> and{" "}
        <Link href="/guidelines">Community Guidelines</Link>.
      </p>

      <h2>2. Accounts and roles</h2>
      <ul>
        <li>You must provide accurate registration information and keep your password secure. You are responsible for activity through your account.</li>
        <li>New accounts start as <strong>members</strong>. Any member can activate a filmmaker profile, which changes the account role to <strong>filmmaker</strong>. Filmmaker activation does not require approval, but every film does.</li>
        <li><strong>Moderator</strong> and <strong>administrator</strong> roles are granted only by trusted administrative operations. You must never attempt to assign yourself a privileged role.</li>
        <li>You must meet the minimum age required in your jurisdiction to use the platform; age requirements must be confirmed by the owner before launch.</li>
      </ul>

      <h2>3. Filmmaker ownership and licence</h2>
      <p>
        <strong>You retain all ownership and intellectual property rights in your films, artwork, credits and
        other materials you submit.</strong> Indie Society does not acquire ownership of your work.
      </p>
      <p>
        By submitting a film or series, you grant Indie Society a non-exclusive, worldwide, royalty-free licence to
        store, copy, resize, cache and display the submission materials you authorise — including your
        poster, stills, synopsis, credits, trailer link, viewing link and film or series information — solely to
        operate, present and promote the platform and your work on it. This licence ends for public display
        when your work is unpublished or removed, except for copies retained in backups for a reasonable
        period and records kept for moderation and authorization integrity. Nothing in this licence permits Indie Society to
        sell your film, claim authorship, or use your materials outside the platform.
      </p>
      <h3>Mandatory YouTube distribution authorization</h3>
      <p>
        Every new creator film and every series episode requires a separate, affirmative acceptance of the current{" "}
        <Link href="/youtube-distribution-agreement">Indie Society YouTube Distribution Agreement</Link> before
        final submission. The authorization is non-exclusive and does not transfer ownership of your work. You
        confirm that you own or control the necessary rights, including music, footage, artwork, performances and
        any other third-party material, or have obtained the required permissions. Drafts may be saved without
        accepting the agreement, but final submission is blocked on the server until both affirmative checkboxes
        and all required rights declarations are accepted. Indie Society records the exact agreement text,
        version, SHA-256 hash, UTC timestamp, account and work identifiers, declarations, and IP address and
        user-agent evidence when collected. Original acceptance evidence is immutable and private to staff.
        Indie Society staff must review the authorization and rights declarations before any official upload or
        publication. The agreement is flagged for qualified legal review before actual third-party distribution
        and does not guarantee that every third-party right has been cleared.
      </p>

      <h2>4. Your responsibilities</h2>
      <ul>
        <li>You confirm that each film or series episode is your original work or that you are authorised to submit and distribute it, and that you have permission to use all supplied artwork and links. You are responsible for the accuracy of your music, footage, artwork, performance and other third-party rights declarations.</li>
        <li>
          You disclose honestly whether generative AI was used to create any visual elements in the film
          (<em>No</em>, <em>Yes, for minor supporting elements</em>, or <em>Yes, for substantial visual content</em>),
          and you do not misrepresent the extent of generative AI used. AI may be used as a minor supporting
          tool, but films must remain predominantly human-created; primarily or substantially AI-generated
          visuals are not accepted. Full detail is in the{" "}
          <Link href="/submission-guidelines#human-created-films">Human-Created Film Policy</Link>.
        </li>
        <li>You are responsible for the accuracy of your synopsis, credits, declarations and content labels.</li>
        <li>You will not upload malicious files, attempt to access another person&apos;s account or private uploads, bypass security controls, or disrupt the platform.</li>
        <li>You will follow the <Link href="/guidelines">Community Guidelines</Link>.</li>
      </ul>

      <h2>5. Submissions, moderation and publication</h2>
      <ul>
        <li>Submitting a film or series/episode places it in the moderation queue. It is not public until it is both approved and published by a moderator. We do not guarantee that any film, series or episode will be approved, published, uploaded to YouTube or published on YouTube, and we do not promise a review turnaround time.</li>
        <li>Moderators may approve, request changes, reject, publish, feature or unpublish any film, series or episode submission, and record feedback, private notes and audit records.</li>
        <li>Approved films cannot be edited directly. Changes are proposed as revisions and take effect only when a moderator approves them. Unpublishing keeps the film record in your dashboard.</li>
        <li>
          Viewing links and trailers supplied by creators are played through embedded third-party players (for
          example YouTube or Vimeo) or directly from a creator-supplied MP4/WebM/OGV file URL on the creator&apos;s
          chosen host; other links open on the creator&apos;s chosen platform. In addition, with the mandatory
          YouTube distribution authorization and staff approval, Indie Society may upload an approved film or
          episode to its official YouTube channel, either manually through YouTube Studio (the launch default)
          or through the YouTube Data API when an administrator enables automatic uploads. Indie Society verifies
          that a linked official video belongs to its connected official channel before using it as the official
          Indie Society playback source. Manual uploads do not require creators or viewers to connect a Google
          account. Indie Society does not control and is not responsible for third-party platforms, players,
          YouTube API restrictions or availability, and YouTube may remove or restrict content under its own
          policies.
        </li>
        <li>
          <strong>Removal and disputes.</strong> Creators may request withdrawal or removal of YouTube
          distribution, website distribution or both through the dashboard removal workflow. While a YouTube
          withdrawal, dispute or rights claim is open, Indie Society blocks new YouTube uploads for that work
          while staff review the request. Approved removals make the official upload private, remove the public
          embed and/or unpublish the work as applicable; historical authorization, dispute and audit records are
          retained as evidence of consent and resolution.
        </li>
        <li>
          <strong>Human-Created Film Policy.</strong> AI may be used as a minor supporting tool, but films
          must remain predominantly human-created. Films that are primarily AI-generated, contain substantial
          AI-generated scenes or sequences, depend on AI-generated imagery as their main visual identity,
          present largely AI-generated animation as human-created work, or misrepresent the extent of
          generative AI used are not eligible for publication. Minor AI assistance does not automatically
          prevent approval. Where a human moderator determines that this policy has been breached, the
          submission may be rejected, or an approved or published film may be unpublished and removed from the
          public catalogue. Moderation is always a human decision — automated AI-detection scores alone are
          never grounds for rejection — and filmmakers may respond to feedback with clarification or evidence
          of their creative process.
        </li>
      </ul>

      <h2>6. Reports, copyright and enforcement</h2>
      <p>
        Members can privately report a published film or filmmaker profile, and anyone can send a report
        through the <Link href="/feedback">feedback and reporting page</Link> without creating an account —
        including copyright/takedown concerns, incorrect attribution, unauthorized uploads, misleading
        creator claims and policy violations. Reports are reviewed by people and do not automatically remove
        content. We may unpublish disputed content while reviewing a report, remove profiles, restrict
        features or change roles where these terms or the Community Guidelines are breached or where we are
        required to do so by law. Moderation and audit history is retained when content is unpublished. We
        are not a legal arbiter of ownership disputes and may ask reporters and uploaders for further
        information.
      </p>

      <h2>7. Third-party services</h2>
      <p>
        Authentication, database and storage services are provided by Supabase; application hosting and
        scheduled functions are provided by Netlify. Embedded trailers, official uploads and other creator
        viewing links may be served by YouTube or Vimeo. The official Indie Society YouTube channel integration
        uses Google OAuth and YouTube API Services; YouTube&apos;s own terms and privacy policy apply to videos
        hosted on YouTube. Follow-up links lead to filmmaker-selected websites. Your use of those services may
        be subject to their own terms and privacy policies.
      </p>

      <h2>8. Disclaimers and liability</h2>
      <p>
        The platform is provided on an &ldquo;as available&rdquo; basis. To the extent permitted by law, Indie
        Society disclaims implied warranties and is not liable for indirect or consequential loss arising from
        your use of the platform. Nothing in these terms limits liability that cannot be limited by law.
        Mandatory consumer protections in your jurisdiction may apply; the enforceability and exact wording of
        this section require owner legal review before launch.
      </p>

      <h2>9. Termination and account deletion</h2>
      <p>
        You may stop using the platform at any time. Signed-in members can submit an account deletion request
        directly from <Link href="/dashboard/settings">Account settings</Link>; the request is reviewed by
        staff, who verify identity before removing the account and associated personal data as described in
        the <Link href="/privacy">Privacy Policy</Link>. This is a request workflow rather than instant
        self-service deletion, and moderation, audit and licensing records may be retained where necessary.
        We may suspend or terminate accounts that breach these terms.
      </p>

      <h2>10. Changes</h2>
      <p>
        We may update these terms as the platform evolves. We will update the &ldquo;last updated&rdquo; date and
        notify members of material changes on the platform. Continued use after changes take effect means you
        accept the updated terms.
      </p>

      <h2>11. Contact</h2>
      <p>
        Questions about these terms can be sent through the <Link href="/contact">contact page</Link> or the{" "}
        <Link href="/feedback">feedback and reporting page</Link>.
      </p>
    </LegalPage>
  );
}

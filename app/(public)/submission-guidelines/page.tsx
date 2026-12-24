import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/shared/legal-page";
import {
  AI_VISUAL_USE_DESCRIPTIONS,
  AI_VISUAL_USE_DISCLOSURE_NOTE,
  AI_VISUAL_USE_LABELS,
  AI_VISUAL_USE_MINOR_NOTE,
  AI_VISUAL_USE_OPTIONS,
  AI_VISUAL_USE_QUESTION,
  AI_VISUAL_USE_SUBSTANTIAL_WARNING,
  HUMAN_CREATED_FILM_ALLOWED_EXAMPLES,
  HUMAN_CREATED_FILM_POLICY_STATEMENT,
  HUMAN_CREATED_FILM_POLICY_VERSION,
  HUMAN_CREATED_FILM_PROHIBITED_EXAMPLES,
  HUMAN_CREATED_FILM_REVIEW_NOTE,
  HUMAN_CREATED_FILM_SHORT_EXPLANATION,
} from "@/lib/policy/ai-visuals";

export const metadata: Metadata = {
  title: "Submission guidelines",
  description:
    "How to prepare, submit and update a film, series or episode on Indie Society: required details, artwork limits, rights declarations, mandatory YouTube distribution authorization and the moderation workflow.",
  alternates: { canonical: "/submission-guidelines" },
};

export default function SubmissionGuidelinesPage() {
  return (
    <LegalPage
      eyebrow="For filmmakers"
      title="Submission guidelines"
      description="Everything you need to prepare a strong submission — and exactly what happens after you press submit."
      draftNotice={false}
    >
      <section
        id="human-created-films"
        aria-labelledby="human-created-films-heading"
        className="not-prose mb-10 scroll-mt-24 rounded-md border border-accent/35 bg-card p-5 sm:p-7"
      >
        <span id="no-ai-visuals" aria-hidden="true" />
        <p className="eyebrow flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="accent-dot" aria-hidden="true" />
          <span>Official policy</span>
          <span className="whitespace-nowrap">v{HUMAN_CREATED_FILM_POLICY_VERSION}</span>
        </p>
        <h2
          id="human-created-films-heading"
          className="mt-3 font-display text-2xl leading-tight text-foreground sm:text-3xl"
        >
          Human-Created Film Policy
        </h2>
        <p className="mt-4 text-[15px] font-medium leading-relaxed text-foreground">
          {HUMAN_CREATED_FILM_POLICY_STATEMENT}
        </p>
        <p className="mt-4 text-sm leading-relaxed text-secondary">
          {HUMAN_CREATED_FILM_SHORT_EXPLANATION}{" "}
          <strong className="font-medium text-foreground">
            Do not reject a film simply because AI was used somewhere in its workflow.
          </strong>{" "}
          Judge the actual contribution of AI to the finished film. Primarily AI-generated films and films with
          substantial AI-generated scenes or sequences are not accepted.
        </p>

        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <div>
            <h3 className="text-sm font-medium text-foreground">Allowed</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-secondary">
              {HUMAN_CREATED_FILM_ALLOWED_EXAMPLES.map((example) => (
                <li key={example}>{example}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-medium text-foreground">Not accepted</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-secondary">
              {HUMAN_CREATED_FILM_PROHIBITED_EXAMPLES.map((example) => (
                <li key={example}>{example}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-7 rounded-sm border border-border-subtle bg-surface/60 p-4">
          <h3 className="text-sm font-medium text-foreground">Submission disclosure</h3>
          <p className="mt-2 text-sm font-medium leading-relaxed text-foreground">{AI_VISUAL_USE_QUESTION}</p>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-secondary">
            {AI_VISUAL_USE_OPTIONS.map((option) => (
              <li key={option}>
                <strong className="font-medium text-foreground">{AI_VISUAL_USE_LABELS[option]}</strong>{" "}
                {AI_VISUAL_USE_DESCRIPTIONS[option]}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            {AI_VISUAL_USE_DISCLOSURE_NOTE} There is no preselected answer. If you choose minor supporting
            elements you may add an optional explanation. {AI_VISUAL_USE_MINOR_NOTE} If you choose substantial
            visual content, the form warns: {AI_VISUAL_USE_SUBSTANTIAL_WARNING}
          </p>
        </div>

        <div className="mt-4 rounded-sm border border-border-subtle bg-surface/60 p-4">
          <h3 className="text-sm font-medium text-foreground">Human review &amp; clarification</h3>
          <p className="mt-2 text-sm leading-relaxed text-secondary">{HUMAN_CREATED_FILM_REVIEW_NOTE}</p>
          <p className="mt-2 text-sm leading-relaxed text-secondary">
            In the submission form you can add optional <strong className="font-medium text-foreground">creative
            process notes</strong> describing how your visuals were made. Moderators can see these notes and
            can request clarification through feedback. Anyone signed in can also report a published film for
            suspected primarily/substantially AI-generated visuals or a misleading AI-use disclosure; a
            moderator reviews each report by hand. Minor AI assistance does not automatically prevent approval.
          </p>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-secondary">
          A film found to be primarily or substantially AI-generated, or whose AI use was misrepresented, will be
          rejected or unpublished and is not eligible for publication on Indie Society. See also{" "}
          <Link href="/guidelines" className="text-foreground underline underline-offset-2">
            community guidelines
          </Link>{" "}
          and{" "}
          <Link href="/terms" className="text-foreground underline underline-offset-2">
            Terms of Use
          </Link>
          .
        </p>
      </section>

      <h2>Before you start</h2>
      <ul>
        <li>
          You need an Indie Society account with an active filmmaker profile. You can activate one from your{" "}
          <Link href="/dashboard/filmmaker">filmmaker dashboard</Link>; it takes a minute and does not need
          administrator approval.
        </li>
        <li>You keep full ownership of your film. See the <Link href="/terms">Terms of Use</Link> for the limited permission you give us to display your submission materials.</li>
        <li>
          You will provide a viewing link that plays inside your work page: a YouTube or Vimeo link, or a direct{" "}
          <code>https://</code> URL to an MP4, WebM or OGV video file. Other <code>https://</code> links (for
          example your own film website) open externally as a clearly labelled &ldquo;Watch film&rdquo; link.
        </li>
        <li>
          New creator films and series episodes must accept the mandatory{" "}
          <Link href="/youtube-distribution-agreement">YouTube Distribution Agreement</Link>. With that
          authorization and staff rights approval, Indie Society may also upload an approved work to its official
          YouTube channel — manually through YouTube Studio by default, or through the YouTube API only when an
          administrator enables automatic uploads. A verified official YouTube upload may become the playback
          source on Indie Society. You do not need to connect a Google account.
        </li>
      </ul>

      <h2 id="youtube-distribution-authorization">Mandatory YouTube distribution authorization</h2>
      <p>
        Indie Society requires separate affirmative acceptance of the current{" "}
        <Link href="/youtube-distribution-agreement">Indie Society YouTube Distribution Agreement</Link> for every
        new creator film and every series episode. Each acceptance applies only to that specific film or episode;
        accepting for one episode does not authorize another episode, season or future work.
      </p>
      <ul>
        <li>
          <strong>Drafts and final submission:</strong> you can save drafts without accepting the agreement, but
          final submission is blocked on the server until both checkboxes are affirmatively accepted, all
          required rights declarations are confirmed, and the submission guidelines are accepted. Checkboxes are
          never pre-checked.
        </li>
        <li>
          <strong>Rights declarations:</strong> for each film or episode you must confirm music and soundtrack
          rights, footage and visual material rights, poster/backdrop/thumbnail artwork rights, performer and
          cast permissions, and that any other third-party material is cleared or disclosed. You are responsible
          for the accuracy of these declarations; staff review them and the authorization evidence before any
          upload or publication.
        </li>
        <li>
          <strong>Evidence recorded:</strong> when you accept, Indie Society records the exact agreement text,
          agreement version, SHA-256 hash, your authenticated account ID, account email at acceptance, work
          identity and title, UTC timestamp, both checkbox acceptances, your rights declarations, and your IP
          address and user-agent string when collected. Original acceptance evidence is immutable and private to
          staff; you can view your recorded authorization status from your dashboard.
        </li>
        <li>
          <strong>Lawyer review notice:</strong> the agreement is flagged for qualified legal review before
          Indie Society distributes third-party works on YouTube. It records consent and declarations; it is not
          independent verification that every third-party right has been cleared and is not legal advice.
        </li>
        <li>
          <strong>Withdrawal, disputes and removal:</strong> you can request withdrawal or removal of YouTube
          distribution, website distribution or both from your dashboard. While a YouTube withdrawal, dispute or
          rights claim is open, Indie Society blocks new YouTube uploads for that work while staff review the
          request. Approved removals hide the official embed and/or unpublish the work as requested; historical
          authorization, dispute and audit records are retained as evidence.
        </li>
      </ul>
      <p>
        Staff may upload approved, authorized works to the official Indie Society YouTube channel. Manual uploads
        through YouTube Studio are the launch default; automatic API uploads remain available only when a
        server-side feature flag is enabled by an administrator. Any linked official YouTube video must be
        verified as belonging to the connected official Indie Society channel before it is marked as an official
        upload and used for playback. Indie Society does not claim YouTube verification is complete unless Google
        confirms approval, and YouTube may restrict or remove videos under its own policies.
      </p>

      <h2>What you will need</h2>
      <h3>1. Film information</h3>
      <ul>
        <li>Title, a short tagline, and a synopsis of at least 20 characters (up to 5,000).</li>
        <li>Release year (1888 to two years from now) and runtime in minutes (1–600).</li>
        <li>One primary genre and up to four additional genres from our data-driven list.</li>
        <li>Country of production and primary language.</li>
      </ul>

      <h3>2. Credits</h3>
      <ul>
        <li>At least one director is required. Writers, producers and cast are optional — add as many or as few as are accurate.</li>
        <li>An optional production company and release information field.</li>
      </ul>

      <h3>3. Media</h3>
      <ul>
        <li>
          <strong>Poster:</strong> required at submission. JPEG, PNG or WebP, up to 10 MB. A 2:3 portrait ratio
          (e.g. 1000 × 1500 px) works best across the catalogue.
        </li>
        <li>
          <strong>Stills:</strong> up to 8 images, JPEG, PNG or WebP, up to 10 MB each. 16:9 landscape stills
          look best; the first still is used as the backdrop on your film page.
        </li>
        <li>SVG files are not accepted for artwork. Uploads are stored privately in a submission bucket until your film is approved and published.</li>
        <li>
          <strong>Trailer (optional):</strong> a YouTube or Vimeo link. We embed trailers only from those two
          providers using privacy-friendly players.
        </li>
        <li>
          <strong>Viewing link (optional):</strong> a public <code>https://</code> link where audiences can
          watch the film. YouTube and Vimeo links and direct MP4 / WebM / OGV file URLs play in an embedded
          player right on your film page — viewers do not have to leave Indie Society. Other links (such as
          your own website) open on the filmmaker&apos;s chosen platform.
        </li>
        <li>
          <strong>Official website (optional):</strong> a public <code>https://</code> link.
        </li>
      </ul>

      <h3>4. Declarations</h3>
      <p>You will be asked to confirm, honestly:</p>
      <ul>
        <li>that the film is your original work or you are authorised to submit it;</li>
        <li>that you have permission to use the supplied artwork;</li>
        <li>
          <strong>your generative AI visual-use disclosure</strong> — whether generative AI was used to create
          any visual elements (<em>No</em>; <em>Yes, for minor supporting elements</em>; or{" "}
          <em>Yes, for substantial visual content</em>) under the Human-Created Film Policy (required, never
          preselected; an optional explanation may be added for minor supporting AI);
        </li>
        <li>that you own or control the rights needed for YouTube distribution (music, footage, artwork, performances and any other third-party material), and that you have read and accept the current <Link href="/youtube-distribution-agreement">Indie Society YouTube Distribution Agreement</Link> (for films and for each series episode separately);</li>
        <li>whether the work is already publicly available;</li>
        <li>whether it contains mature content, graphic violence or sensitive subject matter.</li>
      </ul>
      <p>
        All confirmations above are required before submission, and the AI disclosure is also enforced on the
        server. Selecting minor supporting AI does not automatically reject your film; moderators evaluate its
        actual creative contribution. You may add optional creative process notes for moderators, describing
        how your visuals were made. Content flags are shown on the public film page as content notes so
        audiences can choose responsibly.
      </p>

      <h2>Drafts and editing</h2>
      <p>
        You can save a draft at any point from any step of the submission form and resume it later from{" "}
        <Link href="/dashboard/films">My projects</Link>. While a film or series is a draft or has changes requested, you
        can edit its details, credits, artwork and links freely. Once submitted, it is locked for review.
      </p>

      <h2>The review process</h2>
      <ol>
        <li>
          <strong>Draft → Pending review.</strong> When you submit, we check that the required information,
          poster, rights declarations and credits are present. The film receives a permanent URL slug and
          enters the moderation queue.
        </li>
        <li>
          <strong>Pending review.</strong> A moderator reads the submission, checks the artwork and links, and
          reviews your declarations. We do not promise a specific turnaround time.
        </li>
        <li>
          <strong>Outcomes.</strong> A moderator can approve the film, request changes with written feedback
          (which you can see in your dashboard before resubmitting), or reject it with a reason — including
          the primarily/substantially AI-generated visuals violation category where the Human-Created Film
          Policy is breached. You are notified in-app for each outcome.
        </li>
        <li>
          <strong>Approval → Published.</strong> Approval does not publish a film automatically. A moderator
          publishes approved films to the catalogue; only then do the film and its approved artwork copies
          become publicly visible. Moderators may also unpublish a film later — the record stays in your
          dashboard.
        </li>
      </ol>

      <h2>Changing an approved film</h2>
      <p>
        Approved and published films cannot be edited directly, so the public catalogue always reflects what a
        moderator reviewed. Instead, you can propose a revision from your film&apos;s dashboard page. Your
        proposal (details, credits, links, artwork) is reviewed by a moderator and applied only if approved.
        While a proposal is pending, the existing published version stays unchanged.
      </p>

      <h2>Series and episodes</h2>
      <p>
        Episodic projects are submitted as a series with one or more seasons and episodes. Each episode requires
        its own complete details, thumbnail, viewing source, credits, rights declarations, AI-use disclosure and
        separate affirmative acceptance of the YouTube Distribution Agreement before it can be submitted.
        Series and episodes are moderated and published individually after staff review. You can add episodes
        later from your series dashboard; each new episode must pass the same mandatory authorization, rights
        and moderation checks before any manual or automatic YouTube upload.
      </p>

      <h2>Rights and ownership</h2>
      <p>
        Filmmakers retain ownership of their films, series, episodes and artwork. By submitting, you confirm you
        have the rights to share the materials, grant Indie Society a limited, non-exclusive licence to store,
        resize and display the submission materials for the purpose of operating and promoting the platform, and
        accept the separate <Link href="/youtube-distribution-agreement">YouTube Distribution Agreement</Link>{" "}
        where required. Full wording is in the <Link href="/terms">Terms of Use</Link>.
      </p>

      <h2>Need help?</h2>
      <p>
        Review the <Link href="/guidelines">community guidelines</Link> or visit the{" "}
        <Link href="/contact">contact page</Link>.
      </p>
    </LegalPage>
  );
}

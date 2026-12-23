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
    "How to prepare, submit and update a film on Indie Society: required details, artwork limits, rights declarations and the moderation workflow.",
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
          Indie Society does not upload, host or transcode film files. You will provide a viewing link that
          plays inside your film page: a YouTube or Vimeo link, or a direct <code>https://</code> URL to an
          MP4, WebM or OGV video file. Other <code>https://</code> links (for example your own film website)
          open externally as a clearly labelled &ldquo;Watch film&rdquo; link.
        </li>
      </ul>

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
        <li>whether the film is already publicly available;</li>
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
        <Link href="/dashboard/films">My films</Link>. While a film is a draft or has changes requested, you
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

      <h2>Rights and ownership</h2>
      <p>
        Filmmakers retain ownership of their films and artwork. By submitting, you confirm you have the rights
        to share the materials and grant Indie Society a limited, non-exclusive licence to store, resize and
        display the submission materials for the purpose of operating and promoting the platform. Full
        wording is in the <Link href="/terms">Terms of Use</Link>.
      </p>

      <h2>Need help?</h2>
      <p>
        Review the <Link href="/guidelines">community guidelines</Link> or visit the{" "}
        <Link href="/contact">contact page</Link>.
      </p>
    </LegalPage>
  );
}

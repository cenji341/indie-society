import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/shared/legal-page";

export const metadata: Metadata = {
  title: "About",
  description:
    "Indie Society is a community-driven home for independent cinema: discover films, meet filmmakers and submit your own work for review.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <LegalPage
      eyebrow="About Indie Society"
      title="A screening room for independent film."
      description="Indie Society exists to give independent filmmakers a professional home and to make discovering work outside the mainstream a pleasure."
      draftNotice={false}
    >
      <h2>Why we exist</h2>
      <p>
        Independent filmmakers — students, short-film creators, small teams and self-taught directors — make
        remarkable work with very little infrastructure around them. Big platforms reward volume and
        algorithms; festivals are seasonal and expensive. Indie Society sits between those worlds: a
        considered catalogue, a filmmaker directory, and a submission process that treats every film as
        something worth watching closely.
      </p>

      <h2>Human-Created Films</h2>
      <p>
        <strong>
          Indie Society is a platform dedicated to human creativity and independent filmmaking. We welcome
          films that use AI as a minor supporting tool, but we do not accept films where AI-generated visuals
          make up a substantial part of the creative work.
        </strong>{" "}
        Our focus is on celebrating real filmmakers, original storytelling, and human artistic expression.
      </p>
      <p>
        AI-assisted editing, restoration or cleanup, AI-powered audio cleanup, minor AI-generated visual
        effects, small incidental AI-generated background imagery and AI-assisted production tools are allowed
        when the film remains predominantly human-created. Traditional filmmaking, human-created animation and
        visual effects remain welcome. Films that are primarily AI-generated, contain substantial AI-generated
        scenes or sequences, depend on AI-generated imagery as their main visual identity, present largely
        AI-generated animation as human-created work, or misrepresent the extent of AI used are not accepted.
      </p>
      <p>
        We do not reject a film simply because a filmmaker used AI somewhere in the workflow. Every filmmaker
        answers the AI-use question before submitting — <em>No</em>, <em>Yes, for minor supporting elements</em>,
        or <em>Yes, for substantial visual content</em> — and moderators review each film by hand, evaluating
        the actual contribution of AI to the finished film. Minor AI assistance does not automatically prevent
        approval. Read the full policy in the{" "}
        <Link href="/submission-guidelines#human-created-films">submission guidelines</Link>.
      </p>

      <h2>What you can do today</h2>
      <ul>
        <li>
          <strong>Discover films.</strong> Search by title, director, cast, synopsis, country or language,
          browse by genre, filter by country, language, release year and runtime, and open a dedicated page
          for each published film with synopsis, credits, stills and approved viewing links.
        </li>
        <li>
          <strong>Meet filmmakers.</strong> Every film links to the people behind it. Filmmakers can activate a
          public profile with biography, links, IMDb profile and filmography from their dashboard without
          waiting for approval.
        </li>
        <li>
          <strong>Save films and resume watching.</strong> Signed-in members can keep a personal watchlist
          and resume direct-stream films from where they left off. Anonymous visitors can watch any public
          film without an account.
        </li>
        <li>
          <strong>Submit your film.</strong> Filmmakers can build a submission in five steps, save drafts, and
          send it for moderation. Approved films can be published by our moderators.
        </li>
        <li>
          <strong>Help keep the community safe.</strong> Members can privately report a film or filmmaker
          profile, and anyone can use the <Link href="/feedback">feedback and reporting page</Link> for bugs,
          playback problems, metadata corrections, copyright or attribution concerns. Reports go to a staff
          queue — content is never removed automatically.
        </li>
      </ul>

      <h2>Public beta</h2>
      <p>
        Indie Society is in public beta. The curated catalogue is intentionally small and growing film by
        film: every published title has been checked by a person for licensing, attribution and our
        Human-Created Film Policy. Independent filmmakers are invited to{" "}
        <Link href="/signup">create an account</Link> and <Link href="/submit">submit work</Link> through the
        same human review process. We do not promise a review turnaround time, and features may evolve as we
        learn from viewers and filmmakers.
      </p>

      <h2>How review works</h2>
      <p>
        Nothing appears in the public catalogue automatically. Every submission moves through a clear
        moderation workflow: <strong>draft</strong>, <strong>pending review</strong>, then{" "}
        <strong>approved</strong>, <strong>changes requested</strong> or <strong>rejected</strong>. Approval is
        separate from publication: an approved film is only visible publicly once a moderator publishes it,
        and it can be unpublished at any time without losing its record. Changes to already-approved films are
        proposed as revisions and stay private until reviewed.
      </p>

      <h2>The Digital Darkroom</h2>
      <p>
        Indie Society is designed as a digital darkroom and screening room for independent film: short
        films, documentaries, animation and experiments are reviewed with care, presented with intent, and
        made easy to find. Every film is watched by a person, published only after approval, and shown with
        real submitted artwork — never invented ratings or placeholder listings.
      </p>

      <h2>What Phase 1 deliberately does not do</h2>
      <ul>
        <li>
          Indie Society does not upload, host or transcode film files. Filmmakers provide a viewing link —
          YouTube, Vimeo or a direct <code>https://</code> MP4/WebM/OGV file URL — which plays inside the film
          page in an embedded player. Other official links open on the filmmaker&apos;s chosen platform.
        </li>
        <li>Signed-in members can rate published films and series from 0 to 5 stars in half-star steps, including an explicit zero. Only aggregate averages and counts are public; your individual rating is visible to you and staff. Written reviews are not part of this phase.</li>
        <li>Indie Society does not use AI-generated placeholder artwork. Accepted films are presented with real submitted artwork; films that are primarily or substantially AI-generated are not accepted, while minor AI assistance is disclosed and reviewed by hand.</li>
        <li>There is no paid tier, advertising or monetisation.</li>
        <li>Submission notification records are delivered in-app; outbox email delivery is only active when the operator configures a transactional email provider. Account verification and password reset emails are handled by Supabase Auth (custom SMTP is required for reliable delivery to real inboxes).</li>
        <li>Playback progress is stored only for signed-in viewers of direct HTML5 video streams (MP4/WebM/OGV). Embedded YouTube/Vimeo players keep their own playback state; Indie Society does not load provider scripts until you click play.</li>
      </ul>

      <h2>Built in the open</h2>
      <p>
        The platform runs on Next.js and Supabase, with Row Level Security protecting every table. Read more
        about how the catalogue works in the <Link href="/submission-guidelines">submission guidelines</Link>,
        or see how we expect members to treat each other in the{" "}
        <Link href="/guidelines">community guidelines</Link>.
      </p>
    </LegalPage>
  );
}

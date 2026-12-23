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

      <h2>Human creativity only</h2>
      <p>
        <strong>
          Indie Society is dedicated to human creativity. We do not accept films or artwork containing
          AI-generated visuals.
        </strong>{" "}
        Films containing generative AI-created footage, animation, characters, backgrounds, environments, visual
        effects, posters or other visual assets are not eligible for publication — and human editing of
        AI-generated visuals does not make them eligible. Traditional CGI, 3D animation, digital illustration,
        photography, practical effects, compositing and non-generative editing tools remain welcome.
      </p>
      <p>
        Every filmmaker confirms a No AI-Generated Visuals declaration before submitting, and our moderators
        review every submission by hand. Read the full policy in the{" "}
        <Link href="/submission-guidelines#no-ai-visuals">submission guidelines</Link>.
      </p>

      <h2>What you can do today</h2>
      <ul>
        <li>
          <strong>Discover films.</strong> Search by title or filmmaker, browse by genre, filter by release year
          and runtime, and open a dedicated page for each published film with synopsis, credits, stills and
          approved viewing links.
        </li>
        <li>
          <strong>Meet filmmakers.</strong> Every film links to the people behind it. Filmmakers can activate a
          public profile from their dashboard without waiting for approval.
        </li>
        <li>
          <strong>Save films to your watchlist.</strong> Signed-in members can keep a personal watchlist of
          published films.
        </li>
        <li>
          <strong>Submit your film.</strong> Filmmakers can build a submission in five steps, save drafts, and
          send it for moderation. Approved films can be published by our moderators.
        </li>
        <li>
          <strong>Help keep the community safe.</strong> Members can privately report a film or filmmaker
          profile. Reports go to a moderator queue — content is never removed automatically.
        </li>
      </ul>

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
        <li>There are no public star ratings or written reviews yet; the database foundation for ratings exists but the feature is not enabled.</li>
        <li>Indie Society does not use AI-generated placeholder artwork, and there is no AI-generated film category. Films with AI-generated visuals are not eligible for publication.</li>
        <li>There is no paid tier, advertising or monetisation.</li>
        <li>Transactional submission emails are not sent yet; notification records are delivered in-app. Account verification and password reset emails are handled by Supabase Auth.</li>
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

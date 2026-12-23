import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/shared/legal-page";

export const metadata: Metadata = {
  title: "Community guidelines",
  description:
    "How members, filmmakers and moderators are expected to behave on Indie Society, and how reports and enforcement work.",
  alternates: { canonical: "/guidelines" },
};

export default function GuidelinesPage() {
  return (
    <LegalPage
      eyebrow="Community"
      title="Community guidelines"
      description="Indie Society is a place for serious attention to independent film. These guidelines keep it welcoming for new creators and useful for audiences."
      draftNotice={false}
    >
      <h2>The short version</h2>
      <p>
        Be generous with emerging filmmakers, honest about your own work, and respectful in every profile,
        submission and report. Work made outside the mainstream deserves care — so does the community around
        it.
      </p>

      <h2>For everyone</h2>
      <ul>
        <li>Treat filmmakers, audiences and moderators with respect. Harassment, intimidation, hate speech and personal attacks are not welcome.</li>
        <li>Do not impersonate another person, filmmaker or organisation, or misrepresent who made a film.</li>
        <li>Do not use profiles, bios or links to mislead people, distribute malware, or promote illegal content.</li>
        <li>Report problems privately through the Report button on a film page or filmmaker profile instead of attacking someone publicly.</li>
      </ul>

      <h2>For filmmakers</h2>
      <ul>
        <li>Submit only work that is yours or that you are genuinely authorised to submit. Creating an account does not make you the owner of a film.</li>
        <li>Hold the rights to every poster, still, logo and piece of music or footage implied by your submission.</li>
        <li>
          Confirm that your film and all submitted visual materials contain no generative AI-created imagery,
          footage, animation or other visual creative content. Traditional CGI, 3D animation, digital
          illustration, photography, practical effects, compositing and non-generative editing tools remain
          welcome. See the{" "}
          <Link href="/submission-guidelines#no-ai-visuals">No AI-Generated Visuals policy</Link>.
        </li>
        <li>Describe your film accurately: the synopsis, credits, runtime, year, genre and country should reflect the real work.</li>
        <li>Answer the content declarations honestly. If your film contains mature themes, graphic violence or sensitive subject matter, label it so audiences can make an informed choice.</li>
        <li>Viewing and trailer links must point to legitimate pages you are allowed to share. Do not link to pirated copies or bypass another platform&apos;s rules.</li>
      </ul>

      <h2>Content we will not publish</h2>
      <p>Moderators will not approve films or profiles that, for example:</p>
      <ul>
        <li>Infringe copyright, trademark or other rights of others.</li>
        <li>Contain sexual content involving minors, or promote or glorify real-world violence or exploitation.</li>
        <li>Exist to harass, threaten or expose private information about another person.</li>
        <li>Contain generative AI-created visuals — including AI-generated footage, animation, characters, backgrounds, environments, visual effects, posters or other submitted visual assets. Human editing of AI-generated visuals does not make them eligible.</li>
        <li>Are spam, scams or commercial listings disguised as films.</li>
      </ul>
      <p>
        Films may still be rejected or asked to change for reasons of presentation quality, incomplete credit
        information or missing rights confirmations.
      </p>

      <h2>Moderation and enforcement</h2>
      <ul>
        <li>Every submission is reviewed by a moderator before it can be published. Creating a filmmaker profile does not require approval, but every film does.</li>
        <li>Moderators can approve a film, request changes with feedback, reject it with a reason, publish or unpublish it, and record private notes and an audit trail.</li>
        <li>Reports are visible only to the reporter and moderators. Submitting a report never removes content automatically; a moderator decides what happens next.</li>
        <li>Signed-in members can report a published film for suspected AI-generated visuals. Every report is reviewed by a person; no automated AI-detection score ever rejects or removes a film on its own, and filmmakers can offer clarification or evidence of their creative process.</li>
        <li>We may unpublish content, remove a filmmaker profile or change account roles when these guidelines or the <Link href="/terms">Terms of Use</Link> are breached.</li>
      </ul>

      <h2>What remains private</h2>
      <p>
        Drafts, pending submissions, rejected films, private moderation notes, reports, notifications and
        your watchlist are not shown publicly. Only approved and published films appear in the catalogue, and
        only approved public copies of their artwork are served publicly.
      </p>
    </LegalPage>
  );
}

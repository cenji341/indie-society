import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/ui/misc";
import { LegalPage } from "@/components/shared/legal-page";

export const metadata: Metadata = {
  title: "Contact",
  description: "How to contact the Indie Society operator, request account deletion or raise a concern.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  const raw = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() ?? "";
  const contactEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? raw : null;

  return (
    <LegalPage
      eyebrow="Contact"
      title="Get in touch"
      description="Questions about your account, a submission, a report or these policies — here is how to reach the people running Indie Society."
      draftNotice={false}
    >
      {contactEmail ? (
        <p>
          The operator can be reached by email at{" "}
          <a href={`mailto:${contactEmail}`}>{contactEmail}</a>. This address is configured for this
          deployment. You can also use the <Link href="/feedback">feedback and reporting page</Link> at any
          time.
        </p>
      ) : (
        <>
          <p>
            The monitored contact channel is the <Link href="/feedback">feedback and reporting page</Link>,
            which works without an account and reaches staff privately. A public operator email address has
            not been published yet; the site owner must still confirm the operator&apos;s legal details.
          </p>
        </>
      )}

      <h2>Reporting a film or profile</h2>
      <p>
        If you are signed in, the fastest way to flag a published film or a filmmaker profile is the{" "}
        <strong>Report</strong> button on that page. Anyone (signed in or not) can use the{" "}
        <Link href="/feedback">feedback and reporting page</Link>. Reports go privately to the staff queue and
        are reviewed by a person. You can track only your own signed-in reports; they are never shown
        publicly.
      </p>

      <h2>Account deletion requests</h2>
      <p>
        Signed-in members can request account deletion directly from{" "}
        <Link href="/dashboard/settings">Account settings</Link>. You can also use the{" "}
        <Link href="/feedback">feedback page</Link>. Staff verify your identity before removing your account
        and associated data. Published films are unpublished first so attribution and moderation history are
        not silently destroyed; audit and moderation records may be retained where necessary, as described in
        the <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>Copyright concerns</h2>
      <p>
        If you believe content on Indie Society infringes your rights, use the{" "}
        <Link href="/feedback?category=copyright">copyright reporting topic</Link> and include the film or
        profile link, the material you own, and a description of the issue. Reports are reviewed before any
        action is taken — submitting a report does not automatically remove content, though staff may
        unpublish disputed material while it is reviewed.
      </p>

      <h2>Submissions and moderation</h2>
      <p>
        Submission feedback, requested changes and decisions are shown in your dashboard under{" "}
        <Link href="/dashboard/films">My films</Link>. Please review the{" "}
        <Link href="/submission-guidelines">submission guidelines</Link> first — most questions about artwork,
        rights declarations and review steps are answered there.
      </p>

      <h2>Technical or policy questions</h2>
      <p>
        For questions about the <Link href="/terms">Terms of Use</Link>,{" "}
        <Link href="/privacy">Privacy Policy</Link> or <Link href="/guidelines">Community Guidelines</Link>,
        or to report a security issue privately, contact the operator using the details above.
      </p>

      <Alert tone="warning" className="mt-8">
        <strong className="font-medium">Operator details:</strong>{" "}
        {contactEmail ? "The email address above is monitored for this deployment. " : ""}
        Indie Society does not invent a company address or legal entity. Confirm the operator&apos;s legal
        details and have these draft policies reviewed by a qualified legal professional before commercial
        launch.
      </Alert>
    </LegalPage>
  );
}

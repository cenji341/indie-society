import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/ui/misc";
import { LegalPage } from "@/components/shared/legal-page";
import { FeedbackForm } from "@/components/feedback/feedback-form";
import { FEEDBACK_CATEGORIES, FEEDBACK_CATEGORY_LABELS, type FeedbackCategory } from "@/lib/validation/engagement";
import { getPublishedFilmBySlug } from "@/lib/queries/films";
import { firstParam, type RawSearchParams } from "@/lib/validation/queries";

export const metadata: Metadata = {
  title: "Feedback & reporting",
  description:
    "Report a bug, playback problem, metadata correction, copyright or attribution concern, or send feedback to Indie Society.",
  alternates: { canonical: "/feedback" },
};

type PageProps = { searchParams: Promise<RawSearchParams> };

export default async function FeedbackPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const categoryParam = firstParam(params.category);
  const category = (FEEDBACK_CATEGORIES as readonly string[]).includes(categoryParam ?? "")
    ? (categoryParam as FeedbackCategory)
    : "bug";
  const slug = firstParam(params.film);
  const filmDetail = slug ? await getPublishedFilmBySlug(slug) : null;
  const pagePath = firstParam(params.path);

  return (
    <LegalPage
      eyebrow="Feedback & reporting"
      title="Tell us what needs attention"
      description="Bugs, playback trouble, mobile layout issues, metadata corrections, copyright or attribution concerns — all of it reaches the Indie Society team privately."
      draftNotice={false}
    >
      <Alert tone="info">
        Indie Society is in public beta. Reports are reviewed by a person, and submitting a report does not
        automatically remove content. If you believe content infringes your rights, staff can unpublish
        disputed material while it is reviewed — moderation and audit history are preserved.
      </Alert>

      <div className="rounded-md border border-border-subtle bg-card p-5 sm:p-6">
        <FeedbackForm
          defaultCategory={category}
          pagePath={pagePath && pagePath.startsWith("/") ? pagePath : filmDetail ? `/films/${filmDetail.film.slug}` : ""}
          filmId={filmDetail?.film.id ?? ""}
          filmTitle={filmDetail ? `${filmDetail.film.title}${filmDetail.film.release_year ? ` (${filmDetail.film.release_year})` : ""}` : ""}
        />
      </div>

      <h2>What happens next</h2>
      <ul>
        <li>
          <strong>Bug, playback, mobile, account or metadata reports</strong> are reviewed so the issue can be
          reproduced and fixed. Include the film link and device/browser where relevant.
        </li>
        <li>
          <strong>Copyright, attribution, unauthorized upload or misleading creator claims</strong> are
          triaged by moderators and administrators. Include the film or profile URL and enough detail for us
          to identify the material. We may unpublish disputed content while reviewing it and may ask for
          further information.
        </li>
        <li>
          <strong>Signed-in visitors</strong> can also use the <strong>Report</strong> button on any published
          film or filmmaker profile; those reports appear in the moderation queue. Signing in is not required
          to use this page.
        </li>
        <li>
          <strong>Account deletion</strong> requests can be submitted directly from{" "}
          <Link href="/dashboard/settings">Account settings</Link> once signed in. See the{" "}
          <Link href="/privacy">Privacy Policy</Link> for how retention works.
        </li>
      </ul>

      <h2>Policy and licensing references</h2>
      <p>
        Before reporting a policy or licensing concern, you may find the relevant standard here:{" "}
        <Link href="/submission-guidelines">submission guidelines</Link>,{" "}
        <Link href="/submission-guidelines#human-created-films">Human-Created Film Policy</Link>,{" "}
        <Link href="/guidelines">community guidelines</Link>, and <Link href="/terms">terms of use</Link>.
        Curated films display their license, required attribution and source evidence on each film page.
      </p>

      <h2>Prefer email?</h2>
      {process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() ? (
        <p>
          You can also email <a href={`mailto:${process.env.NEXT_PUBLIC_CONTACT_EMAIL.trim()}`}>{process.env.NEXT_PUBLIC_CONTACT_EMAIL.trim()}</a>.
        </p>
      ) : (
        <p>
          No operator email address is published yet; this form is the monitored contact channel. See the{" "}
          <Link href="/contact">contact page</Link> for details.
        </p>
      )}

      <p className="text-xs text-muted">
        Topics available: {FEEDBACK_CATEGORIES.map((item) => FEEDBACK_CATEGORY_LABELS[item]).join(" · ")}.
      </p>
    </LegalPage>
  );
}

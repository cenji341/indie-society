import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Clapperboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/misc";
import {
  DeactivateFilmmakerButton,
  FilmmakerProfileForm,
} from "@/components/filmmakers/filmmaker-profile-form";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isStaff } from "@/lib/permissions/roles";
import { firstParam } from "@/lib/validation/queries";
import type { FilmmakerProfile } from "@/types/domain";

export const metadata: Metadata = { title: "Filmmaker profile" };

export default async function FilmmakerDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { profile, user } = await requireUser("/dashboard/filmmaker");
  const params = await searchParams;
  const activated = firstParam(params.activated) === "1";
  const supabase = await createClient();
  const { data } = await supabase
    .from("filmmaker_profiles")
    .select("user_id, professional_name, biography, public_location, website_url, imdb_url, created_at, updated_at")
    .eq("user_id", user.id)
    .maybeSingle();
  const filmmaker = data as unknown as FilmmakerProfile | null;
  const staff = isStaff(profile.role);

  return (
    <div className="space-y-7">
      <header>
        <p className="eyebrow flex items-center gap-2">
          <span className="accent-dot" aria-hidden="true" /> Filmmaker profile
        </p>
        <h1 className="mt-3 font-display text-3xl leading-tight text-foreground sm:text-4xl">
          {filmmaker ? "Your filmmaker profile" : "Become a filmmaker on Indie Society"}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-secondary">
          {filmmaker
            ? "This information powers your public filmmaker page and appears beside your films."
            : "Activate a filmmaker profile to get a public page for your work and unlock film submissions. No administrator approval is needed — every film you submit is reviewed before it can appear publicly."}
        </p>
      </header>

      {activated ? (
        <Alert tone="success">
          Your filmmaker profile is active. You can now start a film submission from the dashboard.
        </Alert>
      ) : null}

      {staff ? (
        <Card className="p-6">
          <p className="text-sm leading-relaxed text-secondary">
            Your account has a staff role ({profile.role}). Staff accounts moderate and administer the
            platform; filmmaker profile activation is intended for member accounts. You can still submit films
            from the dashboard if you need to test the workflow.
          </p>
          <Button asChild variant="secondary" size="sm" className="mt-4">
            <Link href="/admin">Open moderation tools</Link>
          </Button>
        </Card>
      ) : (
        <>
          <Card className="p-5 sm:p-6">
            {filmmaker ? (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-elevated">
                    <Clapperboard className="h-4 w-4 text-accent-hover" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-foreground">{filmmaker.professional_name}</p>
                    <p className="text-xs text-muted">Active since {new Date(filmmaker.created_at).getFullYear()}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button asChild variant="secondary" size="sm">
                    <Link href={`/filmmakers/${profile.username}`}>
                      View public page <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                  <DeactivateFilmmakerButton />
                </div>
              </div>
            ) : null}

            <FilmmakerProfileForm
              mode={filmmaker ? "edit" : "activate"}
              initial={{
                professionalName: filmmaker?.professional_name ?? profile.display_name,
                biography: filmmaker?.biography ?? "",
                publicLocation: filmmaker?.public_location ?? profile.location ?? "",
                websiteUrl: filmmaker?.website_url ?? profile.website_url ?? "",
                imdbUrl: filmmaker?.imdb_url ?? "",
              }}
              displayName={profile.display_name}
              websiteUrl={profile.website_url ?? ""}
            />
          </Card>

          {!filmmaker ? (
            <Card className="p-5 sm:p-6">
              <h2 className="font-display text-xl text-foreground">What happens when you activate</h2>
              <ul className="mt-4 space-y-3 text-sm leading-relaxed text-secondary">
                <li className="flex gap-3">
                  <span className="mt-0.5 font-mono text-xs text-accent-hover">01</span>
                  <span>Your account role changes from member to filmmaker and a public filmmaker page is created at <span className="text-foreground">/filmmakers/{profile.username}</span>.</span>
                </li>
                <li className="flex gap-3">
                  <span className="mt-0.5 font-mono text-xs text-accent-hover">02</span>
                  <span>You can create film submissions, upload artwork privately, save drafts and submit finished entries for moderation.</span>
                </li>
                <li className="flex gap-3">
                  <span className="mt-0.5 font-mono text-xs text-accent-hover">03</span>
                  <span>Nothing appears in the public catalogue until a moderator approves and publishes a film. You can edit or deactivate your profile at any time.</span>
                </li>
              </ul>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}

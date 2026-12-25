import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, Link2, Mail, ShieldCheck, UserRound } from "lucide-react";
import { Alert, Card } from "@/components/ui/misc";
import { SubmitButton } from "@/components/shared/submit-button";
import { LinkedAccountsCard } from "@/components/dashboard/linked-accounts";
import {
  AvatarUploadForm,
  ChangePasswordForm,
  ProfileSettingsForm,
} from "@/components/dashboard/settings-forms";
import { AccountDeletionRequestForm } from "@/components/moderation/engagement-controls";
import { requireUser } from "@/lib/auth/session";
import { signOutAction } from "@/lib/actions/auth";
import { getUserDeletionRequest } from "@/lib/queries/engagement";
import { ROLE_LABELS } from "@/lib/permissions/roles";
import { publicStorageUrl } from "@/lib/utils/storage";
import { formatDate } from "@/lib/utils/format";
import { createClient } from "@/lib/supabase/server";
import {
  OAUTH_PROVIDERS,
  OAUTH_PROVIDER_LABELS,
  isOAuthProvider,
} from "@/lib/auth/oauth";
import { firstParam } from "@/lib/validation/queries";

export const metadata: Metadata = { title: "Account settings" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const linkedParam = firstParam(params.linked);
  const linkedProvider = isOAuthProvider(linkedParam) ? linkedParam : null;
  const errorParam = firstParam(params.error);
  const { profile, user } = await requireUser("/dashboard/settings");
  const avatarUrl = publicStorageUrl("avatars", profile.avatar_path);
  const email = user.email ?? "";
  const deletionRequest = await getUserDeletionRequest(user.id);
  const supabase = await createClient();
  const { data: identitiesData } = await supabase.auth.getUserIdentities();
  const identities = identitiesData?.identities ?? [];
  const linkedProviders = OAUTH_PROVIDERS.filter((provider) =>
    identities.some((identity) => identity.provider === provider),
  );
  const hasEmailIdentity = identities.some((identity) => identity.provider === "email");

  return (
    <div className="space-y-7">
      <header>
        <p className="eyebrow flex items-center gap-2">
          <span className="accent-dot" aria-hidden="true" /> Account
        </p>
        <h1 className="mt-3 font-display text-3xl leading-tight text-foreground sm:text-4xl">Settings</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-secondary">
          Manage your public profile, photo and account security. Your email address is private and never
          displayed publicly.
        </p>
      </header>

      <Card className="p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <UserRound className="h-4 w-4 text-muted" aria-hidden="true" />
          <h2 className="font-display text-xl text-foreground">Public profile</h2>
        </div>
        <p className="mt-1.5 text-sm text-secondary">
          Shown on your member profile at{" "}
          <Link href={`/members/${profile.username}`} className="text-foreground underline underline-offset-2">
            /members/{profile.username}
          </Link>
          .
        </p>
        <div className="mt-6">
          <ProfileSettingsForm
            initial={{
              displayName: profile.display_name,
              username: profile.username,
              bio: profile.bio ?? "",
              location: profile.location ?? "",
              websiteUrl: profile.website_url ?? "",
              socialLinks: profile.social_links ?? {},
              emailNotificationsEnabled: profile.email_notifications_enabled,
            }}
          />
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <Mail className="h-4 w-4 text-muted" aria-hidden="true" />
          <h2 className="font-display text-xl text-foreground">Profile photo</h2>
        </div>
        <div className="mt-5">
          <AvatarUploadForm userId={user.id} currentAvatarUrl={avatarUrl} displayName={profile.display_name} />
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-4 w-4 text-muted" aria-hidden="true" />
          <h2 className="font-display text-xl text-foreground">Account</h2>
        </div>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Email (private)</dt>
            <dd className="mt-1 break-all text-foreground">{email}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Role</dt>
            <dd className="mt-1 text-foreground">{ROLE_LABELS[profile.role]}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">Member since</dt>
            <dd className="mt-1 text-foreground">{formatDate(profile.created_at)}</dd>
          </div>
        </dl>
        <div className="mt-5 border-t border-border-subtle pt-5">
          <form action={signOutAction}>
            <SubmitButton variant="secondary" pendingLabel="Signing out…">
              Sign out
            </SubmitButton>
          </form>
        </div>
      </Card>

      {linkedProvider ? (
        <Alert tone="success">
          {OAUTH_PROVIDER_LABELS[linkedProvider]} is connected. You can now sign in with it.
        </Alert>
      ) : null}
      {errorParam ? <Alert tone="error">{errorParam}</Alert> : null}

      <Card className="p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <Link2 className="h-4 w-4 text-muted" aria-hidden="true" />
          <h2 className="font-display text-xl text-foreground">Sign-in methods</h2>
        </div>
        <div className="mt-4">
          <LinkedAccountsCard linkedProviders={linkedProviders} hasEmailIdentity={hasEmailIdentity} />
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-4 w-4 text-muted" aria-hidden="true" />
          <h2 className="font-display text-xl text-foreground">Password &amp; security</h2>
        </div>
        <div className="mt-4">
          <ChangePasswordForm email={email} />
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="font-display text-xl text-foreground">Account deletion</h2>
        <div className="mt-3">
          <AccountDeletionRequestForm existingRequest={deletionRequest} />
        </div>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          See the{" "}
          <Link href="/privacy" className="text-foreground underline underline-offset-2">
            Privacy Policy
          </Link>{" "}
          and{" "}
          <Link href="/contact" className="text-foreground underline underline-offset-2">
            contact page
          </Link>{" "}
          for data retention details.
        </p>
      </Card>
    </div>
  );
}

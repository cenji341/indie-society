"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form-controls";
import {
  removeAvatarAction,
  updateAvatarAction,
  updateProfileAction,
  type SettingsFormState,
} from "@/lib/actions/community";
import { verifyUploadedImageAction } from "@/lib/actions/uploads";
import { requestPasswordResetAction } from "@/lib/actions/auth";
import { createClient } from "@/lib/supabase/client";
import {
  IMAGE_EXTENSIONS,
  IMAGE_MIME_TYPES,
  MAX_AVATAR_BYTES,
  type AllowedImageMime,
} from "@/lib/utils/storage";
import { formatDate, getInitials } from "@/lib/utils/format";

const initialSettings: SettingsFormState = {};

export function ProfileSettingsForm({
  initial,
}: {
  initial: {
    displayName: string;
    username: string;
    bio: string;
    location: string;
    websiteUrl: string;
    socialLinks: Record<string, string>;
    emailNotificationsEnabled: boolean;
  };
}) {
  const [state, setState] = useState<SettingsFormState>({});
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  useEffect(() => {
    if (state.success) router.refresh();
  }, [state.success, router]);

  // Client-handled submission keeps the form's entries intact when the server
  // returns validation errors (React 19 resets <form action> fields afterwards).
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updateProfileAction(state, formData);
      setState(result);
    });
  };

  const socials = initial.socialLinks ?? {};

  return (
    <form method="post" onSubmit={handleSubmit} className="space-y-5" noValidate>
      {state.error ? <FormMessage message={state.error} /> : null}
      {state.success ? (
        <FormMessage
          tone="success"
          message={
            state.newUsername
              ? `Profile updated. Your public profile now lives at /members/${state.newUsername}.`
              : state.success
          }
        />
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Display name" htmlFor="displayName" error={state.fieldErrors?.displayName?.[0]}>
          <Input
            id="displayName"
            name="displayName"
            defaultValue={initial.displayName}
            maxLength={80}
            required
            aria-invalid={Boolean(state.fieldErrors?.displayName)}
          />
        </Field>
        <Field
          label="Username"
          htmlFor="username"
          hint="Lowercase letters, numbers, underscores"
          error={state.fieldErrors?.username?.[0]}
        >
          <Input
            id="username"
            name="username"
            defaultValue={initial.username}
            maxLength={30}
            required
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={Boolean(state.fieldErrors?.username)}
          />
        </Field>
      </div>

      <Field
        label="Biography"
        htmlFor="bio"
        hint={`${initial.bio.length}/600`}
        error={state.fieldErrors?.bio?.[0]}
      >
        <Textarea id="bio" name="bio" rows={4} maxLength={600} defaultValue={initial.bio} placeholder="A few lines about yourself and your connection to film." />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Location" htmlFor="location" hint="Optional" error={state.fieldErrors?.location?.[0]}>
          <Input id="location" name="location" defaultValue={initial.location} maxLength={100} placeholder="City, Country" />
        </Field>
        <Field label="Website" htmlFor="websiteUrl" hint="Optional · https://" error={state.fieldErrors?.websiteUrl?.[0]}>
          <Input id="websiteUrl" name="websiteUrl" type="url" inputMode="url" defaultValue={initial.websiteUrl} maxLength={2048} placeholder="https://your-site.com" />
        </Field>
      </div>

      <fieldset className="space-y-4 rounded-sm border border-border-subtle bg-surface/50 p-4">
        <legend className="px-1 text-[13px] font-medium text-foreground">Public social links</legend>
        <p className="text-xs leading-relaxed text-muted">Optional. Only https:// links are shown on your public profile.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["instagram", "Instagram"],
              ["x", "X"],
              ["letterboxd", "Letterboxd"],
              ["youtube", "YouTube"],
              ["tiktok", "TikTok"],
              ["vimeo", "Vimeo"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={label} htmlFor={`social_${key}`}>
              <Input
                id={`social_${key}`}
                name={`social_${key}`}
                type="url"
                inputMode="url"
                defaultValue={socials[key] ?? ""}
                maxLength={2048}
                placeholder="https://"
              />
            </Field>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-sm border border-border-subtle bg-surface/50 p-4">
        <legend className="px-1 text-[13px] font-medium text-foreground">Email notifications</legend>
        <div className="flex items-start gap-3">
          <Checkbox
            id="emailNotifications"
            name="emailNotifications"
            value="on"
            defaultChecked={initial.emailNotificationsEnabled}
            aria-describedby="email-notifications-hint"
            className="mt-0.5"
          />
          <div>
            <label htmlFor="emailNotifications" className="text-[13px] font-medium text-foreground">
              Email me about activity on Indie Society
            </label>
            <p id="email-notifications-hint" className="mt-1 text-xs leading-relaxed text-secondary">
              Submission received, moderation feedback, publication, revision decisions, report updates and
              role changes are sent to your account email. In-app notifications are always recorded. Security
              emails from Supabase Auth (verification, password reset) are separate and always sent.
            </p>
          </div>
        </div>
      </fieldset>

      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {pending ? "Saving…" : "Save profile"}
      </Button>
    </form>
  );
}

export function AvatarUploadForm({
  userId,
  currentAvatarUrl,
  displayName,
}: {
  userId: string;
  currentAvatarUrl: string | null;
  displayName: string;
}) {
  const [preview, setPreview] = useState<string | null>(currentAvatarUrl);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError("Choose an image first (JPEG, PNG or WebP, up to 5 MB).");
      return;
    }
    if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
      setError("Please choose a JPEG, PNG or WebP image. SVG files are not accepted.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setError("That image is larger than 5 MB. Please choose a smaller file.");
      return;
    }

    startTransition(async () => {
      try {
        const objectUrl = URL.createObjectURL(file);
        const loadOk = await new Promise<boolean>((resolve) => {
          const img = new window.Image();
          img.onload = () => resolve(img.width >= 64 && img.height >= 64);
          img.onerror = () => resolve(false);
          img.src = objectUrl;
        });
        if (!loadOk) {
          URL.revokeObjectURL(objectUrl);
          setError("That file could not be read as an image, or is too small (minimum 64 × 64 px).");
          return;
        }

        const supabase = createClient();
        const ext = IMAGE_EXTENSIONS[file.type as AllowedImageMime];
        const path = `${userId}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("avatars")
          .upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) {
          URL.revokeObjectURL(objectUrl);
          setError("We couldn't upload that image right now. Please try again.");
          return;
        }

        const verified = await verifyUploadedImageAction("avatars", path);
        if (!verified.ok) {
          URL.revokeObjectURL(objectUrl);
          setError(verified.error ?? "That file is not a valid image.");
          return;
        }

        const formData = new FormData();
        formData.set("avatarPath", path);
        const result = await updateAvatarAction(initialSettings, formData);
        if (result.error) {
          URL.revokeObjectURL(objectUrl);
          setError(result.error);
          return;
        }
        setPreview(objectUrl);
        setSuccess(result.success ?? "Profile photo updated.");
        if (fileRef.current) fileRef.current.value = "";
        router.refresh();
      } catch {
        setError("We couldn't upload that image right now. Please try again.");
      }
    });
  };

  const handleRemove = () => {
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const result = await removeAvatarAction();
      if (result.error) {
        setError(result.error);
        return;
      }
      setPreview(null);
      setSuccess(result.success ?? "Profile photo removed.");
      router.refresh();
    });
  };

  return (
    <form method="post" onSubmit={handleSubmit} className="space-y-4">
      {error ? <FormMessage message={error} /> : null}
      {success ? <FormMessage tone="success" message={success} /> : null}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        {preview ? (
          <Image
            src={preview}
            alt="Your current profile photo"
            width={88}
            height={88}
            unoptimized
            className="h-[88px] w-[88px] shrink-0 rounded-full border border-border object-cover"
          />
        ) : (
          <span className="flex h-[88px] w-[88px] shrink-0 items-center justify-center rounded-full border border-border bg-elevated font-display text-2xl text-secondary">
            {getInitials(displayName)}
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <label
              htmlFor="avatarFile"
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-sm border border-border bg-elevated px-3.5 text-[13px] font-medium text-foreground transition-colors hover:border-[#4A463D] hover:bg-elevated"
            >
              <Camera className="h-4 w-4" aria-hidden="true" /> Choose image
            </label>
            <input
              ref={fileRef}
              id="avatarFile"
              name="avatarFile"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
            />
            <p className="mt-2 text-xs leading-relaxed text-muted">
              JPEG, PNG or WebP, up to 5 MB. Square images work best. Your photo is public.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Upload photo
            </Button>
            {preview ? (
              <Button type="button" size="sm" variant="ghost" onClick={handleRemove} disabled={pending}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </form>
  );
}

export function ChangePasswordForm({ email }: { email: string }) {
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const sendReset = () => {
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const result = await requestPasswordResetAction({ email });
      if (result.error) setError(result.error);
      if (result.success) setSuccess(result.success);
    });
  };

  return (
    <div className="space-y-4">
      {error ? <FormMessage message={error} /> : null}
      {success ? <FormMessage tone="success" message={success} /> : null}
      <p className="text-sm leading-relaxed text-secondary">
        For your security, password changes use a secure email link. We&apos;ll send a reset link to{" "}
        <span className="text-foreground">{email}</span> (handled by Supabase Auth). Open it to choose a new
        password.
      </p>
      <Button type="button" variant="secondary" onClick={sendReset} disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {pending ? "Sending link…" : "Send password reset email"}
      </Button>
    </div>
  );
}

export function AccountMeta({ joinedAt }: { joinedAt: string }) {
  return <span className="text-xs text-muted">Joined {formatDate(joinedAt)}</span>;
}

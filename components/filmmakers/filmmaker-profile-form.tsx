"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form-controls";
import {
  deactivateFilmmakerProfileAction,
  saveFilmmakerProfileAction,
  type SettingsFormState,
} from "@/lib/actions/community";

export function FilmmakerProfileForm({
  mode,
  initial,
  displayName,
  websiteUrl,
}: {
  mode: "activate" | "edit";
  initial: {
    professionalName: string;
    biography: string;
    publicLocation: string;
    websiteUrl: string;
    imdbUrl?: string;
  };
  displayName: string;
  websiteUrl: string;
}) {
  const [state, setState] = useState<SettingsFormState>({});
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  useEffect(() => {
    if (state.success) router.refresh();
  }, [state.success, router]);

  // Submitted through a client handler (not <form action>) so React 19 does not
  // reset the filmmaker's entries when the server returns a validation error.
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await saveFilmmakerProfileAction(state, formData);
      setState(result);
    });
  };

  return (
    <form method="post" onSubmit={handleSubmit} className="space-y-5" noValidate>
      {state.error ? <FormMessage message={state.error} /> : null}
      {state.success ? <FormMessage tone="success" message={state.success} /> : null}

      <Field
        label="Professional or studio name"
        htmlFor="professionalName"
        hint="Shown as the heading on your filmmaker page"
        error={state.fieldErrors?.professionalName?.[0]}
      >
        <Input
          id="professionalName"
          name="professionalName"
          defaultValue={initial.professionalName || displayName}
          maxLength={100}
          required
          aria-invalid={Boolean(state.fieldErrors?.professionalName)}
        />
      </Field>

      <Field
        label="Biography"
        htmlFor="biography"
        hint="At least 20 characters"
        error={state.fieldErrors?.biography?.[0]}
      >
        <Textarea
          id="biography"
          name="biography"
          rows={6}
          maxLength={1500}
          defaultValue={initial.biography}
          required
          placeholder="Tell audiences about your approach, your influences and the work you make."
          aria-invalid={Boolean(state.fieldErrors?.biography)}
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Public location"
          htmlFor="publicLocation"
          hint="Optional"
          error={state.fieldErrors?.publicLocation?.[0]}
        >
          <Input
            id="publicLocation"
            name="publicLocation"
            defaultValue={initial.publicLocation}
            maxLength={100}
            placeholder="City, Country"
          />
        </Field>
        <Field
          label="Website"
          htmlFor="websiteUrl"
          hint="Optional · https://"
          error={state.fieldErrors?.websiteUrl?.[0]}
        >
          <Input
            id="websiteUrl"
            name="websiteUrl"
            type="url"
            inputMode="url"
            defaultValue={initial.websiteUrl || websiteUrl}
            maxLength={2048}
            placeholder="https://your-site.com"
          />
        </Field>
      </div>

      <Field
        label="IMDb profile"
        htmlFor="imdbUrl"
        hint="Optional · https://www.imdb.com/name/…"
        error={state.fieldErrors?.imdbUrl?.[0]}
      >
        <Input
          id="imdbUrl"
          name="imdbUrl"
          type="url"
          inputMode="url"
          defaultValue={initial.imdbUrl ?? ""}
          maxLength={2048}
          placeholder="https://www.imdb.com/name/nm0000000/"
          aria-invalid={Boolean(state.fieldErrors?.imdbUrl)}
        />
      </Field>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          {pending
            ? mode === "activate"
              ? "Activating…"
              : "Saving…"
            : mode === "activate"
              ? "Activate filmmaker profile"
              : "Save filmmaker profile"}
        </Button>
        {state.success ? (
          <Link
            href="/filmmakers"
            className="text-sm text-secondary underline-offset-4 hover:text-foreground hover:underline"
          >
            Browse filmmakers
          </Link>
        ) : null}
      </div>
    </form>
  );
}

export function DeactivateFilmmakerButton() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = () => {
    setError(null);
    startTransition(async () => {
      const result = await deactivateFilmmakerProfileAction();
      if (result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) {
          setOpen(next);
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          Deactivate filmmaker profile
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Deactivate your filmmaker profile?</DialogTitle>
          <DialogDescription>
            Your public filmmaker page will be removed and your account role returns to member. You cannot
            deactivate while you have films in review, approved or published. Drafts are kept.
          </DialogDescription>
        </DialogHeader>
        {error ? <FormMessage message={error} className="mb-4" /> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" variant="primary" onClick={run} disabled={pending}>
            {pending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Deactivating…
              </>
            ) : (
              "Deactivate profile"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

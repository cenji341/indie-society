"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { Field, Input, Textarea } from "@/components/ui/form-controls";
import {
  removeWebsiteOnlyExceptionAction,
  setWebsiteOnlyExceptionAction,
  type WebsiteOnlyActionState,
} from "@/lib/actions/website-only";

function useActionSubmission(action: (prev: WebsiteOnlyActionState, formData: FormData) => Promise<WebsiteOnlyActionState>) {
  const router = useRouter();
  const [state, setState] = useState<WebsiteOnlyActionState>({});
  const [pending, startTransition] = useTransition();
  const submit = (formData: FormData) => {
    setState({});
    startTransition(async () => {
      const result = await action({}, formData);
      setState(result ?? {});
      if (result?.success) router.refresh();
    });
  };
  return { state, pending, submit };
}

function Feedback({ state }: { state: WebsiteOnlyActionState }) {
  if (state.error) return <Alert tone="error" className="mt-3 text-xs">{state.error}</Alert>;
  if (state.success) return <Alert tone="success" className="mt-3 text-xs">{state.success}</Alert>;
  return null;
}

export function WebsiteOnlyExceptionForm({
  workType,
  targetId,
  initial,
}: {
  workType: "film" | "series";
  targetId: string;
  initial?: {
    internalNote: string;
    permissionReference: string | null;
    websitePermissionDetails: string;
  } | null;
}) {
  const { state, pending, submit } = useActionSubmission(setWebsiteOnlyExceptionAction);
  const prefix = `website-only-${workType}-${targetId}`;
  return (
    <form
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
      className="space-y-3"
    >
      <input type="hidden" name="workType" value={workType} />
      <input type="hidden" name="targetId" value={targetId} />
      <Field
        label="Internal admin note (required)"
        htmlFor={`${prefix}-internal-note`}
        hint="Private to staff — never shown publicly or to filmmakers"
        error={state.fieldErrors?.internalNote?.[0]}
      >
        <Textarea
          id={`${prefix}-internal-note`}
          name="internalNote"
          rows={3}
          maxLength={2000}
          required
          defaultValue={initial?.internalNote ?? ""}
          placeholder="Explain why this work is website-only, who confirmed it, and any follow-up."
        />
      </Field>
      <Field
        label="Permission / conversation reference (optional)"
        htmlFor={`${prefix}-reference`}
        hint="Email subject, message/conversation reference, document ID, etc."
        error={state.fieldErrors?.permissionReference?.[0]}
      >
        <Input
          id={`${prefix}-reference`}
          name="permissionReference"
          maxLength={1000}
          defaultValue={initial?.permissionReference ?? ""}
        />
      </Field>
      <label className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-border-subtle bg-surface/60 p-3 text-xs leading-relaxed text-secondary">
        <input
          type="checkbox"
          name="websitePermissionDocumented"
          required
          defaultChecked={Boolean(initial)}
          className="mt-0.5 h-4 w-4 accent-[#D4AF37]"
        />
        <span>
          I confirm that the creator&apos;s permission to feature this work on the Indie Society website using its
          existing external video source is documented and recorded below.
        </span>
      </label>
      {state.fieldErrors?.websitePermissionDocumented?.[0] ? (
        <p role="alert" className="text-xs text-accent-hover">
          {state.fieldErrors.websitePermissionDocumented[0]}
        </p>
      ) : null}
      <Field
        label="Website-permission documentation (required)"
        htmlFor={`${prefix}-details`}
        hint="Record the specific website-feature permission evidence (who granted it, scope, date, and where it is documented)."
        error={state.fieldErrors?.websitePermissionDetails?.[0]}
      >
        <Textarea
          id={`${prefix}-details`}
          name="websitePermissionDetails"
          rows={3}
          maxLength={4000}
          required
          defaultValue={initial?.websitePermissionDetails ?? ""}
          placeholder="e.g. Creator confirmed by email on 2026-12-26 that Indie Society may feature the film on its website using the existing Vimeo embed; permission saved in ops mailbox."
        />
      </Field>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {initial ? "Update website-only exception" : "Set website-only exception"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function WebsiteOnlyRemoveForm({
  workType,
  targetId,
}: {
  workType: "film" | "series";
  targetId: string;
}) {
  const { state, pending, submit } = useActionSubmission(removeWebsiteOnlyExceptionAction);
  const inputId = `website-only-remove-reason-${workType}-${targetId}`;
  return (
    <form
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
      className="space-y-3 rounded-sm border border-border-subtle bg-surface/40 p-4"
    >
      <input type="hidden" name="workType" value={workType} />
      <input type="hidden" name="targetId" value={targetId} />
      <p className="text-xs leading-relaxed text-secondary">
        Removing the exception returns this work to <strong className="font-medium text-foreground">Standard</strong>.
        Existing YouTube upload records, publication history and any currently published official embed are not changed
        automatically.
      </p>
      <Field
        label="Removal note (optional)"
        htmlFor={inputId}
        hint="Recorded in the audit log"
        error={state.fieldErrors?.reason?.[0]}
      >
        <Input id={inputId} name="reason" maxLength={4000} placeholder="Why is this work Standard again?" />
      </Field>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        Remove exception (return to Standard)
      </Button>
      <Feedback state={state} />
    </form>
  );
}

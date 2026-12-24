"use client";

import { useState, useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, NativeSelect, Textarea } from "@/components/ui/form-controls";
import {
  requestAccountDeletionAction,
  resolveAccountDeletionAction,
  updateFeedbackAction,
  type AccountDeletionFormState,
  type AdminActionState,
} from "@/lib/actions/engagement";
import {
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_LABELS,
  type FeedbackStatus,
} from "@/lib/validation/engagement";
import type { AccountDeletionRequestRow } from "@/types/domain";

export function FeedbackUpdateForm({
  feedbackId,
  currentStatus,
  currentNotes,
}: {
  feedbackId: string;
  currentStatus: FeedbackStatus;
  currentNotes: string | null;
}) {
  const [state, setState] = useState<AdminActionState>({});
  const [pending, startTransition] = useTransition();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      setState(await updateFeedbackAction(state, formData));
    });
  };

  return (
    <form method="post" onSubmit={handleSubmit} className="mt-5 space-y-4 rounded-sm border border-border-subtle bg-surface/50 p-4">
      <input type="hidden" name="feedbackId" value={feedbackId} />
      {state.error ? <FormMessage message={state.error} /> : null}
      {state.success ? <FormMessage tone="success" message={state.success} /> : null}
      <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
        <Field label="Status" htmlFor={`feedback-status-${feedbackId}`} error={state.fieldErrors?.status?.[0]}>
          <NativeSelect id={`feedback-status-${feedbackId}`} name="status" defaultValue={currentStatus}>
            {FEEDBACK_STATUSES.map((status) => (
              <option key={status} value={status}>
                {FEEDBACK_STATUS_LABELS[status]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Internal notes" htmlFor={`feedback-notes-${feedbackId}`} error={state.fieldErrors?.resolutionNotes?.[0]}>
          <Textarea
            id={`feedback-notes-${feedbackId}`}
            name="resolutionNotes"
            rows={2}
            maxLength={4000}
            defaultValue={currentNotes ?? ""}
            placeholder="What was found or done? Staff-only."
          />
        </Field>
      </div>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
        {pending ? "Saving…" : "Update feedback"}
      </Button>
    </form>
  );
}

export function DeletionRequestForm({ requestId }: { requestId: string }) {
  const [state, setState] = useState<AdminActionState>({});
  const [pending, startTransition] = useTransition();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      setState(await resolveAccountDeletionAction(state, formData));
    });
  };

  return (
    <form method="post" onSubmit={handleSubmit} className="mt-3 space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      {state.error ? <FormMessage message={state.error} /> : null}
      {state.success ? <FormMessage tone="success" message={state.success} /> : null}
      <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
        <Field label="Resolution" htmlFor={`deletion-status-${requestId}`}>
          <NativeSelect id={`deletion-status-${requestId}`} name="status" defaultValue="completed">
            <option value="completed">Completed</option>
            <option value="declined">Declined</option>
          </NativeSelect>
        </Field>
        <Field label="Staff notes" htmlFor={`deletion-notes-${requestId}`}>
          <Textarea
            id={`deletion-notes-${requestId}`}
            name="notes"
            rows={2}
            maxLength={2000}
            placeholder="Identity verification and actions taken (staff-only, audited)."
          />
        </Field>
      </div>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
        {pending ? "Saving…" : "Record resolution"}
      </Button>
    </form>
  );
}

export function AccountDeletionRequestForm({
  existingRequest,
}: {
  existingRequest: AccountDeletionRequestRow | null;
}) {
  const [state, setState] = useState<AccountDeletionFormState>({});
  const [pending, startTransition] = useTransition();

  const pendingRequest = existingRequest?.status === "pending";
  const declinedAt = existingRequest?.status === "declined" ? existingRequest : null;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      setState(await requestAccountDeletionAction(state, formData));
    });
  };

  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm leading-relaxed text-secondary">
        You can request deletion of your account and associated personal data here. Staff will verify your
        identity first, then remove your account, profile, drafts, unused uploads, watchlist, viewing
        progress and notifications. Moderation, audit and licensing records may be retained where needed to
        protect the community or document rights; any published film is unpublished before account removal so
        attribution and moderation history are not silently destroyed. This is a request workflow, not
        instant self-service deletion.
      </p>

      {state.error ? <FormMessage message={state.error} /> : null}
      {state.success ? <FormMessage tone="success" message={state.success} /> : null}

      {existingRequest && !state.success ? (
        <div className="rounded-sm border border-border-subtle bg-surface/60 p-4 text-sm">
          <p className="font-medium text-foreground">
            Latest request:{" "}
            {existingRequest.status === "pending"
              ? "Pending review"
              : existingRequest.status === "completed"
                ? "Completed"
                : "Declined"}
          </p>
          <p className="mt-1 text-xs text-muted">
            Submitted {new Date(existingRequest.created_at).toLocaleDateString()}
            {existingRequest.resolution_notes ? ` · Note: ${existingRequest.resolution_notes}` : ""}
          </p>
        </div>
      ) : null}

      {pendingRequest ? (
        <p className="text-sm text-secondary">
          Your deletion request is pending staff review. You can keep using your account until it is processed.
        </p>
      ) : (
        <form method="post" onSubmit={handleSubmit} className="space-y-4">
          <Field
            label={declinedAt ? "New deletion request (optional reason)" : "Reason (optional)"}
            htmlFor="deletion-reason"
            error={state.fieldErrors?.reason?.[0]}
          >
            <Textarea
              id="deletion-reason"
              name="reason"
              rows={3}
              maxLength={1000}
              placeholder="Anything you want staff to know before closing your account."
            />
          </Field>
          <label className="flex items-start gap-2.5 text-sm text-secondary">
            <input
              type="checkbox"
              name="confirm"
              value="on"
              required
              className="mt-0.5 h-4 w-4 rounded-xs border border-border bg-surface accent-[#D4AF37]"
            />
            <span>I understand this records a deletion request and staff will verify my identity before removing data.</span>
          </label>
          {state.fieldErrors?.confirm?.[0] ? (
            <p role="alert" className="text-xs text-accent-hover">
              {state.fieldErrors.confirm[0]}
            </p>
          ) : null}
          <Button type="submit" variant="secondary" size="sm" disabled={pending}>
            {pending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {pending ? "Submitting…" : "Request account deletion"}
          </Button>
        </form>
      )}
    </div>
  );
}

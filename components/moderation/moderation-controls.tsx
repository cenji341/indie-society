"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FormMessage, Input, NativeSelect, Textarea } from "@/components/ui/form-controls";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  changeUserRoleAction,
  moderateFilmAction,
  reviewRevisionAction,
  setFeaturedFilmAction,
  setPublicationAction,
  setSpotlightAction,
  updateReportAction,
  type ModerationFormState,
} from "@/lib/actions/moderation";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/permissions/roles";
import { REPORT_STATUSES, REPORT_STATUS_LABELS, type ReportStatus } from "@/lib/validation/community";
import { cn } from "@/lib/utils/cn";

const initialState: ModerationFormState = {};

/* -------------------------------------------------------------------------- */
/* Moderation decision                                                        */
/* -------------------------------------------------------------------------- */

const DECISIONS: Array<{ value: "approved" | "changes_requested" | "rejected"; label: string; description: string }> = [
  { value: "approved", label: "Approve", description: "Clears the film for publication. It stays unpublished until you publish it." },
  { value: "changes_requested", label: "Request changes", description: "Sends the film back to the filmmaker with feedback so they can edit and resubmit." },
  { value: "rejected", label: "Reject", description: "Closes the submission as not accepted. Feedback is required." },
];

export function ModerationDecisionForm({ filmId }: { filmId: string }) {
  const [state, formAction] = useActionState(moderateFilmAction, initialState);
  const [decision, setDecision] = useState<"" | "approved" | "changes_requested" | "rejected">("");
  const router = useRouter();

  useEffect(() => {
    if (state.success) router.refresh();
  }, [state.success, router]);

  return (
    <form action={formAction} className="space-y-5">
      {state.error ? <FormMessage message={state.error} /> : null}
      {state.success ? <FormMessage tone="success" message={state.success} /> : null}
      <input type="hidden" name="filmId" value={filmId} />

      <fieldset className="space-y-2.5">
        <legend className="text-[13px] font-medium text-foreground">Decision</legend>
        {DECISIONS.map((item) => (
          <label
            key={item.value}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-sm border p-3.5 transition-colors",
              decision === item.value ? "border-accent/60 bg-accent/5" : "border-border-subtle bg-surface/50 hover:border-border",
            )}
          >
            <input
              type="radio"
              name="decision"
              value={item.value}
              checked={decision === item.value}
              onChange={() => setDecision(item.value)}
              className="mt-1 h-4 w-4 accent-[#c4423b]"
              required
            />
            <span>
              <span className="block text-sm font-medium text-foreground">{item.label}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-secondary">{item.description}</span>
            </span>
          </label>
        ))}
        {state.fieldErrors?.decision?.[0] ? (
          <p role="alert" className="text-xs text-accent-hover">{state.fieldErrors.decision[0]}</p>
        ) : null}
      </fieldset>

      <Field
        label="Feedback for the filmmaker"
        htmlFor="filmmakerFeedback"
        hint={decision === "approved" ? "Optional" : "Required for changes / rejection"}
        error={state.fieldErrors?.filmmakerFeedback?.[0]}
      >
        <Textarea
          id="filmmakerFeedback"
          name="filmmakerFeedback"
          rows={4}
          maxLength={4000}
          placeholder="Explain your decision clearly and respectfully. This is visible to the filmmaker."
          aria-invalid={Boolean(state.fieldErrors?.filmmakerFeedback)}
        />
      </Field>

      <Field
        label="Private moderation notes"
        htmlFor="privateNotes"
        hint="Staff only — never shown to filmmakers"
        error={state.fieldErrors?.privateNotes?.[0]}
      >
        <Textarea
          id="privateNotes"
          name="privateNotes"
          rows={3}
          maxLength={4000}
          placeholder="Internal notes: checks performed, concerns to watch, rights questions…"
        />
      </Field>

      <Field label="Audit reason" htmlFor="reason" hint="Optional · recorded in the audit log">
        <Input id="reason" name="reason" maxLength={500} placeholder="Short reason for the audit trail" />
      </Field>

      <SubmitButton pendingLabel="Saving decision…">Record decision</SubmitButton>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Publish / unpublish                                                        */
/* -------------------------------------------------------------------------- */

export function PublicationControls({
  filmId,
  title,
  moderationStatus,
  publicationStatus,
  size = "sm",
}: {
  filmId: string;
  title: string;
  moderationStatus: string;
  publicationStatus: string;
  size?: "sm" | "md";
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const router = useRouter();

  if (moderationStatus !== "approved") return null;

  const run = (publish: boolean) => {
    setMessage(null);
    startTransition(async () => {
      const result = await setPublicationAction(filmId, publish);
      if (!result.ok) {
        setMessage({ tone: "error", text: result.message ?? "Something went wrong. Please try again." });
        return;
      }
      setConfirmOpen(false);
      setMessage({ tone: "success", text: result.message ?? (publish ? "Film published." : "Film unpublished.") });
      router.refresh();
    });
  };

  const published = publicationStatus === "published";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {published ? (
          <Dialog open={confirmOpen} onOpenChange={(next) => !pending && setConfirmOpen(next)}>
            <DialogTrigger asChild>
              <Button variant="secondary" size={size} disabled={pending}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <EyeOff className="h-4 w-4" aria-hidden="true" />}
                Unpublish
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Unpublish “{title}”?</DialogTitle>
                <DialogDescription>
                  The film will immediately disappear from the public catalogue, search, genre pages and
                  sitemap, and its public artwork copies will be removed. The record, review history and
                  private uploads are kept, and it can be published again later. Any featured placement is
                  cleared.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="ghost" onClick={() => setConfirmOpen(false)} disabled={pending}>
                  Cancel
                </Button>
                <Button type="button" onClick={() => run(false)} disabled={pending}>
                  {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                  Unpublish film
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        ) : (
          <Button type="button" size={size} onClick={() => run(true)} disabled={pending}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            Publish
          </Button>
        )}
      </div>
      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} className={cn("text-xs leading-relaxed", message.tone === "error" ? "text-accent-hover" : "text-success")}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Featured placement (admins)                                                */
/* -------------------------------------------------------------------------- */

export function FeaturedControls({
  filmId,
  isFeatured,
  featuredOrder,
  published,
}: {
  filmId: string;
  isFeatured: boolean;
  featuredOrder: number | null;
  published: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [featured, setFeatured] = useState(isFeatured);
  const [order, setOrder] = useState(featuredOrder === null ? "" : String(featuredOrder));
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const router = useRouter();

  const save = () => {
    setMessage(null);
    let parsedOrder: number | null = null;
    if (featured && order.trim() !== "") {
      const n = Number(order);
      if (!Number.isInteger(n) || n < 0 || n > 10000) {
        setMessage({ tone: "error", text: "Featured order must be a whole number between 0 and 10000." });
        return;
      }
      parsedOrder = n;
    }
    startTransition(async () => {
      const result = await setFeaturedFilmAction(filmId, featured, featured ? parsedOrder : null);
      if (!result.ok) {
        setMessage({ tone: "error", text: result.message ?? "Unable to update featured placement." });
        return;
      }
      setMessage({ tone: "success", text: result.message ?? "Featured placement updated." });
      router.refresh();
    });
  };

  if (!published) {
    return <p className="text-xs text-muted">Publish the film to make it eligible for featured placement.</p>;
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-foreground">
          <Checkbox checked={featured} onCheckedChange={(checked) => setFeatured(checked === true)} disabled={pending} />
          <Star className={cn("h-3.5 w-3.5", featured ? "fill-accent text-accent" : "text-muted")} aria-hidden="true" />
          Featured
        </label>
        <div className="w-[110px]">
          <label htmlFor={`featured-order-${filmId}`} className="sr-only">
            Featured order
          </label>
          <Input
            id={`featured-order-${filmId}`}
            type="number"
            min={0}
            max={10000}
            value={order}
            onChange={(event) => setOrder(event.target.value)}
            disabled={!featured || pending}
            placeholder="Order"
            className="h-8 text-xs"
          />
        </div>
        <Button type="button" size="sm" variant="secondary" onClick={save} disabled={pending}>
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
          Save placement
        </Button>
      </div>
      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} className={cn("text-xs", message.tone === "error" ? "text-accent-hover" : "text-success")}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Revision review                                                            */
/* -------------------------------------------------------------------------- */

export function RevisionReviewForm({ revisionId }: { revisionId: string }) {
  const [state, formAction] = useActionState(reviewRevisionAction, initialState);
  const [decision, setDecision] = useState<"" | "approved" | "rejected">("");
  const router = useRouter();

  useEffect(() => {
    if (state.success) router.refresh();
  }, [state.success, router]);

  return (
    <form action={formAction} className="mt-4 space-y-4 border-t border-border-subtle pt-4">
      {state.error ? <FormMessage message={state.error} /> : null}
      {state.success ? <FormMessage tone="success" message={state.success} /> : null}
      <input type="hidden" name="revisionId" value={revisionId} />
      <fieldset className="flex flex-wrap gap-3">
        <legend className="mb-2 w-full text-[13px] font-medium text-foreground">Revision decision</legend>
        <label className={cn("flex cursor-pointer items-center gap-2 rounded-sm border px-3 py-2 text-sm", decision === "approved" ? "border-success/60 bg-success/10 text-foreground" : "border-border text-secondary")}>
          <input type="radio" name="decision" value="approved" checked={decision === "approved"} onChange={() => setDecision("approved")} className="accent-[#c4423b]" required />
          Approve &amp; apply changes
        </label>
        <label className={cn("flex cursor-pointer items-center gap-2 rounded-sm border px-3 py-2 text-sm", decision === "rejected" ? "border-accent/60 bg-accent/10 text-foreground" : "border-border text-secondary")}>
          <input type="radio" name="decision" value="rejected" checked={decision === "rejected"} onChange={() => setDecision("rejected")} className="accent-[#c4423b]" required />
          Reject proposal
        </label>
      </fieldset>
      {state.fieldErrors?.decision?.[0] ? <p role="alert" className="text-xs text-accent-hover">{state.fieldErrors.decision[0]}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Feedback for the filmmaker" htmlFor={`rev-feedback-${revisionId}`} hint={decision === "rejected" ? "Required" : "Optional"} error={state.fieldErrors?.feedback?.[0]}>
          <Textarea id={`rev-feedback-${revisionId}`} name="feedback" rows={3} maxLength={4000} placeholder="What should the filmmaker know about this decision?" />
        </Field>
        <Field label="Private notes" htmlFor={`rev-notes-${revisionId}`} hint="Staff only" error={state.fieldErrors?.privateNotes?.[0]}>
          <Textarea id={`rev-notes-${revisionId}`} name="privateNotes" rows={3} maxLength={4000} placeholder="Internal review notes" />
        </Field>
      </div>
      <SubmitButton size="sm" pendingLabel="Saving…">Record revision decision</SubmitButton>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Reports                                                                    */
/* -------------------------------------------------------------------------- */

export function ReportUpdateForm({
  reportId,
  currentStatus,
  currentNotes,
}: {
  reportId: string;
  currentStatus: ReportStatus;
  currentNotes: string | null;
}) {
  const [state, formAction] = useActionState(updateReportAction, initialState);
  return (
    <form action={formAction} className="mt-4 space-y-3 border-t border-border-subtle pt-4">
      {state.error ? <FormMessage message={state.error} /> : null}
      {state.success ? <FormMessage tone="success" message={state.success} /> : null}
      <input type="hidden" name="reportId" value={reportId} />
      <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
        <div className="space-y-1.5">
          <label htmlFor={`report-status-${reportId}`} className="text-xs font-medium text-foreground">Status</label>
          <NativeSelect id={`report-status-${reportId}`} name="status" defaultValue={currentStatus} className="h-9 text-sm">
            {REPORT_STATUSES.map((status) => (
              <option key={status} value={status}>{REPORT_STATUS_LABELS[status]}</option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`report-notes-${reportId}`} className="text-xs font-medium text-foreground">
            Resolution notes <span className="font-normal text-muted">(required when resolving or dismissing)</span>
          </label>
          <Textarea id={`report-notes-${reportId}`} name="resolutionNotes" rows={2} maxLength={4000} defaultValue={currentNotes ?? ""} className="min-h-[66px] text-sm" />
        </div>
      </div>
      {state.fieldErrors?.resolutionNotes?.[0] ? <p role="alert" className="text-xs text-accent-hover">{state.fieldErrors.resolutionNotes[0]}</p> : null}
      <SubmitButton size="sm" variant="secondary" pendingLabel="Updating…">Update report</SubmitButton>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* User roles & homepage spotlight (admins)                                   */
/* -------------------------------------------------------------------------- */

export function RoleChangeForm({
  userId,
  currentRole,
  username,
  disabled,
}: {
  userId: string;
  currentRole: Role;
  username: string;
  disabled?: boolean;
}) {
  const [state, formAction] = useActionState(changeUserRoleAction, initialState);
  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="userId" value={userId} />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`role-${userId}`} className="sr-only">
          Role for {username}
        </label>
        <NativeSelect id={`role-${userId}`} name="role" defaultValue={currentRole} disabled={disabled} className="h-9 w-[150px] text-sm">
          {ROLES.map((role) => (
            <option key={role} value={role}>{ROLE_LABELS[role]}</option>
          ))}
        </NativeSelect>
        <SubmitButton size="sm" variant="secondary" disabled={disabled} pendingLabel="Saving…">
          Update role
        </SubmitButton>
      </div>
      {state.error ? <p role="alert" className="text-xs text-accent-hover">{state.error}</p> : null}
      {state.success ? <p role="status" className="text-xs text-success">{state.success}</p> : null}
    </form>
  );
}

export function SpotlightForm({
  filmmakers,
  currentUserId,
}: {
  filmmakers: Array<{ user_id: string; username: string; professional_name: string }>;
  currentUserId: string;
}) {
  const [state, formAction] = useActionState(setSpotlightAction, initialState);
  return (
    <form action={formAction} className="space-y-3">
      {state.error ? <FormMessage message={state.error} /> : null}
      {state.success ? <FormMessage tone="success" message={state.success} /> : null}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1 space-y-1.5">
          <label htmlFor="spotlight-user" className="text-xs font-medium text-foreground">
            Spotlight filmmaker
          </label>
          <NativeSelect id="spotlight-user" name="userId" defaultValue={currentUserId} className="h-10">
            <option value="">No spotlight (show the filmmaker invitation)</option>
            {filmmakers.map((filmmaker) => (
              <option key={filmmaker.user_id} value={filmmaker.user_id}>
                {filmmaker.professional_name} (@{filmmaker.username})
              </option>
            ))}
          </NativeSelect>
        </div>
        <SubmitButton variant="secondary" pendingLabel="Saving…">Save spotlight</SubmitButton>
      </div>
    </form>
  );
}

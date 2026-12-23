"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FormMessage, NativeSelect, Textarea } from "@/components/ui/form-controls";
import { SubmitButton } from "@/components/shared/submit-button";
import { submitReportAction, type ReportFormState } from "@/lib/actions/community";
import { REPORT_REASONS, REPORT_REASON_LABELS } from "@/lib/validation/community";

const initialState: ReportFormState = {};

export function ReportDialog({
  targetType,
  targetId,
  targetLabel,
  isAuthenticated,
  loginHref,
}: {
  targetType: "film" | "filmmaker";
  targetId: string;
  targetLabel: string;
  isAuthenticated: boolean;
  loginHref: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(submitReportAction, initialState);

  if (!isAuthenticated) {
    return (
      <Button asChild variant="ghost" size="sm">
        <Link href={loginHref}>
          <Flag className="h-3.5 w-3.5" aria-hidden="true" /> Report
        </Link>
      </Button>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <Flag className="h-3.5 w-3.5" aria-hidden="true" /> Report
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report this {targetType === "film" ? "film" : "profile"}</DialogTitle>
          <DialogDescription>
            Reports are private and go only to Indie Society moderators. Submitting a report does not
            automatically remove content — a moderator will review it.
          </DialogDescription>
        </DialogHeader>

        {state.success ? (
          <div className="space-y-4">
            <FormMessage tone="success" message={state.success} />
            <Button type="button" variant="secondary" className="w-full" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        ) : (
          <form action={formAction} className="space-y-4">
            {state.error ? <FormMessage message={state.error} /> : null}
            <input type="hidden" name="targetType" value={targetType} />
            <input type="hidden" name="targetId" value={targetId} />
            <p className="text-sm text-secondary">
              Reporting: <span className="text-foreground">{targetLabel}</span>
            </p>

            <Field label="Reason" htmlFor="report-reason" error={state.fieldErrors?.reason?.[0]}>
              <NativeSelect id="report-reason" name="reason" defaultValue="" required>
                <option value="" disabled>
                  Choose a reason
                </option>
                {REPORT_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {REPORT_REASON_LABELS[reason]}
                  </option>
                ))}
              </NativeSelect>
            </Field>

            <Field
              label="Details"
              htmlFor="report-details"
              hint="Required for “Other”"
              error={state.fieldErrors?.details?.[0]}
            >
              <Textarea
                id="report-details"
                name="details"
                rows={4}
                maxLength={2000}
                placeholder="Share any context that helps a moderator understand the issue."
              />
            </Field>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton pendingLabel="Sending…">Send report</SubmitButton>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

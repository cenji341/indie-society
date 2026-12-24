"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Flag, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FormMessage, NativeSelect, Textarea } from "@/components/ui/form-controls";
import { submitReportAction, type ReportFormState } from "@/lib/actions/community";
import { REPORT_REASONS, REPORT_REASON_LABELS } from "@/lib/validation/community";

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
  const [state, setState] = useState<ReportFormState>({});
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  if (!isAuthenticated) {
    return (
      <Button asChild variant="ghost" size="sm">
        <Link href={loginHref}>
          <Flag className="h-3.5 w-3.5" aria-hidden="true" /> Report
        </Link>
      </Button>
    );
  }

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setState({});
      setReason("");
    }
  };

  // Client-handled submission: the form data is read from the form event, so
  // React does not wipe the reporter's text when validation feedback is shown.
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await submitReportAction(state, formData);
      setState(result);
    });
  };

  const needsDetails = reason === "other" || reason === "ai_generated_visuals";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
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
            automatically remove content — a human moderator will review it. Suspected primarily or substantially
            AI-generated visuals, or a misleading AI-use disclosure, can be reported here too; automated
            detection scores are never used to automatically reject or remove a film.
          </DialogDescription>
        </DialogHeader>

        {state.success ? (
          <div className="space-y-4">
            <FormMessage tone="success" message={state.success} />
            <Button type="button" variant="secondary" className="w-full" onClick={() => handleOpenChange(false)}>
              Close
            </Button>
          </div>
        ) : (
          <form method="post" onSubmit={handleSubmit} className="space-y-4">
            {state.error ? <FormMessage message={state.error} /> : null}
            <input type="hidden" name="targetType" value={targetType} />
            <input type="hidden" name="targetId" value={targetId} />
            <p className="text-sm text-secondary">
              Reporting: <span className="text-foreground">{targetLabel}</span>
            </p>

            <Field label="Reason" htmlFor="report-reason" error={state.fieldErrors?.reason?.[0]}>
              <NativeSelect
                id="report-reason"
                name="reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
              >
                <option value="" disabled>
                  Choose a reason
                </option>
                {REPORT_REASONS.map((item) => (
                  <option key={item} value={item}>
                    {REPORT_REASON_LABELS[item]}
                  </option>
                ))}
              </NativeSelect>
            </Field>

            <Field
              label="Details"
              htmlFor="report-details"
              hint={needsDetails ? "Required for this reason" : "Optional"}
              error={state.fieldErrors?.details?.[0]}
            >
              <Textarea
                id="report-details"
                name="details"
                rows={4}
                maxLength={2000}
                placeholder={
                  reason === "ai_generated_visuals"
                    ? "Describe why the visuals appear primarily or substantially AI-generated, or how the AI-use disclosure seems misleading. A moderator will review your report by hand."
                    : "Share any context that helps a moderator understand the issue."
                }
              />
            </Field>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                {pending ? "Sending…" : "Send report"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

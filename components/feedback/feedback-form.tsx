"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, NativeSelect, Textarea } from "@/components/ui/form-controls";
import { submitFeedbackAction, type FeedbackFormState } from "@/lib/actions/engagement";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
  MAX_FEEDBACK_MESSAGE,
  MAX_FEEDBACK_SUBJECT,
  type FeedbackCategory,
} from "@/lib/validation/engagement";

export function FeedbackForm({
  defaultCategory = "bug",
  pagePath = "",
  filmId = "",
  filmTitle = "",
  hideSubject = false,
}: {
  defaultCategory?: FeedbackCategory;
  pagePath?: string;
  filmId?: string;
  filmTitle?: string;
  hideSubject?: boolean;
}) {
  const [state, setState] = useState<FeedbackFormState>({});
  const [pending, startTransition] = useTransition();
  const [category, setCategory] = useState<FeedbackCategory>(defaultCategory);
  const [sent, setSent] = useState(false);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await submitFeedbackAction(state, formData);
      setState(result);
      if (result.success) setSent(true);
    });
  };

  if (sent && state.success) {
    return (
      <div className="rounded-md border border-success/40 bg-success/10 p-5" role="status">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
          <div>
            <p className="font-medium text-foreground">Message received</p>
            <p className="mt-1 text-sm leading-relaxed text-secondary">{state.success}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-4"
              onClick={() => {
                setSent(false);
                setState({});
              }}
            >
              Send another message
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={handleSubmit} className="space-y-4" noValidate>
      {state.error ? <FormMessage message={state.error} /> : null}
      {filmId ? (
        <div className="rounded-sm border border-border-subtle bg-surface/60 px-3.5 py-2.5 text-xs text-secondary">
          About the film: <span className="text-foreground">{filmTitle || "Selected film"}</span>
          <input type="hidden" name="filmId" value={filmId} />
        </div>
      ) : null}
      <input type="hidden" name="pagePath" value={pagePath} />
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
        defaultValue=""
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Topic" htmlFor="feedback-category" error={state.fieldErrors?.category?.[0]}>
          <NativeSelect
            id="feedback-category"
            name="category"
            value={category}
            onChange={(event) => setCategory(event.target.value as FeedbackCategory)}
            required
          >
            {FEEDBACK_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {FEEDBACK_CATEGORY_LABELS[item]}
              </option>
            ))}
          </NativeSelect>
        </Field>

        {!hideSubject ? (
          <Field label="Subject" htmlFor="feedback-subject" error={state.fieldErrors?.subject?.[0]}>
            <Input
              id="feedback-subject"
              name="subject"
              maxLength={MAX_FEEDBACK_SUBJECT}
              required
              placeholder="A short summary"
              aria-invalid={Boolean(state.fieldErrors?.subject?.[0])}
            />
          </Field>
        ) : (
          <input type="hidden" name="subject" value="Playback problem report" />
        )}
      </div>

      <Field
        label="Details"
        htmlFor="feedback-message"
        hint={
          category === "copyright" || category === "attribution" || category === "unauthorized_upload"
            ? "Include links to the film/profile and the material concerned."
            : "Tell us what happened, what you expected and any steps to reproduce."
        }
        error={state.fieldErrors?.message?.[0]}
      >
        <Textarea
          id="feedback-message"
          name="message"
          rows={6}
          maxLength={MAX_FEEDBACK_MESSAGE}
          required
          placeholder={
            category === "copyright"
              ? "Describe the copyrighted work, the content on Indie Society you believe infringes it, and your relationship to the work."
              : "Share the details here."
          }
          aria-invalid={Boolean(state.fieldErrors?.message?.[0])}
        />
      </Field>

      <Field
        label="Reply email (optional)"
        htmlFor="feedback-email"
        hint="Only needed if you want a reply. Never shown publicly."
        error={state.fieldErrors?.replyEmail?.[0]}
      >
        <Input
          id="feedback-email"
          name="replyEmail"
          type="email"
          maxLength={254}
          autoComplete="email"
          placeholder="you@example.com"
          aria-invalid={Boolean(state.fieldErrors?.replyEmail?.[0])}
        />
      </Field>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-muted">
          Messages go privately to Indie Society staff. We do not store your IP address with your message.
        </p>
        <Button type="submit" disabled={pending}>
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4" aria-hidden="true" />
          )}
          {pending ? "Sending…" : "Send message"}
        </Button>
      </div>
    </form>
  );
}

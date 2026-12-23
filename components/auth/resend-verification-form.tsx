"use client";

import { useActionState } from "react";
import { resendVerificationAction, type AuthFormState } from "@/lib/actions/auth";
import { FormMessage } from "@/components/ui/form-controls";
import { SubmitButton } from "@/components/shared/submit-button";

const initialState: AuthFormState = {};

export function ResendVerificationForm({ email }: { email: string }) {
  const [state, formAction] = useActionState(resendVerificationAction, initialState);
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="email" value={email} />
      {state.error ? <FormMessage message={state.error} /> : null}
      {state.success ? <FormMessage tone="success" message={state.success} /> : null}
      <SubmitButton variant="outline" className="w-full" pendingLabel="Sending…">
        Resend verification email
      </SubmitButton>
    </form>
  );
}

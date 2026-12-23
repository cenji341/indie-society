"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signUpAction, type AuthFormState } from "@/lib/actions/auth";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FormMessage, Input } from "@/components/ui/form-controls";
import { SubmitButton } from "@/components/shared/submit-button";

const initialState: AuthFormState = {};

export function SignupForm() {
  const [state, formAction] = useActionState(signUpAction, initialState);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.error ? <FormMessage message={state.error} /> : null}

      <Field label="Display name" htmlFor="displayName" error={state.fieldErrors?.displayName?.[0]}>
        <Input
          id="displayName"
          name="displayName"
          autoComplete="name"
          required
          maxLength={80}
          placeholder="How your name appears to the community"
          aria-invalid={Boolean(state.fieldErrors?.displayName)}
          aria-describedby={state.fieldErrors?.displayName ? "displayName-error" : undefined}
        />
      </Field>

      <Field label="Email" htmlFor="email" error={state.fieldErrors?.email?.[0]}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          placeholder="you@example.com"
          aria-invalid={Boolean(state.fieldErrors?.email)}
          aria-describedby={state.fieldErrors?.email ? "email-error" : undefined}
        />
      </Field>

      <Field
        label="Password"
        htmlFor="password"
        hint="At least 8 characters"
        error={state.fieldErrors?.password?.[0]}
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          aria-invalid={Boolean(state.fieldErrors?.password)}
          aria-describedby={state.fieldErrors?.password ? "password-error" : undefined}
        />
      </Field>

      <Field
        label="Confirm password"
        htmlFor="confirmPassword"
        error={state.fieldErrors?.confirmPassword?.[0]}
      >
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          aria-invalid={Boolean(state.fieldErrors?.confirmPassword)}
          aria-describedby={state.fieldErrors?.confirmPassword ? "confirmPassword-error" : undefined}
        />
      </Field>

      <div className="space-y-2">
        <div className="flex items-start gap-3">
          <Checkbox id="acceptTerms" name="acceptTerms" className="mt-0.5" aria-describedby="acceptTerms-hint" />
          <label htmlFor="acceptTerms" id="acceptTerms-hint" className="text-[13px] leading-relaxed text-secondary">
            I agree to the{" "}
            <Link href="/terms" target="_blank" className="text-foreground underline underline-offset-2">
              Terms of Use
            </Link>{" "}
            and{" "}
            <Link href="/privacy" target="_blank" className="text-foreground underline underline-offset-2">
              Privacy Policy
            </Link>
            .
          </label>
        </div>
        {state.fieldErrors?.acceptTerms?.[0] ? (
          <p role="alert" className="text-xs leading-relaxed text-accent-hover">
            {state.fieldErrors.acceptTerms[0]}
          </p>
        ) : null}
      </div>

      <SubmitButton className="w-full" size="lg" pendingLabel="Creating account…">
        Create account
      </SubmitButton>

      <p className="text-center text-xs leading-relaxed text-muted">
        New accounts start as members. You can activate a filmmaker profile from your dashboard at any
        time.
      </p>
    </form>
  );
}

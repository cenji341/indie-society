"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { signUpAction } from "@/lib/actions/auth";
import { signupSchema, type SignupInput } from "@/lib/validation/auth";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FormMessage, Input } from "@/components/ui/form-controls";

const SIGNUP_FIELDS = ["displayName", "email", "password", "confirmPassword", "acceptTerms"] as const;

export function SignupForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { displayName: "", email: "", password: "", confirmPassword: "", acceptTerms: false },
    mode: "onTouched",
  });
  const { errors } = form.formState;
  const acceptTerms = useWatch({ control: form.control, name: "acceptTerms" });

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null);
    startTransition(async () => {
      const result = await signUpAction(values);
      if (result.error) setServerError(result.error);
      if (result.fieldErrors) {
        for (const [field, message] of Object.entries(result.fieldErrors)) {
          if ((SIGNUP_FIELDS as readonly string[]).includes(field)) {
            form.setError(field as (typeof SIGNUP_FIELDS)[number], { type: "server", message });
          }
        }
      }
    });
  });

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5" noValidate>
      {serverError ? <FormMessage message={serverError} /> : null}

      <Field label="Display name" htmlFor="displayName" error={errors.displayName?.message}>
        <Input
          id="displayName"
          autoComplete="name"
          maxLength={80}
          placeholder="How your name appears to the community"
          aria-invalid={Boolean(errors.displayName)}
          aria-describedby={errors.displayName ? "displayName-error" : undefined}
          {...form.register("displayName")}
        />
      </Field>

      <Field label="Email" htmlFor="email" error={errors.email?.message}>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "email-error" : undefined}
          {...form.register("email")}
        />
      </Field>

      <Field label="Password" htmlFor="password" hint="At least 8 characters" error={errors.password?.message}>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.password)}
          aria-describedby={errors.password ? "password-error" : undefined}
          {...form.register("password")}
        />
      </Field>

      <Field label="Confirm password" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
        <Input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.confirmPassword)}
          aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined}
          {...form.register("confirmPassword")}
        />
      </Field>

      <div className="space-y-2">
        <div className="flex items-start gap-3">
          <Checkbox
            id="acceptTerms"
            className="mt-0.5"
            checked={acceptTerms}
            onCheckedChange={(checked) =>
              form.setValue("acceptTerms", checked === true, { shouldValidate: true, shouldDirty: true })
            }
            aria-describedby="acceptTerms-hint"
            aria-invalid={Boolean(errors.acceptTerms)}
          />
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
        {errors.acceptTerms?.message ? (
          <p role="alert" className="text-xs leading-relaxed text-accent-hover">
            {errors.acceptTerms.message}
          </p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" size="lg" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {pending ? "Creating account…" : "Create account"}
      </Button>

      <p className="text-center text-xs leading-relaxed text-muted">
        New accounts start as members. You can activate a filmmaker profile from your dashboard at any time.
      </p>
    </form>
  );
}

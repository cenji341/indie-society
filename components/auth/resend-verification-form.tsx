"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { resendVerificationAction } from "@/lib/actions/auth";

import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-controls";

export function ResendVerificationForm({ email }: { email: string }) {
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const resend = () => {
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const result = await resendVerificationAction({ email });
      if (result.error) setError(result.error);
      if (result.success) setSuccess(result.success);
    });
  };

  return (
    <div className="space-y-3">
      {error ? <FormMessage message={error} /> : null}
      {success ? <FormMessage tone="success" message={success} /> : null}
      <Button type="button" variant="outline" className="w-full" onClick={resend} disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {pending ? "Sending…" : "Resend verification email"}
      </Button>
    </div>
  );
}

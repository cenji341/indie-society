"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requeueEmailAction } from "@/lib/actions/email";

export function EmailRequeueButton({ emailId }: { emailId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = () => {
    setError(null);
    startTransition(async () => {
      const result = await requeueEmailAction(emailId);
      if (!result.ok) {
        setError(result.message ?? "Unable to requeue this email.");
        return;
      }
      setDone(true);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <Button type="button" variant="outline" size="sm" onClick={run} disabled={pending || done}>
        {pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {done ? "Requeued" : pending ? "Requeuing…" : "Requeue"}
      </Button>
      {error ? (
        <p role="alert" className="max-w-[220px] text-xs text-accent">
          {error}
        </p>
      ) : null}
    </div>
  );
}

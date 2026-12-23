"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { submitCuratedFilmAction } from "@/lib/actions/curated";

export function CuratedSubmitButton({ filmId }: { filmId: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const router = useRouter();

  const run = () => {
    setResult(null);
    startTransition(async () => {
      const response = await submitCuratedFilmAction(filmId);
      setResult(response);
      if (response.ok) router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Button type="button" size="sm" onClick={run} disabled={pending || result?.ok}>
        {pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : result?.ok ? (
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {pending ? "Submitting…" : result?.ok ? "Submitted for review" : "Submit for review"}
      </Button>
      {result ? (
        <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-xs text-success" : "max-w-[260px] text-xs text-accent-hover"}>
          {result.message}
        </p>
      ) : null}
    </div>
  );
}

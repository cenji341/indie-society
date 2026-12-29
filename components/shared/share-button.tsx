"use client";

import { useId, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ShareButton({
  title,
  path,
  size = "md",
}: {
  title: string;
  path: string;
  size?: "sm" | "md";
}) {
  const inputId = useId();
  const [status, setStatus] = useState("");
  const [fallbackUrl, setFallbackUrl] = useState("");

  async function share() {
    const url = new URL(path, window.location.origin).href;
    setStatus("");
    setFallbackUrl("");

    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setStatus("Link copied");
    } catch {
      setFallbackUrl(url);
      setStatus("Select and copy the link below");
    }
  }

  return (
    <div className="relative inline-flex">
      <Button type="button" variant="outline" size={size} onClick={share} aria-label={`Share ${title}`}>
        {status === "Link copied" ? <Check className="h-4 w-4" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
        {status === "Link copied" ? "Copied" : "Share"}
      </Button>
      <span role="status" className="sr-only">{status}</span>
      {fallbackUrl ? (
        <div className="absolute left-0 top-full z-20 mt-2 w-64 max-w-[80vw] rounded-sm border border-border bg-elevated p-2 shadow-xl">
          <label className="block text-xs text-secondary" htmlFor={inputId}>Select and copy this link</label>
          <input
            id={inputId}
            aria-label="Link to share"
            className="mt-1 w-full rounded-sm border border-border bg-background px-2 py-1 text-xs text-foreground"
            value={fallbackUrl}
            readOnly
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      ) : null}
    </div>
  );
}

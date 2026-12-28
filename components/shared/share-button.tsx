"use client";

import { useState } from "react";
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
    <div className="flex flex-col items-start gap-1.5">
      <Button type="button" variant="outline" size={size} onClick={share} aria-label={`Share ${title}`}>
        {status === "Link copied" ? <Check className="h-4 w-4" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
        {status === "Link copied" ? "Copied" : "Share"}
      </Button>
      <span role="status" className="text-xs text-secondary">{status}</span>
      {fallbackUrl ? (
        <input
          aria-label="Link to share"
          className="max-w-full rounded-sm border border-border bg-background px-2 py-1 text-xs text-foreground"
          value={fallbackUrl}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
      ) : null}
    </div>
  );
}

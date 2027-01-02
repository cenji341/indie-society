"use client";

import { useId, useRef, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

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
  const buttonRef = useRef<HTMLButtonElement>(null);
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
      <Button ref={buttonRef} type="button" variant="outline" size={size} onClick={share} aria-label={`Share ${title}`}>
        {status === "Link copied" ? <Check className="h-4 w-4" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
        {status === "Link copied" ? "Copied" : "Share"}
      </Button>
      <span role="status" className="sr-only">{status}</span>
      <Dialog open={Boolean(fallbackUrl)} onOpenChange={(open) => { if (!open) setFallbackUrl(""); }}>
        <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); buttonRef.current?.focus(); }}>
          <DialogHeader>
            <DialogTitle>Share {title}</DialogTitle>
            <DialogDescription>Select and copy this link.</DialogDescription>
          </DialogHeader>
          <label className="block text-xs text-secondary" htmlFor={inputId}>Link to share</label>
          <input
            id={inputId}
            className="ui-field mt-2 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
            value={fallbackUrl}
            readOnly
            onFocus={(event) => event.currentTarget.select()}
          />
          <Button type="button" variant="secondary" className="mt-4 w-full" onClick={() => setFallbackUrl("")}>Done</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

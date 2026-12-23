"use client";

import { useState } from "react";
import { Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function TrailerPlayer({
  embedUrl,
  title,
  providerLabel,
}: {
  embedUrl: string;
  title: string;
  providerLabel: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Play className="h-4 w-4" aria-hidden="true" />
          Watch trailer
          <span className="text-xs font-normal text-muted">({providerLabel})</span>
        </Button>
      </DialogTrigger>
      <DialogContent showClose={false} className="max-w-3xl overflow-hidden border-border bg-card p-0 sm:p-0">
        <div className="flex items-center justify-between gap-3 border-b border-border-subtle px-4 py-3">
          <div className="min-w-0">
            <DialogTitle className="truncate font-display text-base leading-snug text-foreground">
              {title} — trailer
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-xs text-muted">
              Embedded from {providerLabel} in a privacy-enhanced player.
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <Button type="button" variant="secondary" size="sm" className="shrink-0">
              <X className="h-4 w-4" aria-hidden="true" /> Close
            </Button>
          </DialogClose>
        </div>
        {open ? (
          <div className="aspect-video w-full overflow-hidden bg-black">
            <iframe
              src={embedUrl}
              title={`${title} trailer`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              className="h-full w-full border-0"
            />
          </div>
        ) : (
          <div className="aspect-video w-full bg-black" aria-hidden="true" />
        )}
      </DialogContent>
    </Dialog>
  );
}

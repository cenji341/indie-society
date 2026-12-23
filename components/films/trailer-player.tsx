"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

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
      <DialogContent className="max-w-3xl border-border bg-black p-0 sm:p-0">
        <DialogTitle className="sr-only">{title} — trailer</DialogTitle>
        {open ? (
          <div className="aspect-video w-full overflow-hidden">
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
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

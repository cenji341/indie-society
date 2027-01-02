import * as React from "react";
import { cn } from "@/lib/utils/cn";

export function Badge({
  className,
  variant = "outline",
  ...props
}: React.ComponentProps<"span"> & { variant?: "outline" | "solid" | "accent" | "muted" }) {
  const variants: Record<string, string> = {
    outline: "border border-border bg-transparent text-secondary",
    solid: "border border-transparent bg-elevated text-foreground",
    accent: "border border-accent/40 bg-accent/10 text-accent-hover",
    muted: "border border-border-subtle bg-surface text-muted",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xs px-2 py-0.5 text-[11px] font-medium leading-5 tracking-wide",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("ui-surface rounded-lg border border-border-subtle bg-card", className)}
      {...props}
    />
  );
}

export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div aria-hidden="true" className={cn("animate-shimmer rounded-sm", className)} {...props} />;
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "cinema-enter flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/60 px-6 py-14 text-center",
        className,
      )}
    >
      <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card">
        <span className="accent-dot" aria-hidden="true" />
      </span>
      <h3 className="font-display text-xl text-foreground">{title}</h3>
      {description ? (
        <p className="mt-2 max-w-md text-sm leading-relaxed text-secondary">{description}</p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

export function SectionHeading({
  index,
  title,
  description,
  action,
  className,
}: {
  index?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="max-w-2xl">
        {index ? (
          <div className="mb-3 flex items-center gap-3">
            <span className="accent-dot" aria-hidden="true" />
            <span className="eyebrow">{index}</span>
          </div>
        ) : null}
        <h2 className="font-display text-3xl leading-[1.08] tracking-tight text-foreground sm:text-4xl">
          {title}
        </h2>
        {description ? (
          <p className="mt-3 text-[15px] leading-relaxed text-secondary">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Alert({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "error" | "success" | "warning";
  children: React.ReactNode;
  className?: string;
}) {
  const tones: Record<string, string> = {
    info: "border-border bg-surface text-foreground",
    error: "border-accent/60 bg-accent/10 text-foreground",
    success: "border-gold-brushed/50 bg-gold-brushed/10 text-foreground",
    warning: "border-accent/50 bg-accent/10 text-foreground",
  };
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("cinema-enter rounded-md border px-3.5 py-2.5 text-sm leading-relaxed", tones[tone], className)}
    >
      {children}
    </div>
  );
}

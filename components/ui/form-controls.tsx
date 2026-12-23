import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cn } from "@/lib/utils/cn";

export function Label({ className, ...props }: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      className={cn("text-[13px] font-medium leading-none text-foreground", className)}
      {...props}
    />
  );
}

export function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      className={cn(
        "flex h-10 w-full min-w-0 rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted hover:border-[#4A463D] focus-visible:border-secondary/70 disabled:cursor-not-allowed disabled:opacity-60 file:mr-3 file:border-0 file:bg-elevated file:px-3 file:py-1 file:text-xs file:font-medium file:text-foreground aria-[invalid=true]:border-accent",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "flex min-h-[96px] w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm leading-relaxed text-foreground transition-colors placeholder:text-muted hover:border-[#4A463D] focus-visible:border-secondary/70 disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-accent",
        className,
      )}
      {...props}
    />
  );
}

export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-10 w-full rounded-sm border border-border bg-surface px-3 pr-8 text-sm text-foreground transition-colors hover:border-[#4A463D] focus-visible:border-secondary/70 disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: React.ReactNode;
  htmlFor: string;
  hint?: React.ReactNode;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={htmlFor}>
          {label}
          {required ? <span className="ml-1 text-accent-hover" aria-hidden="true">*</span> : null}
        </Label>
        {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      </div>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-xs leading-relaxed text-accent-hover">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FormMessage({
  message,
  tone = "error",
  className,
}: {
  message?: string | null;
  tone?: "error" | "success" | "info";
  className?: string;
}) {
  if (!message) return null;
  const toneClass =
    tone === "error"
      ? "border-accent/40 bg-accent/10 text-accent-hover"
      : tone === "success"
        ? "border-success/40 bg-success/10 text-success"
        : "border-info/40 bg-info/10 text-info";
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("rounded-sm border px-3.5 py-2.5 text-sm leading-relaxed", toneClass, className)}
    >
      {message}
    </div>
  );
}

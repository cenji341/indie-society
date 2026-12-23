import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent-strong text-accent-ink hover:bg-accent-strong-hover",
        secondary:
          "border border-border bg-elevated text-foreground hover:border-[#4A463D] hover:bg-elevated",
        outline:
          "border border-border bg-transparent text-foreground hover:border-secondary/70 hover:bg-elevated",
        ghost: "text-secondary hover:bg-elevated hover:text-foreground",
        link: "h-auto p-0 text-foreground underline-offset-4 hover:underline",
        destructive: "bg-accent-strong text-accent-ink hover:bg-accent-strong-hover",
      },
      size: {
        sm: "h-9 px-3.5 text-[13px]",
        md: "h-10 px-5",
        lg: "h-12 px-6 text-[15px]",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

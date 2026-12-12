import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-bold leading-none tracking-[0.01em] transition-colors [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-ink text-white",
        primary: "bg-primary text-primary-foreground",
        accent: "bg-accent text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground",
        // Level IV (Awas) / Darurat
        danger: "bg-destructive text-destructive-foreground",
        "danger-soft": "bg-destructive-soft text-destructive",
        // Level III (Siaga)
        alert: "bg-alert text-alert-foreground",
        "alert-soft": "bg-alert-soft text-foreground",
        // Level II (Waspada) / Drill
        warning: "bg-warning text-warning-foreground",
        "warning-soft": "bg-warning-soft text-foreground",
        // Level I (Normal) / Aman
        safe: "bg-safe text-safe-foreground",
        "safe-soft": "bg-safe-soft text-safe",
        outline: "border border-border bg-card text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant, className }))}
      {...props}
    />
  );
}

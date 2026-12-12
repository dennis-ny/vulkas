import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // Primary Dark CTA (#0F0B2C + #FFFFFF)
        default: "bg-ink text-white hover:bg-[#1b1548]",
        // Electric Blue (#303CEC + #FFFFFF)
        primary: "bg-primary text-primary-foreground hover:bg-[#2430d4]",
        // Vibrant Yellow Accent CTA (#FED41E + #0F0B2C)
        accent: "bg-accent text-accent-foreground hover:bg-[#eec40c]",
        // Secondary Outline (1.5px solid #0F0B2C)
        outline:
          "border-[1.5px] border-foreground bg-card text-foreground hover:bg-muted",
        // Danger / Level IV (#F65A4B + #FFFFFF)
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-[#e5493a]",
        // Safe / Normal (#3C8558 + #FFFFFF)
        safe: "bg-safe text-safe-foreground hover:bg-[#316e49]",
        // Soft Tint Secondary (#D8DBFD + #0F0B2C)
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[#c5cafb]",
        ghost: "bg-transparent text-foreground hover:bg-muted",
        link: "bg-transparent text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-[52px] px-6 text-[15px]",
        sm: "h-10 px-4 text-[13px]",
        lg: "h-[60px] px-7 text-[16px]",
        icon: "size-10 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

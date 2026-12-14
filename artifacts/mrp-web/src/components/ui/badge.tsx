import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.04em] border",
  {
    variants: {
      variant: {
        default: "bg-secondary text-foreground border-border",
        primary: "bg-primary text-primary-foreground border-[#a32520]",
        charcoal: "bg-[#14171a] text-white border-[#14171a]",
        ok: "bg-[#eaf4ee] text-[#1f5a3b] border-[#b7d8c5]",
        warn: "bg-[#fbf3da] text-[#7a5600] border-[#e6cf84]",
        bad: "bg-[#fae8e7] text-[#a32520] border-[#e5b3b0]",
        info: "bg-[#e7f0f5] text-[#225570] border-[#b9d2df]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };

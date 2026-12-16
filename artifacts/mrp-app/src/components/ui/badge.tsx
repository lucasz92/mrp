import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-[0.01em] border",
  {
    variants: {
      variant: {
        default: "bg-secondary text-foreground border-border",
        primary: "bg-brand-soft text-[#205b31] border-[#c5dfc8]",
        charcoal: "bg-[#14171a] text-white border-[#14171a]",
        ok: "bg-[#e7f2e8] text-[#205b31] border-[#b8d9bd]",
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

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground border border-brand-strong shadow-[0_1px_2px_rgba(27,77,36,0.14)] hover:bg-brand-strong hover:shadow-[0_2px_5px_rgba(27,77,36,0.18)] active:translate-y-px",
        charcoal:
          "bg-[#29382e] text-white border border-[#29382e] shadow-sm hover:bg-[#394b3d]",
        outline:
          "bg-card text-foreground border border-input shadow-[0_1px_2px_rgba(35,55,38,0.045)] hover:border-[#b7c8b8] hover:bg-secondary",
        secondary:
          "bg-secondary text-secondary-foreground border border-border hover:bg-[#e8ebef]",
        ghost:
          "bg-transparent text-foreground hover:bg-secondary",
        destructive:
          "bg-card text-[#a32520] border border-[#d9a29f] hover:bg-[#fae8e7] hover:border-[#a32520]",
        link: "text-foreground underline underline-offset-4 hover:text-primary",
      },
      size: {
        default: "h-9 px-3.5 py-2 text-[13px]",
        sm: "h-8 px-2.5 text-xs",
        lg: "h-10 px-5 text-sm",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };

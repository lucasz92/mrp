import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => {
  return (
    <input
      type={type}
      className={cn(
        "flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-[13px] text-foreground shadow-[0_1px_2px_rgba(16,24,40,0.025)] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-[#62b995] focus-visible:ring-3 focus-visible:ring-[#3ecf8e]/15 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = "Input";

export { Input };

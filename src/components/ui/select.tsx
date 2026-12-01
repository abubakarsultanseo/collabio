import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-11 w-full md:h-10 rounded-lg border border-[var(--border)] bg-[var(--input)] px-3 text-base text-[var(--text)] md:text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--focus-ring)] disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

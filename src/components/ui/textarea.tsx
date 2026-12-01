import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-24 py-2 w-full rounded-lg border border-[var(--border)] bg-[var(--input)] px-3 text-base text-[var(--text)] md:text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--focus-ring)] disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

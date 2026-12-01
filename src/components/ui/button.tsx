import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "ui-button inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium motion-safe:transition-colors motion-safe:duration-150 disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--brand)] text-[var(--on-brand)] hover:bg-[color-mix(in_srgb,var(--brand)_88%,var(--text))]",
        secondary:
          "border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--canvas)]",
        outline:
          "border border-[var(--border)] text-[var(--text)] hover:bg-[var(--canvas)]",
        ghost: "text-[var(--muted)] hover:bg-[var(--canvas)]",
        destructive: "bg-[var(--red)] text-[var(--on-danger)] hover:opacity-90",
      },
      size: {
        default: "h-11 px-4 md:h-10",
        sm: "h-11 px-3 text-xs md:h-8",
        icon: "size-11 shrink-0 md:size-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

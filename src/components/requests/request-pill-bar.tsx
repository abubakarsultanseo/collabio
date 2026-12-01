import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function RequestPillBar({
  as: Container = "div",
  role,
  label,
  count,
  selectedIndex,
  children,
}: {
  as?: "div" | "nav";
  role?: "tablist";
  label: string;
  count: number;
  selectedIndex: number;
  children: ReactNode;
}) {
  return (
    <Container
      role={role}
      aria-label={label}
      className="w-full rounded-full border border-[var(--border)] bg-[var(--card)] p-1"
    >
      <div
        className="relative isolate grid"
        style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-[var(--brand-soft)] transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none"
          style={{
            width: `${100 / count}%`,
            transform: `translateX(${Math.max(selectedIndex, 0) * 100}%)`,
            opacity: selectedIndex === -1 ? 0 : 1,
          }}
        />
        {children}
      </div>
    </Container>
  );
}

export function requestPill(active: boolean) {
  return cn(
    "relative z-10 flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-full px-1.5 py-2 text-center text-xs font-semibold leading-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--brand)] motion-reduce:transition-none md:min-h-10 sm:px-4 sm:text-sm",
    active
      ? "text-[var(--brand-dark)]"
      : "text-[var(--muted)] hover:text-[var(--text)]",
  );
}

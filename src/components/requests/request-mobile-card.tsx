"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export function RequestMobileCard({
  label,
  selected,
  selecting,
  compact,
  onOpen,
  onSelect,
  children,
}: {
  label: string;
  selected: boolean;
  selecting: boolean;
  compact: boolean;
  onOpen: () => void;
  onSelect: () => void;
  children: ReactNode;
}) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  function cancelPress() {
    clearTimeout(timer.current);
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selecting ? selected : undefined}
      aria-haspopup={selecting ? undefined : "dialog"}
      className={cn(
        "os-card flex min-h-11 w-full select-none items-start gap-2 px-3 text-left hover:border-[var(--brand)]",
        compact ? "py-2" : "py-3",
        selected && "border-[var(--brand)] bg-[var(--brand-soft)]",
      )}
      onPointerDown={(event) => {
        held.current = false;
        if (selecting || event.pointerType !== "touch") return;
        start.current = { x: event.clientX, y: event.clientY };
        timer.current = setTimeout(() => {
          held.current = true;
          onSelect();
        }, 500);
      }}
      onPointerMove={(event) => {
        if (
          Math.abs(event.clientX - start.current.x) > 10 ||
          Math.abs(event.clientY - start.current.y) > 10
        )
          cancelPress();
      }}
      onPointerCancel={cancelPress}
      onPointerLeave={cancelPress}
      onPointerUp={cancelPress}
      onContextMenu={(event) => {
        if (held.current) event.preventDefault();
      }}
      onClick={() => {
        if (held.current) {
          held.current = false;
          return;
        }
        if (selecting) onSelect();
        else onOpen();
      }}
    >
      {selecting && (
        <span
          aria-hidden
          className={cn(
            "mt-0.5 grid size-5 shrink-0 place-items-center rounded border",
            selected &&
              "border-[var(--brand)] bg-[var(--brand)] text-[var(--on-brand)]",
          )}
        >
          {selected && <Check size={14} />}
        </span>
      )}
      <span className="grid min-w-0 flex-1 gap-1">{children}</span>
    </button>
  );
}

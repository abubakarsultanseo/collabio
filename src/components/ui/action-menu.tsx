"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { Ellipsis } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

export const actionMenuItem =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-[var(--canvas)] md:min-h-9";

export function ActionMenu({
  label,
  visibleLabel,
  children,
}: {
  label: string;
  visibleLabel?: string;
  children: ReactNode;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button
          type="button"
          variant={visibleLabel ? "outline" : "ghost"}
          size={visibleLabel ? "default" : "icon"}
          aria-label={label}
          title={label}
        >
          {visibleLabel && (
            <span className="sr-only sm:not-sr-only">{visibleLabel}</span>
          )}
          <Ellipsis size={17} aria-hidden />
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className="os-card z-50 min-w-44 p-1 text-sm shadow-md"
        >
          {children}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

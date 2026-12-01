"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

const placements = {
  request:
    "inset-x-0 bottom-0 top-[env(safe-area-inset-top)] md:inset-auto md:left-1/2 md:top-1/2 md:max-h-[min(90dvh,56rem)] md:w-[min(46rem,calc(100%_-_2rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl",
  side: "inset-0 sm:left-auto sm:w-full sm:max-w-2xl sm:rounded-l-xl",
  sheet:
    "inset-x-0 bottom-0 top-[env(safe-area-inset-top)] rounded-t-xl sm:inset-y-0 sm:left-auto sm:w-full sm:max-w-2xl sm:rounded-l-xl sm:rounded-tr-none",
  bottom: "inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-lg rounded-t-xl",
  center:
    "left-1/2 top-1/2 max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl",
};

export function DialogContent({
  title,
  description,
  children,
  footer,
  closeDisabled,
  initialFocus,
  className,
  placement = "center",
  onSwipeClose,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
  closeDisabled?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
  placement?: keyof typeof placements;
  onSwipeClose?: () => void;
}) {
  const previousFocus = useRef<HTMLElement | null>(null);
  const swipeStart = useRef<number | null>(null);

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--scrim)]" />
      <DialogPrimitive.Content
        className={cn(
          "dialog-panel fixed z-50 overflow-y-auto border bg-[var(--card)] shadow-md",
          placements[placement],
          (placement === "side" ||
            placement === "sheet" ||
            placement === "request") &&
            "flex flex-col",
          className,
        )}
        onOpenAutoFocus={(event) => {
          previousFocus.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
          if (initialFocus?.current) {
            event.preventDefault();
            initialFocus.current.focus();
          }
        }}
        onCloseAutoFocus={(event) => {
          if (previousFocus.current?.isConnected) {
            event.preventDefault();
            previousFocus.current.focus();
          }
        }}
        onEscapeKeyDown={(event) => {
          if (closeDisabled) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (closeDisabled) event.preventDefault();
        }}
      >
        <header
          className={cn(
            "sticky top-0 z-10 shrink-0 border-b bg-[var(--card)] px-4 pb-3 pt-4 sm:px-6",
            placement === "side" && "pt-[max(1rem,env(safe-area-inset-top))]",
          )}
        >
          {onSwipeClose && (
            <div
              aria-hidden="true"
              className="-mx-4 -mt-4 mb-1 flex h-6 touch-none items-center justify-center sm:-mx-6"
              onPointerDown={(event) => {
                if (event.pointerType !== "touch") return;
                swipeStart.current = event.clientY;
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerCancel={() => {
                swipeStart.current = null;
              }}
              onPointerUp={(event) => {
                const start = swipeStart.current;
                swipeStart.current = null;
                if (
                  !closeDisabled &&
                  start !== null &&
                  event.clientY - start >= 45
                )
                  onSwipeClose();
              }}
            >
              <span className="h-1 w-9 rounded-full bg-[var(--border)]" />
            </div>
          )}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 self-center">
              <DialogPrimitive.Title className="break-words text-lg font-semibold">
                {title}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-0.5 break-words text-sm text-[var(--muted)]">
                {description}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              type="button"
              aria-label="Close dialog"
              disabled={closeDisabled}
              className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--canvas)] md:size-9"
            >
              <X size={18} aria-hidden />
            </DialogPrimitive.Close>
          </div>
        </header>
        <div className="min-w-0 flex-1 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
          {children}
        </div>
        {footer && (
          <footer className="dialog-footer flex shrink-0 flex-wrap gap-2 px-4 sm:px-6">
            {footer}
          </footer>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

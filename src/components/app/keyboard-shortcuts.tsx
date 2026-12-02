"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  sequenceDestination,
  shortcutHelp,
  shortcutKey,
  shortcutMedia,
  shortcutStorage,
} from "@/lib/shortcuts";

export function KeyboardShortcuts({ admin }: { admin: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const [help, setHelp] = useState(false);
  const [sequence, setSequence] = useState(false);
  useEffect(() => {
    const open = () => setHelp(true);
    window.addEventListener("collabio:shortcut-help", open);
    return () => window.removeEventListener("collabio:shortcut-help", open);
  }, []);
  useEffect(() => {
    const media = matchMedia(shortcutMedia);
    let first = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function listener(event: KeyboardEvent) {
      try {
        if (localStorage.getItem(shortcutStorage) === "off") return;
      } catch {
        /* Optional. */
      }
      const target = event.target instanceof Element ? event.target : null;
      const editing = !!target?.closest(
        "input,textarea,select,[contenteditable]:not([contenteditable=false])",
      );
      const modal = Array.from(
        document.querySelectorAll("[role=dialog],[role=menu]"),
      ).some((element) => element.getClientRects().length > 0);
      const key = shortcutKey(event, editing, modal);
      if (!key) return;
      const openSearch = () =>
        window.dispatchEvent(new Event("collabio:open-search"));
      if (key === "search" || key === "/") {
        event.preventDefault();
        if (key === "search" || path !== "/requests") openSearch();
        else
          Array.from(
            document.querySelectorAll<HTMLInputElement>(
              "[data-request-search]",
            ),
          )
            .find((element) => element.getClientRects().length > 0)
            ?.focus();
        return;
      }
      if (key === "submit") {
        const form =
          target?.closest<HTMLFormElement>("form[data-new-request]") ??
          document.querySelector<HTMLFormElement>(
            "[role=dialog] form[data-new-request]",
          );
        const button =
          form &&
          Array.from(form.elements).find(
            (element): element is HTMLButtonElement =>
              element instanceof HTMLButtonElement &&
              element.type === "submit" &&
              element.value === "create" &&
              !element.disabled,
          );
        if (form && button) {
          event.preventDefault();
          form.requestSubmit(button);
        }
        return;
      }
      if (first) {
        const destination = sequenceDestination(first, Date.now(), key, admin);
        first = 0;
        clearTimeout(timer);
        setSequence(false);
        if (destination) {
          event.preventDefault();
          router.push(destination);
          return;
        }
      }
      if (key === "g") {
        event.preventDefault();
        first = Date.now();
        setSequence(true);
        timer = setTimeout(() => {
          first = 0;
          setSequence(false);
        }, 1500);
      } else if (key === "?") {
        event.preventDefault();
        setHelp(true);
      } else if (key === "t") {
        event.preventDefault();
        document
          .querySelector<HTMLButtonElement>("header [data-theme-switch]")
          ?.click();
      } else if (path === "/requests") {
        if (key === "enter" && target?.closest("button,a,summary")) return;
        const handled = !window.dispatchEvent(
          new CustomEvent("collabio:request-shortcut", {
            cancelable: true,
            detail: key,
          }),
        );
        if (handled) event.preventDefault();
      }
    }
    const sync = () => {
      window.removeEventListener("keydown", listener);
      if (media.matches) window.addEventListener("keydown", listener);
    };
    sync();
    media.addEventListener("change", sync);
    return () => {
      clearTimeout(timer);
      media.removeEventListener("change", sync);
      window.removeEventListener("keydown", listener);
    };
  }, [admin, path, router]);

  return (
    <>
      {sequence && (
        <kbd
          role="status"
          className="fixed bottom-24 left-1/2 z-40 rounded border bg-[var(--card)] px-2 py-1"
        >
          g…
        </kbd>
      )}
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent
          title="Keyboard shortcuts"
          description="Available on desktop. Turn them off in Profile."
        >
          <dl className="space-y-2 text-sm">
            {shortcutHelp.map(([scope, keys, description]) => (
              <div
                key={keys}
                className="flex items-center justify-between gap-3 border-b pb-2"
              >
                <dt>
                  <span className="text-[var(--muted)]">{scope} · </span>
                  {description}
                </dt>
                <dd>
                  <kbd className="whitespace-nowrap rounded border bg-[var(--canvas)] px-1.5 py-0.5">
                    {!admin && keys.includes("G H")
                      ? "G H / R / P / N / S"
                      : keys}
                  </kbd>
                </dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function KeyboardShortcutPreference() {
  const [desktop, setDesktop] = useState(false);
  const [on, setOn] = useState(true);
  useEffect(() => {
    const media = matchMedia(shortcutMedia);
    const sync = () => setDesktop(media.matches);
    sync();
    try {
      setOn(localStorage.getItem(shortcutStorage) !== "off");
    } catch {
      /* Optional. */
    }
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  if (!desktop) return null;
  return (
    <section className="os-card space-y-2 p-4">
      <label className="flex items-center gap-2 font-semibold">
        <input
          type="checkbox"
          checked={on}
          onChange={(event) => {
            setOn(event.target.checked);
            try {
              localStorage.setItem(
                shortcutStorage,
                event.target.checked ? "on" : "off",
              );
            } catch {
              /* Optional. */
            }
          }}
        />{" "}
        Keyboard shortcuts
      </label>
      <button
        type="button"
        className="text-sm underline"
        onClick={() =>
          window.dispatchEvent(new Event("collabio:shortcut-help"))
        }
      >
        View shortcuts
      </button>
    </section>
  );
}

"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function ThemeToggle({ menuItem = false }: { menuItem?: boolean }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.dataset.theme === "dark");
  }, []);

  function toggle() {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    setDark(next === "dark");
    document
      .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
      .forEach((tag) => {
        tag.content = next === "dark" ? "#111315" : "#f6f7f9";
      });
    try {
      localStorage.setItem("collabio-theme", next);
    } catch {
      // The selected theme still applies until the next reload.
    }
  }

  const content = (
    <>
      <span className="flex items-center gap-2">
        {dark ? <Moon size={16} aria-hidden /> : <Sun size={16} aria-hidden />}
        Dark theme
      </span>
      <span
        aria-hidden="true"
        className="flex w-10 items-center rounded-full border bg-[var(--canvas)] p-0.5"
      >
        <span
          className={cn(
            "block size-4 rounded-full bg-[var(--muted)] motion-safe:transition-transform motion-safe:duration-150",
            dark && "translate-x-[1.125rem] bg-[var(--brand)]",
          )}
        />
      </span>
    </>
  );
  const className =
    "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2 text-sm hover:bg-[var(--canvas)] data-[highlighted]:bg-[var(--canvas)]";
  return menuItem ? (
    <Dropdown.CheckboxItem
      checked={dark}
      onCheckedChange={toggle}
      onSelect={(event) => event.preventDefault()}
      className={className}
    >
      {content}
    </Dropdown.CheckboxItem>
  ) : (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      onClick={toggle}
      className={className}
    >
      {content}
    </button>
  );
}

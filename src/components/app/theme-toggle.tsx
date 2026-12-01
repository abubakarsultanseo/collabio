"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { actionMenuItem } from "@/components/ui/action-menu";

const change = "collabio:theme-changed";
const read = () => document.documentElement.dataset.theme === "dark";
function subscribe(update: () => void) {
  window.addEventListener(change, update);
  return () => window.removeEventListener(change, update);
}

export function ThemeToggle({
  mode = "icon",
}: {
  mode?: "icon" | "text" | "menu";
}) {
  const dark = useSyncExternalStore(subscribe, read, () => false);
  const Icon = dark ? Moon : Sun;
  function toggle() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute("content", theme === "dark" ? "#1f1e1c" : "#f5f3ee");
    try {
      localStorage.setItem("collabio-theme", theme);
    } catch {
      /* Optional. */
    }
    window.dispatchEvent(new Event(change));
  }

  const label = "Dark theme";
  if (mode === "menu") {
    return (
      <Menu.CheckboxItem
        checked={dark}
        onCheckedChange={toggle}
        onSelect={(event) => event.preventDefault()}
        className={actionMenuItem}
      >
        <Icon size={16} aria-hidden /> {label}
        <span aria-hidden className="ml-auto text-xs text-[var(--muted)]">
          {dark ? "On" : "Off"}
        </span>
      </Menu.CheckboxItem>
    );
  }
  return (
    <Button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label={label}
      title={label}
      variant="ghost"
      size={mode === "icon" ? "icon" : "default"}
      onClick={toggle}
      className={mode === "text" ? "w-full justify-start px-3" : undefined}
    >
      <Icon size={17} aria-hidden />
      {mode === "text" && (
        <>
          {label}
          <span aria-hidden className="ml-auto">
            {dark ? "On" : "Off"}
          </span>
        </>
      )}
    </Button>
  );
}

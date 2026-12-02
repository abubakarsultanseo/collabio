"use client";

import { usePathname } from "next/navigation";
import { CommandMenu } from "@/components/app/command-menu";
import {
  adminItems,
  profileItem,
  selectedNavigation,
  settingsItem,
  workspaceNav,
} from "@/components/app/nav-items";
import { NotificationBell } from "@/components/app/notification-bell";
import { ThemeToggle } from "@/components/app/theme-toggle";

export function Topbar({ role, userId }: { role: string; userId: string }) {
  const path = usePathname();
  const isAdmin = role === "admin";
  const pages = [
    ...workspaceNav(isAdmin),
    profileItem,
    ...(isAdmin ? [...adminItems, settingsItem] : []),
  ];
  const page =
    pages.find((item) => path === item.href) ??
    pages.find((item) => selectedNavigation(path, item.href));

  return (
    <header className="sticky top-0 z-20 flex min-h-[var(--header-height)] items-center justify-between gap-2 border-b bg-[var(--card)] px-4 pt-[env(safe-area-inset-top)] sm:px-6 lg:px-8 lg:pt-0">
      <span className="min-w-0 flex-1 truncate text-sm font-semibold sm:flex-none lg:sr-only">
        {page?.label ?? "Collabio"}
      </span>
      <CommandMenu isAdmin={isAdmin} userId={userId} />
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <NotificationBell />
        <ThemeToggle />
      </div>
    </header>
  );
}

"use client";

import { usePathname } from "next/navigation";
import { CommandMenu } from "@/components/app/command-menu";
import {
  adminItems,
  isActivePage,
  workspaceItems,
} from "@/components/app/nav-items";
import { ProfileMenu, type MenuProfile } from "@/components/app/profile-menu";
import { NotificationBell } from "@/components/app/notification-bell";

export function Topbar({ profile }: { profile: MenuProfile }) {
  const path = usePathname();
  const isAdmin = profile.role === "admin";
  const pages = [...workspaceItems, ...(isAdmin ? adminItems : [])];
  const page =
    pages.find((item) => path === item.href) ??
    pages.find((item) => isActivePage(path, item.href));

  return (
    <header className="sticky top-0 z-20 flex min-h-[var(--header-height)] items-center justify-between gap-2 border-b bg-[var(--card)] px-4 pt-[env(safe-area-inset-top)] sm:px-6 lg:px-8 lg:pt-0">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate text-sm font-semibold">
          {page?.label ?? (path === "/profile" ? "Profile" : "Collabio")}
        </span>
        {isAdmin && (
          <span className="rounded-full bg-[var(--info-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--brand-dark)]">
            Admin
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <CommandMenu isAdmin={isAdmin} />
        <NotificationBell />
        <ProfileMenu profile={profile} />
      </div>
    </header>
  );
}

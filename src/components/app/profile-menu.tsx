"use client";

import Link from "next/link";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronUp, LogOut } from "lucide-react";
import { Avatar } from "@/components/app/avatar";
import { ThemeToggle } from "@/components/app/theme-toggle";
import {
  adminItems,
  profileItem,
  settingsItem,
} from "@/components/app/nav-items";
import { actionMenuItem } from "@/components/ui/action-menu";
import { useRef } from "react";

export type MenuProfile = {
  name: string;
  email: string;
  role: string;
  status: string;
  avatarUrl?: string | null;
};

function AccountIdentity({ profile }: { profile: MenuProfile }) {
  return (
    <>
      <Avatar name={profile.name} url={profile.avatarUrl} className="size-8" />
      <span className="rail-label min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-semibold">
          {profile.name}
        </span>
        <span className="block truncate text-xs capitalize text-[var(--muted)]">
          {profile.role}
        </span>
      </span>
    </>
  );
}

export function AccountSheet({
  profile,
  onNavigate,
}: {
  profile: MenuProfile;
  onNavigate: () => void;
}) {
  const isAdmin = profile.role === "admin";
  return (
    <section aria-label="Account" className="mt-4 border-t pt-3">
      <div className="flex items-center gap-3 p-3">
        <AccountIdentity profile={profile} />
      </div>
      {[profileItem, ...(isAdmin ? [settingsItem] : [])].map(
        ({ label, href, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm hover:bg-[var(--canvas)]"
          >
            <Icon size={17} aria-hidden /> {label}
          </Link>
        ),
      )}
      <ThemeToggle mode="text" />
      {isAdmin && (
        <>
          <h3 className="mt-3 px-3 text-xs font-semibold text-[var(--muted)]">
            Administration
          </h3>
          {adminItems.map(({ label, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm hover:bg-[var(--canvas)]"
            >
              <Icon size={17} aria-hidden /> {label}
            </Link>
          ))}
        </>
      )}
      <form action="/auth/signout" method="post">
        <button
          type="submit"
          className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-sm hover:bg-[var(--canvas)]"
        >
          <LogOut size={17} aria-hidden /> Sign out
        </button>
      </form>
    </section>
  );
}

export function ProfileMenu({ profile }: { profile: MenuProfile }) {
  const signOut = useRef<HTMLFormElement>(null);
  const isAdmin = profile.role === "admin";
  return (
    <>
      <form ref={signOut} action="/auth/signout" method="post" />
      <Menu.Root>
        <Menu.Trigger asChild>
          <button
            type="button"
            aria-label="Account menu"
            title="Account menu"
            className="rail-profile flex min-h-11 w-full items-center gap-2 rounded-lg px-1.5 hover:bg-[var(--canvas)]"
          >
            <AccountIdentity profile={profile} />
            <ChevronUp
              size={14}
              className="rail-label shrink-0 text-[var(--muted)]"
              aria-hidden
            />
          </button>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            side="top"
            align="start"
            sideOffset={8}
            className="os-card z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] w-64 overflow-auto p-1 shadow-md"
          >
            <Menu.Label className="p-3">
              <span className="block break-words text-sm font-semibold">
                {profile.name}
              </span>
              <span className="block break-all text-xs text-[var(--muted)]">
                {profile.email}
              </span>
            </Menu.Label>
            {[profileItem, ...(isAdmin ? [settingsItem] : [])].map(
              ({ label, href, icon: Icon }) => (
                <Menu.Item key={href} asChild>
                  <Link href={href} className={actionMenuItem}>
                    <Icon size={16} aria-hidden /> {label}
                  </Link>
                </Menu.Item>
              ),
            )}
            <ThemeToggle mode="menu" />
            <Menu.Item
              className={actionMenuItem}
              onSelect={() =>
                setTimeout(
                  () =>
                    window.dispatchEvent(new Event("collabio:shortcut-help")),
                  0,
                )
              }
            >
              Keyboard shortcuts
            </Menu.Item>
            {isAdmin && (
              <>
                <Menu.Separator className="my-1 border-t" />
                <Menu.Label className="px-3 py-1 text-xs font-semibold text-[var(--muted)]">
                  Administration
                </Menu.Label>
                {adminItems.map(({ label, href, icon: Icon }) => (
                  <Menu.Item key={href} asChild>
                    <Link href={href} className={actionMenuItem}>
                      <Icon size={16} aria-hidden /> {label}
                    </Link>
                  </Menu.Item>
                ))}
              </>
            )}
            <Menu.Separator className="my-1 border-t" />
            <Menu.Item
              className={actionMenuItem}
              onSelect={() => signOut.current?.requestSubmit()}
            >
              <LogOut size={16} aria-hidden /> Sign out
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </>
  );
}

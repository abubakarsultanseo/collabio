"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Ellipsis, LogOut } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Brand } from "@/components/app/brand";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useChatRealtime } from "@/components/chat/chat-realtime";
import {
  adminItems,
  isActivePage,
  workspaceItems,
  type NavItem,
} from "@/components/app/nav-items";
import { cn } from "@/lib/utils";

const inactive =
  "text-[var(--muted)] hover:bg-[var(--canvas)] hover:text-[var(--text)]";
const active = "bg-[var(--brand-soft)] text-[var(--brand-dark)]";

const primaryPaths = ["/dashboard", "/requests", "/messages", "/partnerships"];
const primary = primaryPaths.map((path) =>
  workspaceItems.find((item) => item.href === path)!,
);
const more = workspaceItems.filter(
  (item) => !primaryPaths.includes(item.href) && item.href !== "/partners",
);

function selectedPage(path: string, item: NavItem) {
  if (item.href === "/requests")
    return ["/requests", "/requests/inbox", "/requests/sent"].includes(path);
  if (item.href === "/partnerships" && path === "/partners") return true;
  return isActivePage(path, item.href);
}

function NavLink({
  item,
  path,
  compact,
  sheet,
  count = 0,
  onClick,
}: {
  item: NavItem;
  path: string;
  compact?: boolean;
  sheet?: boolean;
  count?: number;
  onClick?: () => void;
}) {
  const Icon = item.icon;
  const selected = selectedPage(path, item);
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={selected ? "page" : undefined}
      className={cn(
        "relative flex min-w-0 items-center rounded-lg font-medium motion-safe:transition-colors",
        compact
          ? "h-14 flex-col justify-center gap-0.5 px-1 text-xs"
          : "min-h-9 gap-3 px-3 py-2 text-sm",
        sheet && "min-h-11",
        selected ? active : inactive,
      )}
    >
      <Icon
        size={compact ? 19 : 16}
        strokeWidth={1.8}
        className="shrink-0"
        aria-hidden
      />
      <span className="truncate">
        {compact ? item.mobileLabel : item.label}
      </span>
      {count > 0 && (
        <span
          className={cn(
            "rounded-full bg-[var(--brand-soft)] px-1.5 text-xs font-semibold text-[var(--brand-dark)]",
            compact ? "absolute right-1.5 top-0.5" : "ml-auto",
          )}
        >
          {count > 99 ? "99+" : count}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </Link>
  );
}

function NavGroup({
  title,
  items,
  path,
}: {
  title: string;
  items: NavItem[];
  path: string;
}) {
  const [open, setOpen] = useState(() =>
    items.some((item) => selectedPage(path, item)),
  );
  const key = `collabio:nav:${title}`;
  const groupId = useId();
  useEffect(() => {
    let saved = false;
    try {
      saved = localStorage.getItem(key) === "true";
    } catch {
      /* optional */
    }
    setOpen(items.some((item) => selectedPage(path, item)) || saved);
  }, [key, items, path]);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={groupId}
        onClick={() => {
          setOpen(!open);
          try {
            localStorage.setItem(key, String(!open));
          } catch {
            /* optional */
          }
        }}
        className={cn(
          "flex min-h-9 w-full items-center justify-between rounded-lg px-3 text-sm font-medium",
          inactive,
        )}
      >
        {title}
        <ChevronDown
          aria-hidden
          size={15}
          className={cn(
            "motion-safe:transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      <nav
        aria-label={title}
        hidden={!open}
        id={groupId}
        className="mt-1 space-y-0.5"
      >
        {items.map((item) => (
          <NavLink key={item.href} item={item} path={path} />
        ))}
      </nav>
    </div>
  );
}

function SignOut() {
  return (
    <form action="/auth/signout" method="post">
      <button
        type="submit"
        className={cn(
          "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium",
          inactive,
        )}
      >
        <LogOut size={16} aria-hidden /> Sign out
      </button>
    </form>
  );
}

export default function AppNavigation({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const { total } = useChatRealtime();
  const [unreadRequests, setUnreadRequests] = useState(0);
  const [open, setOpen] = useState(false);
  const counts: Record<string, number> = {
    "/messages": total,
    "/requests": unreadRequests,
  };
  const moreActive =
    [...more, ...(isAdmin ? adminItems : [])].some((item) =>
      selectedPage(path, item),
    ) ||
    path === "/partners" ||
    path.startsWith("/partnerships");

  useEffect(() => {
    function update(event: Event) {
      setUnreadRequests((event as CustomEvent<number>).detail);
    }
    window.addEventListener("collabio:unread-requests", update);
    return () => window.removeEventListener("collabio:unread-requests", update);
  }, []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) setOpen(false);
    }
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r bg-[var(--card)] lg:flex">
        <Link href="/dashboard" className="m-4 rounded-lg p-1">
          <Brand />
        </Link>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 pb-4">
          <nav aria-label="Workspace" className="space-y-0.5">
            {primary.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                path={path}
                count={counts[item.href]}
              />
            ))}
          </nav>
          <NavGroup title="More" items={more} path={path} />
          {isAdmin && (
            <NavGroup title="Administration" items={adminItems} path={path} />
          )}
        </div>
        <div className="border-t p-3">
          <SignOut />
        </div>
      </aside>

      <nav
        aria-label="Primary mobile navigation"
        className="mobile-nav fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 border-t bg-[var(--card)] px-2 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {primary
          .filter((item) => item.mobileLabel)
          .map((item) => (
            <NavLink
              key={item.href}
              item={item}
              path={path}
              compact
              count={counts[item.href]}
            />
          ))}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <button
              type="button"
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-xs font-medium",
                moreActive ? active : inactive,
              )}
            >
              <Ellipsis size={19} aria-hidden /> More
            </button>
          </DialogTrigger>
          <DialogContent
            title="More"
            description="Workspace pages and account settings."
            placement="bottom"
            onSwipeClose={() => setOpen(false)}
            className="lg:hidden"
          >
            <nav aria-label="More workspace pages" className="space-y-0.5">
              {[primary[3], ...more].map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  path={path}
                  sheet
                  onClick={() => setOpen(false)}
                />
              ))}
            </nav>
            {isAdmin && (
              <nav
                aria-label="Administration"
                className="mt-4 space-y-0.5 border-t pt-3"
              >
                <h2 className="px-3 text-sm font-semibold">Administration</h2>
                {adminItems.map((item) => (
                  <NavLink
                    key={item.href}
                    item={item}
                    path={path}
                    sheet
                    onClick={() => setOpen(false)}
                  />
                ))}
              </nav>
            )}
            <div className="mt-4 space-y-1 border-t pt-3">
              <ThemeToggle />
              <SignOut />
            </div>
          </DialogContent>
        </Dialog>
      </nav>
    </>
  );
}

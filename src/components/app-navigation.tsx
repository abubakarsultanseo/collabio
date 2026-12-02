"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  Ellipsis,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Brand } from "@/components/app/brand";
import {
  AccountSheet,
  ProfileMenu,
  type MenuProfile,
} from "@/components/app/profile-menu";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import {
  coreNavigation,
  selectedNavigation,
  toolsNavigation as allTools,
  type NavItem,
} from "@/components/app/nav-items";
import { cn } from "@/lib/utils";

const minimum = 200;
const maximum = 360;
const defaultWidth = 240;
const widthKey = "collabio-sidebar-width";
const collapsedKey = "collabio-sidebar-collapsed";
const toolsKey = "collabio-sidebar-tools";

function remember(key: string, value: number | boolean) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* Optional. */
  }
}

function NavLink({
  item,
  path,
  count = 0,
  mode = "desktop",
  onClick,
}: {
  item: NavItem;
  path: string;
  count?: number;
  mode?: "desktop" | "tab" | "sheet";
  onClick?: () => void;
}) {
  const Icon = item.icon;
  const selected = selectedNavigation(path, item.href);
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={selected ? "page" : undefined}
      aria-label={
        count
          ? `${mode === "tab" ? item.mobileLabel : item.label}, ${count} pending`
          : mode === "tab"
            ? item.mobileLabel
            : item.label
      }
      title={item.label}
      className={cn(
        "relative flex min-w-0 items-center rounded-lg text-sm font-medium motion-safe:transition-colors",
        mode === "tab"
          ? "h-14 flex-col justify-center gap-0.5 px-1 text-xs"
          : "gap-2.5 px-2.5",
        mode === "desktop" && "rail-link min-h-9",
        mode === "sheet" && "min-h-11",
        selected
          ? "bg-[var(--brand-soft)] text-[var(--brand-dark)]"
          : "text-[var(--muted)] hover:bg-[var(--canvas)] hover:text-[var(--text)]",
      )}
    >
      <Icon
        size={mode === "tab" ? 19 : 17}
        strokeWidth={1.8}
        className="shrink-0"
        aria-hidden
      />
      <span className={cn("truncate", mode === "desktop" && "rail-label")}>
        {mode === "tab" ? item.mobileLabel : item.label}
      </span>
      {count > 0 && (
        <span
          aria-hidden
          className={cn(
            "rounded-full bg-[var(--brand-soft)] px-1.5 text-xs font-semibold text-[var(--brand-dark)]",
            mode === "tab" ? "absolute right-2 top-1" : "rail-badge ml-auto",
          )}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}

export default function AppNavigation({
  profile,
  pending,
}: {
  profile: MenuProfile;
  pending: number;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [width, setWidth] = useState(defaultWidth);
  const [toolsOpen, setToolsOpen] = useState(true);
  const activeDrag = useRef<AbortController | null>(null);
  const header = useRef<HTMLElement>(null);
  const toolsNavigation = allTools.filter(
    (item) => profile.role === "admin" || item.href !== "/ai-request-creator",
  );
  const toolsActive = toolsNavigation.some((item) =>
    selectedNavigation(path, item.href),
  );
  const mobile = coreNavigation.filter((item) => item.mobileLabel);
  const overflow = coreNavigation.filter((item) => !item.mobileLabel);
  const countFor = (item: NavItem) => (item.href === "/requests" ? pending : 0);

  useEffect(() => {
    const root = document.documentElement;
    setCollapsed(root.dataset.sidebarCollapsed === "true");
    const initialWidth = Number.parseFloat(
      getComputedStyle(root).getPropertyValue("--sidebar-expanded-width"),
    );
    if (Number.isFinite(initialWidth)) setWidth(initialWidth);
    try {
      setToolsOpen(localStorage.getItem(toolsKey) !== "false");
    } catch {
      /* Optional. */
    }
    const frame = requestAnimationFrame(() => {
      root.dataset.sidebarMounted = "true";
    });
    return () => {
      cancelAnimationFrame(frame);
      activeDrag.current?.abort();
      delete root.dataset.sidebarDragging;
    };
  }, []);

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const media = matchMedia("(min-width: 1024px)");
    const close = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false);
    };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);

  function applyWidth(next: number, expandedWidth = width) {
    const root = document.documentElement;
    const rail = next < minimum;
    const expanded = rail
      ? expandedWidth
      : Math.max(minimum, Math.min(maximum, next));
    root.dataset.sidebarCollapsed = String(rail);
    root.style.setProperty("--sidebar-expanded-width", `${expanded}px`);
    setCollapsed(rail);
    setWidth(expanded);
  }

  function saveWidth() {
    const root = document.documentElement;
    remember(collapsedKey, root.dataset.sidebarCollapsed === "true");
    const current = Number.parseFloat(
      getComputedStyle(root).getPropertyValue("--sidebar-expanded-width"),
    );
    if (Number.isFinite(current)) remember(widthKey, current);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    activeDrag.current?.abort();
    const controller = new AbortController();
    activeDrag.current = controller;
    const initialX = event.clientX;
    const pointer = event.pointerId;
    const initialWidth =
      header.current?.getBoundingClientRect().width ?? defaultWidth;
    const root = document.documentElement;
    root.dataset.sidebarDragging = "true";

    const handle = event.currentTarget;
    handle.setPointerCapture(pointer);
    let frame = 0;
    let latestX = initialX;
    function applyPointer() {
      frame = 0;
      applyWidth(Math.round(initialWidth + latestX - initialX), width);
    }
    function move(moveEvent: globalThis.PointerEvent) {
      if (moveEvent.pointerId !== pointer) return;
      latestX = moveEvent.clientX;
      if (!frame) frame = requestAnimationFrame(applyPointer);
    }
    function finish(end: Event) {
      if (end instanceof window.PointerEvent && end.pointerId !== pointer)
        return;
      if (end.type === "pointerup" && end instanceof window.PointerEvent)
        latestX = end.clientX;
      if (frame) cancelAnimationFrame(frame);
      applyPointer();
      controller.abort();
      activeDrag.current = null;
      saveWidth();
    }
    controller.signal.addEventListener(
      "abort",
      () => {
        if (frame) cancelAnimationFrame(frame);
        delete root.dataset.sidebarDragging;
        if (handle.hasPointerCapture(pointer))
          handle.releasePointerCapture(pointer);
      },
      { once: true },
    );
    const options = { signal: controller.signal };
    window.addEventListener("pointermove", move, options);
    window.addEventListener("pointerup", finish, options);
    window.addEventListener("pointercancel", finish, options);
    window.addEventListener("blur", finish, options);
  }

  return (
    <>
      <aside
        ref={header}
        aria-label="Sidebar"
        className="workspace-sidebar fixed inset-y-0 left-0 z-30 hidden min-h-0 flex-col border-r bg-[var(--card)] lg:flex"
      >
        <div className="flex min-h-14 items-center gap-1 px-3">
          <Link
            href="/dashboard"
            className="rail-label min-w-0 flex-1 overflow-hidden rounded-lg"
            aria-label="Collabio dashboard"
          >
            <Brand />
          </Link>
          <button
            type="button"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            data-sidebar-toggle
            className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-[var(--canvas)]"
            onClick={() => {
              applyWidth(collapsed ? width : 64);
              saveWidth();
            }}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} aria-hidden />
            ) : (
              <PanelLeftClose size={18} aria-hidden />
            )}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          <nav aria-label="Workspace" className="space-y-0.5">
            {coreNavigation.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                path={path}
                count={countFor(item)}
              />
            ))}
          </nav>
          <div className="mt-3 border-t pt-2">
            <button
              type="button"
              aria-expanded={toolsOpen || toolsActive}
              aria-controls="sidebar-tools"
              className="rail-label flex min-h-9 w-full items-center justify-between rounded-lg px-2.5 text-sm font-medium text-[var(--muted)] hover:bg-[var(--canvas)]"
              onClick={() => {
                remember(toolsKey, !toolsOpen);
                setToolsOpen(!toolsOpen);
              }}
            >
              Tools{" "}
              <ChevronDown
                size={15}
                aria-hidden
                className={cn((toolsOpen || toolsActive) && "rotate-180")}
              />
            </button>
            <nav
              id="sidebar-tools"
              aria-label="Tools"
              className="space-y-0.5"
              hidden={!collapsed && !toolsOpen && !toolsActive}
            >
              {toolsNavigation.map((item) => (
                <NavLink key={item.href} item={item} path={path} />
              ))}
            </nav>
          </div>
        </div>
        <div className="border-t p-2">
          <ProfileMenu profile={profile} />
        </div>

        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuemin={64}
          aria-valuemax={maximum}
          aria-valuenow={collapsed ? 64 : width}
          aria-valuetext={collapsed ? "Icon rail" : `${width} pixels`}
          className="absolute bottom-0 right-0 top-0 w-2 touch-none select-none cursor-col-resize hover:bg-[var(--brand)] focus-visible:bg-[var(--brand)]"
          onPointerDown={startDrag}
          onDoubleClick={() => {
            applyWidth(defaultWidth);
            saveWidth();
          }}
          onKeyDown={(event) => {
            const current = collapsed ? 64 : width;
            const target = (
              {
                ArrowLeft: collapsed ? 64 : current - 16,
                ArrowRight: collapsed ? minimum : current + 16,
                Home: 64,
                End: maximum,
                Enter: defaultWidth,
              } as Record<string, number>
            )[event.key];
            if (target === undefined) return;
            event.preventDefault();
            applyWidth(target);
            saveWidth();
          }}
        />
      </aside>

      <nav
        aria-label="Primary mobile navigation"
        className="mobile-nav fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 border-t bg-[var(--card)] px-2 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {mobile.map((item) => (
          <NavLink
            key={item.href}
            item={item}
            mode="tab"
            path={path}
            count={countFor(item)}
          />
        ))}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <button
              type="button"
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-xs font-medium",
                [...overflow, ...toolsNavigation].some((item) =>
                  selectedNavigation(path, item.href),
                )
                  ? "bg-[var(--brand-soft)] text-[var(--brand-dark)]"
                  : "text-[var(--muted)]",
              )}
            >
              <Ellipsis size={19} aria-hidden /> More
            </button>
          </DialogTrigger>
          <DialogContent
            title="More"
            description="Workspace tools and account settings."
            placement="bottom"
            onSwipeClose={() => setOpen(false)}
            className="lg:hidden"
          >
            <nav aria-label="More workspace pages">
              {overflow.map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  mode="sheet"
                  path={path}
                  onClick={() => setOpen(false)}
                />
              ))}
            </nav>
            <nav aria-label="Tools" className="mt-4 border-t pt-3">
              <h3 className="px-3 text-sm font-semibold">Tools</h3>
              {toolsNavigation.map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  mode="sheet"
                  path={path}
                  onClick={() => setOpen(false)}
                />
              ))}
            </nav>
            <AccountSheet profile={profile} onNavigate={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
      </nav>
    </>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import {
  adminItems,
  profileItem,
  settingsItem,
  workspaceNav,
} from "@/components/app/nav-items";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SearchItem, WorkspaceSearch } from "@/lib/workspace-search";

type Group = { label: string; items: SearchItem[] };

function readHistory(key: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(saved)
      ? saved
          .filter((item): item is string => typeof item === "string")
          .slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

export function CommandMenu({
  isAdmin,
  userId,
}: {
  isAdmin: boolean;
  userId: string;
}) {
  const key = `collabio:search-history:${userId}`;
  const router = useRouter();
  const path = usePathname();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const [history, setHistory] = useState<string[]>([]);
  const [result, setResult] = useState<{
    query: string;
    data: WorkspaceSearch;
  }>();
  const term = query.trim().slice(0, 80);
  const matching = result?.query === term ? result.data : undefined;
  const pages = [
    ...workspaceNav(isAdmin),
    profileItem,
    ...(isAdmin ? [settingsItem, ...adminItems] : []),
  ];
  const pageMatches = term
    ? pages
        .filter((item) =>
          `${item.label} ${item.href}`
            .toLowerCase()
            .includes(term.toLowerCase()),
        )
        .map((item) => ({ id: item.href, label: item.label, href: item.href }))
    : [];
  const groups: Group[] = [
    { label: "Requests", items: matching?.requests ?? [] },
    { label: "Partners", items: matching?.partners ?? [] },
    { label: "Pages and tools", items: pageMatches },
  ];
  const options = groups.flatMap((group) => group.items);

  useEffect(() => setHistory(readHistory(key)), [key]);

  useEffect(() => {
    setOpen(false);
    setQuery("");
    setActive(-1);
  }, [path]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  useEffect(() => {
    function shortcut(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || event.repeat) return;
      const focused = event.target;
      const editing =
        focused instanceof HTMLElement &&
        (focused.isContentEditable ||
          !!focused.closest("input, textarea, select"));
      const command =
        (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      // Requests keeps its existing slash shortcut for the table search.
      const slash =
        path !== "/requests" &&
        event.key === "/" &&
        !editing &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !document.querySelector('[role="dialog"]');
      if (!command && !slash) return;
      event.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => input.current?.focus());
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [path]);

  useEffect(() => {
    if (!open || !term) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/search?${new URLSearchParams({ q: term })}`,
          { signal: controller.signal, cache: "no-store" },
        );
        if (!response.ok) throw new Error("Search failed.");
        const data: WorkspaceSearch = await response.json();
        if (!controller.signal.aborted) {
          setActive(-1);
          setResult({ query: term, data });
        }
      } catch {
        if (!controller.signal.aborted)
          setResult({
            query: term,
            data: { requests: [], partners: [], unavailable: true },
          });
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, term]);

  function save(next: string[]) {
    setHistory(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Optional. */
    }
  }

  function remember() {
    if (term)
      save(
        [
          term,
          ...history.filter(
            (item) => item.toLowerCase() !== term.toLowerCase(),
          ),
        ].slice(0, 8),
      );
  }

  function close(restoreFocus: boolean) {
    if (restoreFocus) {
      if (trigger.current?.offsetParent) trigger.current.focus();
      else input.current?.focus();
    }
    setOpen(false);
    setActive(-1);
  }

  function setSearch(value: string) {
    setActive(-1);
    setQuery(value);
    setOpen(true);
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
    if (
      event.target !== input.current ||
      !open ||
      event.nativeEvent.isComposing
    )
      return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault();
      const next =
        active < 0
          ? event.key === "ArrowDown"
            ? 0
            : options.length - 1
          : (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) %
            options.length;
      setActive(next);
      document
        .getElementById(`${listId}-${next}`)
        ?.scrollIntoView({ block: "nearest" });
    }
    if (event.key === "Enter" && term) {
      event.preventDefault();
      remember();
      const item = options[active] ?? options[0];
      if (item) {
        router.push(item.href);
        close(false);
      }
    }
  }

  return (
    <div
      ref={root}
      className="min-w-0 sm:relative sm:mr-auto sm:w-full sm:max-w-xl"
      onKeyDown={keyDown}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <Button
        ref={trigger}
        type="button"
        variant="ghost"
        size="icon"
        className="sm:hidden"
        title="Search (Ctrl or Command + K)"
        aria-label="Open workspace search"
        aria-expanded={open}
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => input.current?.focus());
        }}
      >
        <Search size={18} aria-hidden />
      </Button>
      <div
        className={cn(
          "min-w-0 sm:block",
          open
            ? "absolute inset-x-0 top-0 z-30 bg-[var(--card)] p-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:static sm:p-0"
            : "hidden",
        )}
      >
        <div className="relative flex min-w-0 items-center gap-2">
          <Search
            size={17}
            className="pointer-events-none absolute left-3 text-[var(--muted)]"
            aria-hidden
          />
          <input
            ref={input}
            type="text"
            inputMode="search"
            role="combobox"
            aria-label="Search workspace"
            aria-expanded={open}
            aria-autocomplete="list"
            aria-controls={open && term ? listId : undefined}
            aria-activedescendant={
              active >= 0 && options[active] ? `${listId}-${active}` : undefined
            }
            autoComplete="off"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search requests, partners, pages…"
            className="h-10 min-w-0 flex-1 rounded-lg border bg-[var(--input)] pl-9 pr-9 text-sm outline-none focus:ring-2 focus:ring-[var(--focus-ring)] lg:pr-24"
          />
          {query ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Clear search"
              title="Clear search"
              className="absolute right-14 sm:right-0"
              onClick={() => {
                setSearch("");
                input.current?.focus();
              }}
            >
              <X size={16} aria-hidden />
            </Button>
          ) : (
            <kbd
              aria-hidden
              className="pointer-events-none absolute right-3 hidden rounded border px-1.5 text-xs text-[var(--muted)] lg:block"
            >
              Ctrl / ⌘ K
            </kbd>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="sm:hidden"
            aria-label="Close search"
            title="Close search"
            onClick={() => close(true)}
          >
            <X size={19} aria-hidden />
          </Button>
        </div>
        {open && (
          <section
            aria-label={term ? "Workspace search results" : "Recent searches"}
            className="os-card absolute inset-x-2 top-full z-30 mt-1 max-h-[min(68dvh,30rem)] overflow-y-auto overscroll-contain p-2 shadow-md sm:inset-x-0"
          >
            {!term ? (
              <>
                <div className="flex items-center justify-between gap-2 px-2">
                  <h2 className="text-sm font-semibold">Recent searches</h2>
                  {history.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        save([]);
                        input.current?.focus();
                      }}
                    >
                      Clear all
                    </Button>
                  )}
                </div>
                {history.length ? (
                  <ul>
                    {history.map((item) => (
                      <li
                        key={item}
                        className="flex min-w-0 items-center gap-2"
                      >
                        <button
                          type="button"
                          className="min-h-11 min-w-0 flex-1 truncate rounded-lg px-2 text-left text-sm hover:bg-[var(--canvas)]"
                          onClick={() => {
                            setSearch(item);
                            input.current?.focus();
                          }}
                        >
                          {item}
                        </button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove search: ${item}`}
                          title="Remove search"
                          onClick={() => {
                            save(history.filter((value) => value !== item));
                            input.current?.focus();
                          }}
                        >
                          <X size={14} aria-hidden />
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="p-2 text-sm text-[var(--muted)]">
                    No recent searches.
                  </p>
                )}
              </>
            ) : (
              <>
                <div id={listId} role="listbox" aria-label="Search matches">
                  {groups
                    .filter((group) => group.items.length)
                    .map((group) => (
                      <div
                        role="group"
                        aria-label={group.label}
                        key={group.label}
                        className="mb-2"
                      >
                        <p
                          aria-hidden
                          className="px-2 pt-1 text-xs font-semibold text-[var(--muted)]"
                        >
                          {group.label}
                        </p>
                        {group.items.map((item) => {
                          const index = options.indexOf(item);
                          return (
                            <Link
                              key={item.id}
                              id={`${listId}-${index}`}
                              role="option"
                              aria-selected={index === active}
                              tabIndex={-1}
                              href={item.href}
                              onFocus={() => setActive(index)}
                              onClick={() => {
                                remember();
                                close(false);
                              }}
                              className="grid min-h-11 gap-0.5 rounded-lg px-2 py-2 text-sm hover:bg-[var(--canvas)] aria-selected:bg-[var(--brand-soft)]"
                            >
                              <span className="truncate font-medium">
                                {item.label}
                              </span>
                              {item.detail && (
                                <span className="truncate text-xs text-[var(--muted)]">
                                  {item.detail}
                                </span>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    ))}
                </div>
                {!matching && (
                  <div
                    role="status"
                    aria-label="Searching workspace"
                    className="m-2 h-8 rounded-lg bg-[var(--canvas)] motion-safe:animate-pulse"
                  />
                )}
                {matching?.unavailable && (
                  <p role="status" className="p-2 text-sm text-[var(--muted)]">
                    Some search results are unavailable.
                  </p>
                )}
                {matching && !matching.unavailable && !options.length && (
                  <p role="status" className="p-2 text-sm text-[var(--muted)]">
                    No matches found.
                  </p>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

"use client";
import { CheckLiveLinks } from "@/components/requests/check-live-links";
import { useChatRealtime } from "@/components/chat/chat-realtime";
import {
  copyPlainText,
  copyRequestPreferences,
} from "@/components/requests/copy-request-button";
import {
  CheckLinkButton,
  LinkHealthBadge,
} from "@/components/requests/link-health-controls";
import { shareRequest } from "@/lib/share-request";
import { Avatar } from "@/components/app/avatar";
import { useToast } from "@/components/app/toast";
import Link from "next/link";
import dynamic from "next/dynamic";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { StatusBadge, formatStatus } from "@/components/status-badge";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRequestChat } from "@/components/chat/use-request-chat";
import {
  Eye,
  StickyNote,
  FileSpreadsheet,
  Inbox,
  MessageSquare,
  Ellipsis,
  Pencil,
  Search,
  SlidersHorizontal,
  WandSparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  isDocumentRequest,
  requestLabel,
  requestTypes,
} from "@/lib/request-content";
import { EmptyState } from "@/components/app/empty-state";
import {
  InlineStatus,
  placementDomain,
} from "@/components/requests/request-tools";
import {
  requestStatuses,
  requestViews,
  matchesRequestView,
  type RequestView,
} from "@/lib/request-statuses";
import {
  ExchangeBalance,
  useExchangeOverview,
  refreshExchangeOverview,
} from "@/components/requests/exchange-controls";
import { RequestRowSummary } from "@/components/requests/request-row-summary";
import { cn } from "@/lib/utils";

import {
  requestCacheDuration,
  saveRequestPage,
  useRequestListCache,
  type Cursor,
  type InitialRequestList,
  type RequestRow as Row,
  type Workspace,
} from "@/components/requests/request-list-cache";

type Filters = {
  type: string;
  direction: string;
  partnershipId: string;
  createdFrom: string;
  createdTo: string;
};
const emptyFilters: Filters = {
  type: "",
  direction: "",
  partnershipId: "",
  createdFrom: "",
  createdTo: "",
};
type Preset = {
  name: string;
  search: string;
  status: string;
  filters: Filters;
};

function isPreset(value: unknown): value is Preset {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Preset>;
  return (
    typeof item.name === "string" &&
    typeof item.search === "string" &&
    typeof item.status === "string" &&
    !!item.filters &&
    Object.keys(emptyFilters).every(
      (key) => typeof item.filters?.[key as keyof Filters] === "string",
    )
  );
}

function displayDate(value: string) {
  return new Date(value).toLocaleString("en-PK", { timeZone: "Asia/Karachi" });
}

const NewRequestDrawer = dynamic(
  () => import("@/components/requests/new-request-drawer"),
);

const RequestDetails = dynamic(
  () => import("@/components/requests/request-details-panel"),
  {
    loading: () => (
      <p
        role="status"
        className="fixed bottom-4 right-4 z-50 rounded-lg bg-[var(--card)] p-4 text-sm shadow-lg"
      >
        Opening request…
      </p>
    ),
  },
);
const EditRequestForm = dynamic(
  () => import("@/components/requests/edit-request-form"),
  {
    loading: () => (
      <p role="status" className="text-sm text-[var(--muted)]">
        Loading editor…
      </p>
    ),
  },
);

export default function RequestListWorkspace({
  scope,
  title,
  initialRequestId,
  initial,
  unified = false,
  initialStatusGroup,
  initialChoices,
  onPartnerChange,
  activePartnerId,
}: {
  scope: "inbox" | "sent" | "pending" | "overdue";
  title: string;
  initialRequestId?: string;
  initial?: InitialRequestList;
  unified?: boolean;
  initialStatusGroup?: RequestView;
  initialChoices?: Workspace[];
  onPartnerChange?: (id: string) => void;
  activePartnerId?: string;
}) {
  const notify = useToast();
  const { preferences } = useChatRealtime();
  const cache = useRequestListCache();
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [rows, setRows] = useState<Row[]>(initial?.page?.requests ?? []);
  const [workspaces, setWorkspaces] = useState<Workspace[]>(
    initialChoices ?? cache.workspaces ?? [],
  );
  const [workspacesError, setWorkspacesError] = useState(false);
  const [workspaceAttempt, setWorkspaceAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [partnerSearch, setPartnerSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [compact, setCompact] = useState(false);
  const [bulkStatus, setBulkStatus] = useState("");
  const [healthFilter, setHealthFilter] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const directionList = scope === "inbox" || scope === "sent";
  const [view, setView] = useState<RequestView>(initialStatusGroup ?? "all");
  const [filters, setFilters] = useState<Filters>({
    ...emptyFilters,
    partnershipId: activePartnerId ?? initial?.partnershipId ?? "",
  });
  const exchange = useExchangeOverview(
    directionList ? filters.partnershipId : "",
  );
  const params = new URLSearchParams({
    scope,
    view,
    paged: "1",
    fields: "summary",
  });
  if (search.trim()) params.set("q", search.trim());
  if (status) params.set("status", status);
  if (healthFilter) params.set("health", healthFilter);
  if (filters.type) params.set("type", filters.type);
  if (filters.direction) params.set("direction", filters.direction);
  if (filters.partnershipId) params.set("partnershipId", filters.partnershipId);
  if (filters.createdFrom) params.set("createdFrom", filters.createdFrom);
  if (filters.createdTo) params.set("createdTo", filters.createdTo);
  const queryKey = params.toString();
  const [loadedKey, setLoadedKey] = useState(
    initial?.page &&
      (initial.partnershipId ?? "") === filters.partnershipId &&
      (initial.view ?? "all") === view
      ? queryKey
      : "",
  );
  const matchingRows = (
    loadedKey === queryKey
      ? rows
      : (cache.pages.get(queryKey)?.page.requests ?? [])
  ).filter(
    (row) =>
      (!filters.partnershipId ||
        row.partnership_id === filters.partnershipId) &&
      (!status || row.status === status) &&
      matchesRequestView(row.status, scope === "pending" ? "pending" : view),
  );
  const selectedPartner = workspaces.find(
    (item) => item.id === filters.partnershipId,
  );
  const partnerName =
    selectedPartner?.counterpart_name ??
    selectedPartner?.name ??
    "Selected partner";
  const selectedRows = matchingRows.filter((row) => selected.includes(row.id));
  const { counts: unreadChats, openRequestChat } = useRequestChat(matchingRows);
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [details, setDetails] = useState<{
    row: Row;
    mode: "view" | "note";
  } | null>(null);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [presetName, setPresetName] = useState("");
  const [presetOpen, setPresetOpen] = useState(false);
  const [loading, setLoading] = useState(!initial);
  const [loadError, setLoadError] = useState(initial?.error ?? "");
  const [paging, setPaging] = useState(false);
  const [nextPage, setNextPage] = useState<Cursor | null>(
    initial?.page?.nextPage ?? null,
  );
  const listRequest = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const [opening, setOpening] = useState<{
    row: Row;
    mode: "view" | "note" | "edit";
    error?: string;
  } | null>(null);
  const firstList = useRef(initial);
  const mutation = useRef(false);
  const marking = useRef(new Set<string>());
  const recentEdits = useRef(new Map<string, Partial<Row> | null>());
  const previousSearch = useRef("");
  const presetKey = `collabio-request-filters:${scope}`;

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(
        localStorage.getItem(presetKey) ?? "[]",
      );
      setPresets(Array.isArray(saved) ? saved.filter(isPreset) : []);
    } catch {
      setPresets([]);
    }
  }, [presetKey]);

  function savePresets(next: Preset[]) {
    try {
      localStorage.setItem(presetKey, JSON.stringify(next));
      setPresets(next);
    } catch {
      notify("Could not save filters on this device.", "error");
    }
  }

  function reset() {
    setSearch("");
    setStatus("");
    setHealthFilter("");
    setView("all");
    setFilters({
      ...emptyFilters,
      partnershipId: directionList ? filters.partnershipId : "",
    });
  }
  useEffect(() => {
    if (initialChoices || (!directionList && !advanced)) return;
    function fetchWorkspaces() {
      if (cache.workspaces) {
        setWorkspaces(cache.workspaces);
        return;
      }
      setWorkspacesError(false);
      cache.workspaceRequest ??= fetch("/api/partnerships", {
        cache: "no-store",
      })
        .then(async (response) => {
          if (!response.ok) throw new Error("Could not load partners.");
          const data = await response.json();
          cache.workspaces = data.partnerships ?? [];
          return cache.workspaces!;
        })
        .finally(() => {
          cache.workspaceRequest = undefined;
        });
      void cache.workspaceRequest.then(setWorkspaces, () =>
        setWorkspacesError(true),
      );
    }
    fetchWorkspaces();
  }, [advanced, cache, directionList, initialChoices, workspaceAttempt]);

  useEffect(() => {
    if (!directionList || filters.partnershipId || !workspaces.length) return;
    let remembered = "";
    try {
      remembered = localStorage.getItem("collabio:last-partnership") ?? "";
    } catch {
      /* storage optional */
    }
    const selected =
      workspaces.find((item) => item.id === remembered)?.id ?? workspaces[0].id;
    setFilters((current) => ({ ...current, partnershipId: selected }));
    const url = new URL(window.location.href);
    url.searchParams.set("partner", selected);
    window.history.replaceState(null, "", url);
    void fetch("/api/preferences/last-partnership", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partnershipId: selected }),
    });
  }, [directionList, filters.partnershipId, workspaces]);

  const changePartner = useCallback(
    (id: string) => {
      setFilters((current) => ({ ...current, partnershipId: id }));
      setSelected([]);
      onPartnerChange?.(id);
      try {
        localStorage.setItem("collabio:last-partnership", id);
      } catch {
        /* optional */
      }
      const url = new URL(window.location.href);
      url.searchParams.set("partner", id);
      url.searchParams.delete("request");
      window.history.pushState(null, "", url);
      void fetch("/api/preferences/last-partnership", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnershipId: id }),
      });
    },
    [onPartnerChange],
  );
  useEffect(() => {
    try {
      setCompact(
        localStorage.getItem("collabio:request-density") === "compact",
      );
    } catch {
      /* optional */
    }
    if (!unified) return;
    function shortcut(event: KeyboardEvent) {
      const target = event.target;
      if (
        event.defaultPrevented ||
        document.querySelector('[role="dialog"]') ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        (target instanceof HTMLElement &&
          (target.isContentEditable ||
            target.closest("input, textarea, select, button")))
      )
        return;
      if (event.key.toLowerCase() === "n" && filters.partnershipId) {
        event.preventDefault();
        setDrawer(true);
      }
      if (event.key === "/") {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    function restore() {
      const id =
        new URLSearchParams(location.search).get("partner") ??
        initial?.partnershipId;
      if (
        id &&
        (!initialChoices || initialChoices.some((item) => item.id === id))
      ) {
        setFilters((current) => ({ ...current, partnershipId: id }));
        onPartnerChange?.(id);
      }
    }
    const url = new URL(location.href);
    const id = url.searchParams.get("partner");
    if (id && id !== initial?.partnershipId) restore();
    if (
      filters.partnershipId &&
      (!id ||
        (initialChoices && !initialChoices.some((item) => item.id === id)))
    ) {
      url.searchParams.set("partner", filters.partnershipId);
      history.replaceState(null, "", url);
      try {
        localStorage.setItem(
          "collabio:last-partnership",
          filters.partnershipId,
        );
      } catch {
        /* optional */
      }
    }
    window.addEventListener("keydown", shortcut);
    window.addEventListener("popstate", restore);
    return () => {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener("popstate", restore);
    };
  }, [
    filters.partnershipId,
    initial?.partnershipId,
    initialChoices,
    onPartnerChange,
    unified,
  ]);

  const load = useCallback(
    async (cursor?: Cursor, force = false) => {
      listRequest.current?.abort();
      const controller = new AbortController();
      listRequest.current = controller;
      setLoadError("");
      if (cursor) setPaging(true);
      else {
        setPaging(false);
        const saved = cache.pages.get(queryKey);
        if (saved) {
          setRows(saved.page.requests);
          setNextPage(saved.page.nextPage);
          setLoadedKey(queryKey);
          if (!force && Date.now() - saved.at < requestCacheDuration) {
            setLoading(false);
            return;
          }
        } else {
          setNextPage(null);
        }
        setLoading(true);
      }

      if (!cursor) recentEdits.current.clear();
      const requestParams = new URLSearchParams(queryKey);
      if (cursor) {
        requestParams.set("beforeAt", cursor.at);
        requestParams.set("beforeId", cursor.id);
      }
      try {
        const response = await fetch(`/api/requests?${requestParams}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          if ([401, 403].includes(response.status)) {
            cache.pages.clear();
            setRows([]);
            setNextPage(null);
          }
          throw new Error(data.error ?? "Could not load requests.");
        }
        const patched = ((data.requests ?? []) as Row[]).flatMap((row) => {
          const edit = recentEdits.current.get(row.id);
          return edit === null ? [] : [{ ...row, ...edit }];
        });
        const nextPage = data.nextPage ?? null;
        if (cursor) {
          setRows((current) => {
            const ids = new Set(current.map((row) => row.id));
            return [...current, ...patched.filter((row) => !ids.has(row.id))];
          });
        } else {
          setRows(patched);
          saveRequestPage(cache, queryKey, { requests: patched, nextPage });
        }
        setLoadedKey(queryKey);
        setNextPage(nextPage);
      } catch (caught) {
        if (!controller.signal.aborted)
          setLoadError(
            caught instanceof Error
              ? caught.message
              : "Could not load requests.",
          );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setPaging(false);
        }
      }
    },
    [cache, queryKey],
  );

  useEffect(() => {
    const seeded = firstList.current;
    firstList.current = undefined;
    if (
      seeded?.page &&
      (seeded.partnershipId ?? "") === filters.partnershipId &&
      (seeded.view ?? "all") === view &&
      seeded.at >= cache.invalidatedAt &&
      !cache.pages.has(queryKey)
    )
      cache.pages.set(queryKey, { page: seeded.page, at: seeded.at });
    const changedSearch = previousSearch.current !== search;
    previousSearch.current = search;
    if (
      (unified && !filters.partnershipId) ||
      (seeded?.error && !cache.pages.has(queryKey))
    )
      return;
    if (!changedSearch) void load();
    const timer = changedSearch
      ? window.setTimeout(() => void load(), 200)
      : undefined;
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      listRequest.current?.abort();
    };
  }, [cache, filters.partnershipId, load, queryKey, search, unified, view]);

  useEffect(() => () => detailRequest.current?.abort(), []);

  const invalidateLists = useCallback(() => {
    cache.pages.clear();
    cache.invalidatedAt = Date.now();
  }, [cache]);

  const mergeRow = useCallback(
    (patch: Partial<Row> & { id: string }) => {
      invalidateLists();
      recentEdits.current.set(patch.id, {
        ...recentEdits.current.get(patch.id),
        ...patch,
      });
      setRows((current) =>
        current.map((item) =>
          item.id === patch.id ? { ...item, ...patch } : item,
        ),
      );
      setEditing((current) =>
        current?.id === patch.id ? { ...current, ...patch } : current,
      );
    },
    [invalidateLists],
  );

  useEffect(() => {
    function onUpdate(event: Event) {
      mergeRow((event as CustomEvent<{ id: string; status: string }>).detail);
    }
    window.addEventListener("collabio:request-updated", onUpdate);
    return () =>
      window.removeEventListener("collabio:request-updated", onUpdate);
  }, [mergeRow]);

  const markSeen = useCallback(
    async (row: Row) => {
      if (row.import_key || row.first_viewed_at || marking.current.has(row.id))
        return;
      marking.current.add(row.id);
      try {
        const response = await fetch("/api/requests", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: row.id, markSeen: true }),
        });
        if (response.ok) {
          const data = await response.json();
          if (data.request) {
            // Only apply the automatic transition if the user has not changed status.
            const { status, ...viewed } = data.request;
            mergeRow(viewed);
            if (status === "seen") {
              const transition = (item: Row) =>
                item.id === row.id && item.status === "new_request"
                  ? { ...item, status }
                  : item;
              setRows((current) => current.map(transition));
              setEditing((current) =>
                current ? transition(current) : current,
              );
            }
          }
        }
      } finally {
        marking.current.delete(row.id);
      }
    },
    [mergeRow],
  );

  useEffect(() => {
    if (!initialRequestId) return;
    const controller = new AbortController();
    async function loadRequest() {
      const params = new URLSearchParams({ requestId: initialRequestId! });
      try {
        const response = await fetch(`/api/requests?${params}`, {
          signal: controller.signal,
        });
        const result = await response.json();
        if (controller.signal.aborted) return;
        const row = result.requests?.[0] as Row | undefined;
        if (!response.ok || !row)
          throw new Error("This request is unavailable in your workspace.");
        setDetails({ row, mode: "view" });
        if (row.isReceiver) void markSeen(row).catch(() => {});
      } catch (error) {
        if (!controller.signal.aborted)
          notify(
            error instanceof Error ? error.message : "Could not open request.",
            "error",
          );
      }
    }
    void loadRequest();
    return () => controller.abort();
  }, [initialRequestId, markSeen, notify]);

  async function update(
    row: Row,
    body: Record<string, unknown>,
    form?: HTMLFormElement,
  ) {
    if (mutation.current) return false;
    mutation.current = true;
    setBusy(row.id);
    try {
      const response = await fetch("/api/requests", {
        method: "PATCH",
        ...(form
          ? (
              await import("@/components/requests/request-content-fields")
            ).requestFormBody(form, { id: row.id })
          : {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: row.id, ...body }),
            }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "Could not update request.");
      if (data.request) mergeRow(data.request);
      refreshExchangeOverview();
      notify(body.status ? "Status saved." : "Request updated.");
      return true;
    } catch (caught) {
      notify(
        caught instanceof Error ? caught.message : "Could not update request.",
        "error",
      );
      return false;
    } finally {
      setBusy(null);
      mutation.current = false;
    }
  }
  async function remove(row: Row) {
    if (mutation.current) return;
    mutation.current = true;
    setBusy(row.id);
    try {
      const response = await fetch("/api/requests", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "Could not delete request.");
      setDeleteTarget(null);
      refreshExchangeOverview();
      notify(`Request #${row.request_code} deleted.`);
      invalidateLists();
      recentEdits.current.set(row.id, null);
      setRows((current) => current.filter((item) => item.id !== row.id));
    } catch (caught) {
      notify(
        caught instanceof Error ? caught.message : "Could not delete request.",
        "error",
      );
    } finally {
      setBusy(null);
      mutation.current = false;
    }
  }
  const exportQuery = new URLSearchParams({ scope, view, format: "xlsx" });
  if (status) exportQuery.set("status", status);
  if (search.trim()) exportQuery.set("q", search.trim());
  if (filters.type) exportQuery.set("type", filters.type);
  if (filters.direction) exportQuery.set("direction", filters.direction);
  if (filters.partnershipId)
    exportQuery.set("partnershipId", filters.partnershipId);
  if (filters.createdFrom) exportQuery.set("createdFrom", filters.createdFrom);
  if (filters.createdTo) exportQuery.set("createdTo", filters.createdTo);
  const activeRow = editing;
  const rowAction = "h-auto rounded-md px-2 py-1";
  const overdue = (row: Row) =>
    !["live", "cancelled", "removed", "rejected"].includes(row.status) &&
    (row.was_overdue ||
      row.status === "overdue" ||
      (!row.import_key &&
        new Date(row.deadline_at) < new Date() &&
        !row.first_viewed_at));

  async function openRequest(
    row: Row,
    mode: "view" | "note" | "edit" = "view",
  ) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setOpening({ row, mode });
    try {
      const response = await fetch(
        `/api/requests?${new URLSearchParams({ requestId: row.id })}`,
        {
          cache: "no-store",
          signal: controller.signal,
        },
      );
      const data = await response.json();
      if (controller.signal.aborted) return;
      const full = data.requests?.[0] as Row | undefined;
      if (!response.ok || !full)
        throw new Error(data.error ?? "This request is unavailable.");
      setOpening(null);
      if (mode === "edit" && full.canManage) setEditing(full);
      else if (mode !== "edit") {
        setDetails({ row: full, mode });
        if (mode === "view" && full.isReceiver)
          void markSeen(full).catch(() => {});
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setOpening({
          row,
          mode,
          error:
            error instanceof Error
              ? error.message
              : "Could not open the request.",
        });
    }
  }

  function chatButton(row: Row, className: string) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(rowAction, className)}
        onClick={() => openRequestChat(row)}
      >
        <MessageSquare size={12} aria-hidden /> Chat
        {unreadChats[row.id] > 0 && (
          <span
            className="rounded-full bg-[var(--brand-soft)] px-1.5 text-[var(--brand-dark)]"
            aria-label={`${unreadChats[row.id]} unread messages`}
          >
            {unreadChats[row.id]}
          </span>
        )}
      </Button>
    );
  }

  function rowShare(row: Row) {
    return {
      request: row,
      partner:
        (row.isReceiver ? row.sender : row.receiver)?.full_name ?? partnerName,
    };
  }

  async function copySingle(row: Row) {
    try {
      const response = await fetch(`/api/requests?requestId=${row.id}`);
      const data = await response.json();
      if (!response.ok || !data.requests?.[0])
        throw new Error("Could not load request.");
      await copyPlainText(
        shareRequest(
          data.requests[0],
          rowShare(row).partner,
          copyRequestPreferences(),
          preferences.timezone,
        ),
      );
      notify("Copied.");
    } catch {
      notify("Could not copy request.", "error");
    }
  }

  function rowActions(row: Row) {
    return (
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={rowAction}
          onClick={() => void openRequest(row)}
        >
          <Eye size={12} aria-hidden /> View
        </Button>
        {chatButton(row, "")}
        <CheckLinkButton
          id={row.id}
          onChecked={(link_health) => {
            mergeRow({ id: row.id, link_health });
            if (link_health.auto_detected_live && row.status !== "live")
              void load(undefined, true);
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={rowAction}
          onClick={() => void copySingle(row)}
        >
          Copy
        </Button>
        <Menu.Root>
          <Menu.Trigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className={rowAction}
              aria-label={`More actions for request #${row.request_code}`}
            >
              <Ellipsis size={16} aria-hidden />
            </Button>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content
              align="end"
              sideOffset={4}
              className="z-50 min-w-36 rounded-lg border border-[var(--border)] bg-[var(--card)] p-1 text-sm shadow-lg"
            >
              <Menu.Item
                className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 outline-none data-[highlighted]:bg-[var(--canvas)]"
                onSelect={() => void openRequest(row, "note")}
              >
                <StickyNote size={14} aria-hidden /> Add note
              </Menu.Item>
              <Menu.Item asChild>
                <Link
                  className="flex cursor-pointer rounded px-2 py-2 outline-none data-[highlighted]:bg-[var(--canvas)]"
                  href={`/domain-history?domain=${encodeURIComponent(placementDomain(row.placement_page_url))}`}
                >
                  History for this domain
                </Link>
              </Menu.Item>
              {row.canManage && (
                <>
                  <Menu.Item
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 outline-none data-[highlighted]:bg-[var(--canvas)]"
                    disabled={busy !== null}
                    onSelect={() => void openRequest(row, "edit")}
                  >
                    <Pencil size={14} aria-hidden /> Edit
                  </Menu.Item>
                  <Menu.Item
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-[var(--red)] outline-none data-[highlighted]:bg-[var(--danger-bg)]"
                    disabled={busy !== null}
                    onSelect={() => setDeleteTarget(row)}
                  >
                    <Trash2 size={14} aria-hidden /> Delete
                  </Menu.Item>
                </>
              )}
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      </div>
    );
  }

  function rowStatus(row: Row) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <InlineStatus
          status={row.status}
          enabled={row.canChangeStatus}
          busy={busy !== null}
          guestPost={row.request_type === "guest_post"}
          liveUrl={row.live_url}
          onSave={(status, reason, liveUrl) =>
            update(row, { status, reason, liveUrl })
          }
        />
        {overdue(row) && row.status !== "overdue" && (
          <span className="ml-1">
            <StatusBadge status="overdue" />
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="page-enter mx-auto max-w-7xl space-y-5">
      {!unified && (
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              {directionList ? "Requests" : title}
            </h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Search, review, and update requests shared with your partners.
            </p>
          </div>
          {directionList && (
            <Link
              href="/requests/format"
              className={buttonVariants({ variant: "outline" })}
            >
              <WandSparkles size={16} aria-hidden />
              Format Request
            </Link>
          )}
        </header>
      )}

      {directionList && !unified && (
        <nav
          aria-label="Request direction"
          className="flex gap-5 border-b border-[var(--border)]"
        >
          {[
            { key: "inbox", label: "Received" },
            { key: "sent", label: "Sent" },
          ].map((tab) => (
            <Link
              key={tab.key}
              href={`/requests/${tab.key}${filters.partnershipId ? `?partner=${filters.partnershipId}` : ""}`}
              aria-current={scope === tab.key ? "page" : undefined}
              className={cn(
                "border-b-2 px-2 pb-2 text-sm font-semibold",
                scope === tab.key
                  ? "border-[var(--brand)] text-[var(--brand-dark)]"
                  : "border-transparent text-[var(--muted)] hover:text-[var(--text)]",
              )}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      )}
      {unified && selectedPartner && (
        <div className="flex min-w-0 items-center justify-center gap-2.5 py-1">
          <Avatar
            name={partnerName}
            url={selectedPartner.avatar_url}
            className="size-9 text-sm"
          />
          <p className="min-w-0 break-words font-semibold">{partnerName}</p>
        </div>
      )}
      {directionList && workspaces.length > (unified ? 1 : 0) && (
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Partner"
        >
          {workspaces.length === 1 ? (
            <strong>{partnerName}</strong>
          ) : workspaces.length <= 6 ? (
            workspaces.map((party) => (
              <Button
                key={party.id}
                type="button"
                size="sm"
                variant={
                  party.id === filters.partnershipId ? "default" : "outline"
                }
                aria-pressed={party.id === filters.partnershipId}
                onClick={() => changePartner(party.id)}
              >
                <Avatar
                  name={party.counterpart_name ?? party.name}
                  url={party.avatar_url}
                  className="size-5 text-[9px]"
                />
                {party.counterpart_name ?? party.name}
                {!!party.unread && (
                  <span
                    className="rounded-full bg-[var(--canvas)] px-1.5 text-[var(--text)]"
                    aria-label={`${party.unread} new requests`}
                  >
                    {party.unread}
                  </span>
                )}
              </Button>
            ))
          ) : (
            <div className="flex w-full flex-wrap gap-2">
              <Input
                aria-label="Find a partner"
                placeholder="Find a partner"
                value={partnerSearch}
                onChange={(event) => setPartnerSearch(event.target.value)}
                className="max-w-48"
              />
              <Select
                aria-label="Partner"
                className="max-w-60"
                value={filters.partnershipId}
                onChange={(event) => changePartner(event.target.value)}
              >
                {workspaces
                  .filter(
                    (party) =>
                      party.id === filters.partnershipId ||
                      (party.counterpart_name ?? party.name)
                        .toLowerCase()
                        .includes(partnerSearch.toLowerCase()),
                  )
                  .map((party) => (
                    <option key={party.id} value={party.id}>
                      {party.counterpart_name ?? party.name}
                    </option>
                  ))}
              </Select>
            </div>
          )}
        </div>
      )}
      {unified && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {filters.partnershipId && directionList && (
            <CheckLiveLinks
              key={`${scope}:${filters.partnershipId}`}
              partner={filters.partnershipId}
              partnerName={partnerName}
              direction={scope === "sent" ? "sent" : "received"}
              onFinish={() => {
                invalidateLists();
                void load(undefined, true);
              }}
            />
          )}
          <div className="ml-auto flex flex-wrap gap-2">
            <Link
              href={`/requests/bring-your-sheet?partner=${filters.partnershipId}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Bring your old sheet
            </Link>
            <Link
              href="/requests/format"
              className={buttonVariants({ variant: "outline" })}
            >
              Format Request
            </Link>
            <Button
              disabled={!filters.partnershipId}
              onClick={() => setDrawer(true)}
            >
              + New Request
            </Button>
          </div>
        </div>
      )}
      {unified && filters.partnershipId && (
        <details className="os-card p-3 text-sm">
          <summary className="cursor-pointer font-semibold">
            {exchange?.overview
              ? `You owe ${exchange.overview.balance.giveDue} · ${partnerName} owes ${exchange.overview.balance.receiveDue}`
              : "Exchange balance"}
          </summary>
          <div className="mt-3">
            <ExchangeBalance
              overview={exchange?.overview}
              error={exchange?.error}
              showExchanges
            />
          </div>
        </details>
      )}
      {drawer && (
        <NewRequestDrawer
          key={filters.partnershipId}
          id={filters.partnershipId}
          partner={partnerName}
          open={drawer}
          onOpenChange={setDrawer}
          onCreated={(created) => {
            invalidateLists();
            if (scope === "sent")
              setRows((current) => [
                ...created,
                ...current.filter(
                  (row) => !created.some((item) => item.id === row.id),
                ),
              ]);
            void load(undefined, true);
          }}
        />
      )}
      <section className="os-card space-y-3 p-3" aria-label="Request filters">
        <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,12rem)] xl:grid-cols-[minmax(0,1fr)_minmax(8rem,12rem)_auto]">
          <label className="text-sm font-medium">
            Search requests
            <span className="relative mt-1 block">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-3 text-[var(--muted)]"
                aria-hidden
              />
              <Input
                ref={searchInput}
                type="search"
                className="pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Request #, anchor, URL, or notes"
              />
            </span>
          </label>
          <label className="text-sm font-medium">
            Link health
            <Select
              className="mt-1"
              value={healthFilter}
              onChange={(event) => setHealthFilter(event.target.value)}
            >
              <option value="">All checks</option>
              <option value="removed">Removed</option>
              <option value="warnings">Warnings</option>
              <option value="unverifiable">Could not check</option>
            </Select>
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-1">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAdvanced((value) => !value)}
              aria-expanded={advanced}
              aria-controls="advanced-request-filters"
            >
              <SlidersHorizontal size={16} aria-hidden />{" "}
              {advanced ? "Hide filters" : "More filters"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => void load(undefined, true)}
            >
              Refresh
            </Button>
          </div>
        </div>
        {workspacesError && (
          <p className="text-sm" role="alert">
            Could not load partners.{" "}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setWorkspaceAttempt((value) => value + 1)}
            >
              Retry
            </Button>
          </p>
        )}
        {directionList && (
          <div
            className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3"
            role="group"
            aria-label="Request status groups"
          >
            {requestViews.map((option) => (
              <Button
                type="button"
                key={option.value}
                size="sm"
                aria-pressed={view === option.value}
                variant={view === option.value ? "default" : "outline"}
                onClick={() => {
                  setView(option.value);
                  setStatus("");
                }}
              >
                {option.label}
                {selectedPartner &&
                  (() => {
                    const direction = scope === "sent" ? "sent" : "received";
                    return option.value === "all"
                      ? selectedPartner[direction]
                      : selectedPartner[`${direction}_${option.value}`];
                  })() !== undefined && (
                    <span className="ml-1">
                      {option.value === "all"
                        ? scope === "sent"
                          ? selectedPartner.sent
                          : selectedPartner.received
                        : selectedPartner[
                            `${scope === "sent" ? "sent" : "received"}_${option.value}`
                          ]}
                    </span>
                  )}
              </Button>
            ))}
          </div>
        )}
        {advanced && (
          <div
            id="advanced-request-filters"
            className="grid gap-3 border-t border-[var(--border)] pt-4 sm:grid-cols-2 xl:grid-cols-5"
          >
            <label className="text-sm font-medium">
              Status
              <Select
                className="mt-1 capitalize"
                value={status}
                onChange={(event) => {
                  const value = event.target.value;
                  setStatus(value);
                  if (directionList && value === "cancelled")
                    setView("cancelled");
                  else if (
                    value &&
                    ((view === "pending" && value === "live") ||
                      (view === "live" && value !== "live") ||
                      view === "cancelled")
                  )
                    setView("all");
                }}
              >
                <option value="">All statuses</option>
                {requestStatuses
                  .filter((item) => directionList || item !== "cancelled")
                  .map((item) => (
                    <option key={item} value={item}>
                      {formatStatus(item)}
                    </option>
                  ))}
              </Select>
            </label>
            {!directionList && (
              <label className="text-sm">
                Workspace
                <Select
                  className="mt-1"
                  value={filters.partnershipId}
                  onChange={(event) =>
                    setFilters({
                      ...filters,
                      partnershipId: event.target.value,
                    })
                  }
                >
                  <option value="">All workspaces</option>
                  {workspaces.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <label className="text-sm">
              Request type
              <Select
                className="mt-1 capitalize"
                value={filters.type}
                onChange={(event) =>
                  setFilters({ ...filters, type: event.target.value })
                }
              >
                <option value="">All types</option>
                {requestTypes.map((type) => (
                  <option value={type} key={type}>
                    {formatStatus(type)}
                  </option>
                ))}
              </Select>
            </label>
            {!directionList && (
              <label className="text-sm">
                Direction
                <Select
                  className="mt-1"
                  value={filters.direction}
                  onChange={(event) =>
                    setFilters({ ...filters, direction: event.target.value })
                  }
                >
                  <option value="">Both directions</option>
                  <option value="sent">Sent by me</option>
                  <option value="received">Received by me</option>
                </Select>
              </label>
            )}
            <label className="text-sm">
              Created from
              <Input
                className="mt-1"
                type="date"
                value={filters.createdFrom}
                onChange={(event) =>
                  setFilters({ ...filters, createdFrom: event.target.value })
                }
              />
            </label>
            <label className="text-sm">
              Created to
              <Input
                className="mt-1"
                type="date"
                value={filters.createdTo}
                onChange={(event) =>
                  setFilters({ ...filters, createdTo: event.target.value })
                }
              />
            </label>
            <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3 sm:col-span-2 xl:col-span-5">
              <Button type="button" variant="ghost" onClick={reset}>
                Reset filters
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPresetOpen(true)}
              >
                Save filter
              </Button>
              <a
                href={`/api/export?${exportQuery}`}
                className={buttonVariants({ variant: "secondary" })}
              >
                <FileSpreadsheet size={16} aria-hidden /> Export Excel
              </a>
            </div>
          </div>
        )}
        {advanced && presets.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Saved filters">
            {presets.map((preset) => (
              <li
                key={preset.name}
                className="flex items-center gap-1 rounded-full bg-[var(--brand-soft)] px-2 text-[var(--brand-dark)]"
              >
                <button
                  type="button"
                  className="rounded-full px-1 py-1 text-xs font-medium"
                  onClick={() => {
                    setSearch(preset.search);
                    setStatus(preset.status);
                    setView(
                      directionList && preset.status === "cancelled"
                        ? "cancelled"
                        : "all",
                    );
                    setFilters({
                      ...preset.filters,
                      partnershipId: directionList
                        ? filters.partnershipId
                        : preset.filters.partnershipId,
                    });
                    setAdvanced(Object.values(preset.filters).some(Boolean));
                  }}
                >
                  {preset.name}
                </button>
                <button
                  type="button"
                  className="rounded-full p-1"
                  aria-label={`Remove saved filter ${preset.name}`}
                  onClick={() =>
                    savePresets(
                      presets.filter((item) => item.name !== preset.name),
                    )
                  }
                >
                  <X size={13} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {directionList && !unified && filters.partnershipId && (
        <ExchangeBalance
          overview={exchange?.overview}
          error={exchange?.error}
          showExchanges
        />
      )}

      {loadError && (
        <section
          role="alert"
          className="os-card flex items-center justify-between gap-3 p-4 text-sm"
        >
          <span>{loadError}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load(undefined, true)}
          >
            Retry
          </Button>
        </section>
      )}
      {loading && matchingRows.length ? (
        <p role="status" className="text-sm text-[var(--muted)]">
          Refreshing requests…
        </p>
      ) : null}
      {(loading || loadedKey !== queryKey) &&
      !matchingRows.length &&
      !loadError ? (
        <div
          role="status"
          aria-label="Loading requests"
          className="os-card space-y-3 p-5"
        >
          {Array.from({ length: 5 }, (_, index) => (
            <div
              key={index}
              className="h-10 rounded bg-[var(--canvas)] motion-safe:animate-pulse"
            />
          ))}
        </div>
      ) : matchingRows.length === 0 ? (
        loadError ? null : (
          <div className="space-y-2 text-center">
            <EmptyState
              icon={Inbox}
              title="No requests match these filters."
              hint="Try another search, status, or date range."
            />
            {unified && filters.partnershipId && (
              <Button onClick={() => setDrawer(true)}>
                Create the first request for {partnerName}
              </Button>
            )}
          </div>
        )
      ) : (
        <section className="space-y-2" aria-label="Request results">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={compact}
              onClick={() => {
                setCompact(!compact);
                try {
                  localStorage.setItem(
                    "collabio:request-density",
                    compact ? "comfortable" : "compact",
                  );
                } catch {
                  /* optional */
                }
              }}
            >
              {compact ? "Comfortable view" : "Compact view"}
            </Button>
            {selectedRows.length > 0 && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      const response = await fetch("/api/requests/copy", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          ids: selectedRows.map((row) => row.id),
                        }),
                      });
                      const data = await response.json();
                      if (!response.ok) throw new Error(data.error);
                      const full = new Map<string, Row>(
                        data.rows.map((row: Row) => [row.id, row]),
                      );
                      if (full.size !== selectedRows.length)
                        throw new Error("One selected request is unavailable.");
                      await copyPlainText(
                        selectedRows
                          .map((row) =>
                            shareRequest(
                              full.get(row.id)!,
                              rowShare(row).partner,
                              copyRequestPreferences(),
                              preferences.timezone,
                            ),
                          )
                          .join("\n\n"),
                      );
                      notify("Copied.");
                    } catch (error) {
                      notify(
                        error instanceof Error
                          ? error.message
                          : "Could not copy requests.",
                        "error",
                      );
                    }
                  }}
                >
                  Copy selected
                </Button>
                {selectedRows.some((row) => row.canChangeStatus) && (
                  <>
                    <Select
                      aria-label="Bulk status"
                      className="max-w-40"
                      value={bulkStatus}
                      onChange={(event) => setBulkStatus(event.target.value)}
                    >
                      <option value="">Choose status</option>
                      {requestStatuses
                        .filter(
                          (item) => item !== "rejected" && item !== "cancelled",
                        )
                        .map((item) => (
                          <option key={item} value={item}>
                            {formatStatus(item)}
                          </option>
                        ))}
                    </Select>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!bulkStatus || !!busy}
                      onClick={async () => {
                        const ids = selectedRows.filter(
                          (row) =>
                            row.canChangeStatus &&
                            !(
                              bulkStatus === "live" &&
                              row.request_type === "guest_post" &&
                              !row.live_url
                            ),
                        );
                        if (!ids.length) {
                          notify(
                            "Choose an eligible request for this status.",
                            "error",
                          );
                          return;
                        }
                        for (const row of ids)
                          await update(row, { status: bulkStatus });
                        setSelected([]);
                      }}
                    >
                      Change status
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
          {view !== "cancelled" && (
            <p className="text-xs text-[var(--muted)]">
              Showing {matchingRows.length} request
              {matchingRows.length === 1 ? "" : "s"}
            </p>
          )}
          <div
            tabIndex={0}
            role="region"
            aria-label="Scrollable request table"
            className="max-h-[70vh] overflow-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <table className="os-table w-full text-left md:min-w-[890px] text-sm">
              <thead className="sticky top-0 z-10 hidden bg-[var(--card)] text-xs uppercase tracking-wide text-[var(--muted)] md:table-header-group">
                <tr>
                  {["Request", "Partner", "Type", "Status", "Actions"].map(
                    (label) => (
                      <th key={label} scope="col" className="px-4 py-3">
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="block divide-y divide-[var(--border)] md:table-row-group">
                {matchingRows.map((row) => {
                  const counterpart =
                    (row.isReceiver ? row.sender : row.receiver)?.full_name ??
                    "Partner";
                  return (
                    <tr
                      key={row.id}
                      className={cn(
                        "grid grid-cols-[minmax(0,1fr)_auto] md:table-row",
                        overdue(row) && "bg-[var(--danger-bg)]",
                      )}
                    >
                      <td
                        className={cn(
                          "col-span-2 min-w-0 px-4",
                          compact ? "py-1.5" : "py-3",
                        )}
                      >
                        <label className="mb-1 inline-flex items-center gap-2 text-xs text-[var(--muted)]">
                          <input
                            type="checkbox"
                            checked={selected.includes(row.id)}
                            onChange={(event) =>
                              setSelected((ids) =>
                                event.target.checked
                                  ? [...ids, row.id]
                                  : ids.filter((id) => id !== row.id),
                              )
                            }
                          />
                          <span className="sr-only">
                            Select request #{row.request_code}
                          </span>
                        </label>
                        <RequestRowSummary
                          row={row}
                          className="max-w-[24rem]"
                        />
                        <p className="mt-1 text-xs text-[var(--muted)] md:hidden">
                          {counterpart} · {formatStatus(row.request_type)}
                        </p>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <div className="max-w-32 truncate" title={counterpart}>
                          {counterpart}
                        </div>
                        <div className="whitespace-nowrap text-xs text-[var(--muted)]">
                          {row.import_date_unknown
                            ? "Original date unavailable"
                            : displayDate(row.created_at)}
                        </div>
                      </td>
                      <td className="hidden whitespace-nowrap px-4 py-3 capitalize md:table-cell">
                        {formatStatus(row.request_type)}
                      </td>
                      <td className="min-w-0 pb-3 pl-4 md:px-4 md:py-3">
                        {rowStatus(row)}
                        <div className="mt-1">
                          <LinkHealthBadge
                            health={row.link_health}
                            waiting={
                              row.request_type === "guest_post" && !row.live_url
                            }
                          />
                        </div>
                        {overdue(row) && (
                          <p className="mt-1 text-xs text-[var(--red)]">
                            Review overdue
                          </p>
                        )}
                      </td>
                      <td className="pb-3 pr-4 md:px-4 md:py-3">
                        {rowActions(row)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {nextPage && loadedKey === queryKey && (
        <Button
          type="button"
          variant="secondary"
          disabled={paging}
          onClick={() => void load(nextPage)}
        >
          {paging ? "Loading older requests…" : "Load older requests"}
        </Button>
      )}

      <Dialog
        open={presetOpen}
        onOpenChange={(open) => {
          setPresetOpen(open);
          if (!open) setPresetName("");
        }}
      >
        <DialogContent
          title="Save request filter"
          description="Name this filter to reuse it on this device."
        >
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const name = presetName.trim();
              if (!name) return;
              savePresets([
                ...presets.filter((item) => item.name !== name),
                { name, search, status, filters },
              ]);
              setPresetName("");
              setPresetOpen(false);
            }}
          >
            <label className="block text-sm">
              Filter name
              <Input
                className="mt-1"
                maxLength={48}
                required
                value={presetName}
                onChange={(event) => setPresetName(event.target.value)}
              />
            </label>
            <Button type="submit">Save filter</Button>
          </form>
        </DialogContent>
      </Dialog>

      {opening && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              detailRequest.current?.abort();
              setOpening(null);
            }
          }}
        >
          <DialogContent
            placement="side"
            title={`Request #${opening.row.request_code} · ${placementDomain(opening.row.placement_page_url)}`}
            description={requestLabel(opening.row)}
          >
            {opening.error ? (
              <div role="alert" className="space-y-3 text-sm">
                <p>{opening.error}</p>
                <Button
                  variant="outline"
                  onClick={() => void openRequest(opening.row, opening.mode)}
                >
                  Retry
                </Button>
              </div>
            ) : (
              <p role="status" className="text-sm text-[var(--muted)]">
                Loading request details…
              </p>
            )}
          </DialogContent>
        </Dialog>
      )}
      {activeRow && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        >
          <DialogContent
            title={`Request #${activeRow.request_code}`}
            description={requestLabel(activeRow)}
            placement="side"
            closeDisabled={busy === activeRow.id}
          >
            <div className="mb-4 grid gap-3 text-sm sm:grid-cols-2">
              <a
                href={activeRow.placement_page_url}
                title={activeRow.placement_page_url}
                target="_blank"
                rel="noreferrer"
                className="break-all text-[var(--brand-dark)]"
              >
                {isDocumentRequest(activeRow.request_type)
                  ? "Site ↗"
                  : "Placement page ↗"}
              </a>
              {activeRow.target_link && (
                <a
                  href={activeRow.target_link}
                  title={activeRow.target_link}
                  target="_blank"
                  rel="noreferrer"
                  className="break-all text-[var(--brand-dark)]"
                >
                  Target link ↗
                </a>
              )}
              <p className="text-[var(--muted)]">
                {activeRow.import_key
                  ? "Historical request · No active review timer"
                  : `Review deadline · ${displayDate(activeRow.deadline_at)}`}
              </p>
            </div>
            <EditRequestForm
              key={activeRow.id}
              row={activeRow}
              onSaveExchange={(dealId) => {
                void update(activeRow, { dealId }).then((ok) => {
                  if (ok) setEditing(null);
                });
              }}
              disabled={busy !== null}
              onSave={(form) => {
                void update(activeRow, {}, form).then((ok) => {
                  if (ok) setEditing(null);
                });
              }}
            />
          </DialogContent>
        </Dialog>
      )}
      {details && (
        <RequestDetails
          key={`${details.row.id}:${details.mode}`}
          mode={details.mode}
          partnerName={
            (details.row.isReceiver ? details.row.sender : details.row.receiver)
              ?.full_name
          }
          row={{
            ...details.row,
            ...(rows.find((row) => row.id === details.row.id) ?? {}),
          }}
          onClose={() => setDetails(null)}
        />
      )}
      {deleteTarget && (
        <ConfirmDialog
          open
          title={`Delete request #${deleteTarget.request_code}?`}
          description="This permanently removes the request."
          confirmLabel="Delete request"
          busy={busy === deleteTarget.id}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void remove(deleteTarget)}
        />
      )}
    </div>
  );
}

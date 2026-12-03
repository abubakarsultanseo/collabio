"use client";
import { statusShortcuts } from "@/lib/request-statuses";
import { LinkHealthLegend } from "@/components/requests/link-health-legend";

import { CheckLiveLinks } from "@/components/requests/check-live-links";
import { useChatRealtime } from "@/components/chat/chat-realtime";
import {
  copyPlainText,
  copyRequestPreferences,
} from "@/components/requests/copy-request-button";
import { checkRequestLink } from "@/components/requests/link-health-controls";
import { shareRequest } from "@/lib/share-request";
import { ActionMenu, actionMenuItem } from "@/components/ui/action-menu";
import { RequestMobileCard } from "@/components/requests/request-mobile-card";
import { linkLabel } from "@/lib/link-health";
import { useToast } from "@/components/app/toast";
import Link from "next/link";
import dynamic from "next/dynamic";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { RequestShareDialog } from "@/components/requests/request-share-dialog";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { StatusBadge, formatStatus } from "@/components/status-badge";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRequestChat } from "@/components/chat/use-request-chat";
import {
  Eye,
  ArrowUpRight,
  FileSpreadsheet,
  Inbox,
  MessageSquare,
  Search,
  SlidersHorizontal,
  WandSparkles,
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
import {
  RequestRowSummary,
  requestPlacementUrl,
} from "@/components/requests/request-row-summary";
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
type RowOption = {
  label: string;
  disabled?: boolean;
  destructive?: boolean;
} & (
  | { action: () => void; href?: never; external?: never }
  | { href: string; external?: boolean; action?: never }
);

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

const shortDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Karachi",
});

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
      <div
        role="status"
        aria-label="Loading editor"
        className="h-14 rounded-lg bg-[var(--border)] motion-safe:animate-pulse"
      />
    ),
  },
);

export default function RequestListWorkspace({
  scope,
  title,
  reviewQueue,
  initialRequestId,
  initial,
  unified = false,
  initialStatusGroup,
  initialChoices,
  activePartnerId,
  drawer = false,
  draftId,
  statusShortcutEnabled = false,
  setDrawer,
}: {
  scope: "inbox" | "sent" | "pending" | "overdue";
  title: string;
  reviewQueue?: "today" | "overdue" | "waiting";
  initialRequestId?: string;
  initial?: InitialRequestList;
  unified?: boolean;
  initialStatusGroup?: RequestView;
  initialChoices?: Workspace[];
  activePartnerId?: string;
  drawer?: boolean;
  draftId?: string;
  statusShortcutEnabled?: boolean;
  setDrawer?: (open: boolean) => void;
}) {
  const notify = useToast();
  const { preferences } = useChatRealtime();
  const cache = useRequestListCache();
  const [sharedRequest, setSharedRequest] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [rows, setRows] = useState<Row[]>(initial?.page?.requests ?? []);
  const [workspaces, setWorkspaces] = useState<Workspace[]>(
    initialChoices ?? cache.workspaces ?? [],
  );
  const [workspacesError, setWorkspacesError] = useState(false);
  const [workspaceAttempt, setWorkspaceAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [actionRowId, setActionRowId] = useState<string | null>(null);
  const [checking, setChecking] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [compact, setCompact] = useState(false);
  const [bulkStatus, setBulkStatus] = useState("");
  const [healthFilter, setHealthFilter] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const [keyboardRow, setKeyboardRow] = useState("");
  const workspaceRoot = useRef<HTMLDivElement>(null);
  const handleKey = useRef<(event: Event) => void>(() => {});
  useEffect(() => {
    if (!unified) return;
    const listener = (event: Event) => {
      if (workspaceRoot.current?.getClientRects().length)
        handleKey.current(event);
    };
    window.addEventListener("collabio:request-shortcut", listener);
    return () =>
      window.removeEventListener("collabio:request-shortcut", listener);
  }, [unified]);
  const directionList = scope === "inbox" || scope === "sent";
  const [view, setView] = useState<RequestView>(initialStatusGroup ?? "all");
  useEffect(() => {
    if (unified) setView(initialStatusGroup ?? "all");
  }, [initialStatusGroup, unified]);

  function selectView(value: RequestView) {
    setView(value);
    if (!unified) return;
    const url = new URL(window.location.href);
    url.searchParams.set("statusGroup", value);
    window.history.replaceState(null, "", url);
  }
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
  if (reviewQueue) params.set("reviewQueue", reviewQueue);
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
    selectView("all");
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

  useEffect(() => {
    if (!unified) return;
    setFilters((current) => ({
      ...current,
      partnershipId: activePartnerId ?? "",
    }));
    setSelecting(false);
    setSelected([]);
    setActionRowId(null);
  }, [activePartnerId, unified]);

  useEffect(() => {
    try {
      setCompact(
        localStorage.getItem("collabio:request-density") === "compact",
      );
    } catch {
      /* optional */
    }
  }, []);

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
            window.dispatchEvent(new Event("collabio:notifications-changed"));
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
      if (data.undoable && data.request) {
        notify("Status saved.", "success", {
          label: "Undo",
          run: () =>
            void update(
              { ...row, ...data.request },
              {
                status: row.status,
                expectedStatus: data.request.status,
                expectedUpdatedAt: data.request.updated_at,
              },
            ),
        });
      } else {
        notify(
          data.emailScheduled
            ? "Status saved. A partner email is queued when a recipient is available."
            : body.expectedStatus
              ? "Previous status restored."
              : body.status
                ? "Status saved."
                : "Request updated.",
        );
      }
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
  const actionRow = matchingRows.find((row) => row.id === actionRowId);

  function toggleSelection(id: string) {
    setSelecting(true);
    setSelected((ids) =>
      ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id],
    );
  }

  function stopSelecting() {
    setSelected([]);
    setSelecting(false);
    setBulkStatus("");
  }

  function toggleDensity() {
    setCompact(!compact);
    try {
      localStorage.setItem(
        "collabio:request-density",
        compact ? "comfortable" : "compact",
      );
    } catch {
      /* optional */
    }
  }

  function toolsMenu(startCheck?: () => void) {
    return (
      <ActionMenu label="Request tools" visibleLabel="Tools">
        {startCheck && (
          <Menu.Item
            className={actionMenuItem}
            onSelect={() => requestAnimationFrame(startCheck)}
          >
            Check live links
          </Menu.Item>
        )}
        {unified && (
          <>
            <Menu.Item asChild>
              <Link
                className={actionMenuItem}
                href={`/requests/bring-your-sheet?partner=${filters.partnershipId}`}
              >
                Bring your old sheet
              </Link>
            </Menu.Item>
            <Menu.Item asChild>
              <Link className={actionMenuItem} href="/requests/format">
                Format Request
              </Link>
            </Menu.Item>
          </>
        )}
        <Menu.Item
          className={actionMenuItem}
          onSelect={() => (selecting ? stopSelecting() : setSelecting(true))}
        >
          {selecting ? "Stop selecting" : "Select rows"}
        </Menu.Item>
        <Menu.Item className={actionMenuItem} onSelect={toggleDensity}>
          {compact ? "Comfortable view" : "Compact view"}
        </Menu.Item>
      </ActionMenu>
    );
  }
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

  async function checkRow(row: Row) {
    setChecking((ids) => [...ids, row.id]);
    try {
      const { health, message } = await checkRequestLink(row.id);
      if (health) {
        mergeRow({ id: row.id, link_health: health });
        if (health.auto_detected_live && row.status !== "live")
          void load(undefined, true);
      }
      notify(message);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Check failed.", "error");
    } finally {
      setChecking((ids) => ids.filter((id) => id !== row.id));
    }
  }

  async function copyField(value: string, label: string) {
    try {
      await copyPlainText(value);
      notify(`${label} copied.`);
    } catch {
      notify("Could not copy to the clipboard.", "error");
    }
  }

  function rowOptions(row: Row): RowOption[] {
    const href = requestPlacementUrl(row);
    return [
      { label: "Copy request", action: () => void copySingle(row) },
      ...(row.canShare
        ? [{
            label: "Share request",
            action: () => {
              setActionRowId(null);
              setSharedRequest(row.id);
            },
          }]
        : []),
      ...(row.anchor_text
        ? [
            {
              label: "Copy anchor text",
              action: () => void copyField(row.anchor_text!, "Anchor text"),
            },
          ]
        : []),
      ...(row.target_link
        ? [
            {
              label: "Copy target URL",
              action: () => void copyField(row.target_link!, "Target URL"),
            },
          ]
        : []),
      {
        label: checking.includes(row.id) ? "Checking link…" : "Check link",
        action: () => void checkRow(row),
        disabled: checking.includes(row.id),
      },
      { label: "Add note", action: () => void openRequest(row, "note") },
      {
        label: "Domain history",
        href: `/domain-history?domain=${encodeURIComponent(placementDomain(row.placement_page_url))}`,
      },
      ...(href ? [{ label: "Open placement page", href, external: true }] : []),
      ...(row.canManage
        ? [
            {
              label: "Edit",
              action: () => void openRequest(row, "edit"),
              disabled: busy !== null,
            },
            {
              label: "Delete",
              action: () => setDeleteTarget(row),
              destructive: true,
              disabled: busy !== null,
            },
          ]
        : []),
    ];
  }

  function chatButton(row: Row) {
    return (
      <Button
        type="button"
        variant="outline"
        title="Chat"
        size="sm"
        className="h-auto shrink-0 rounded-md px-2 py-1"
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

  function rowActions(row: Row) {
    return (
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void openRequest(row)}
          className="shrink-0 gap-1.5 px-2"
        >
          <Eye size={15} aria-hidden /> View
        </Button>
        {chatButton(row)}
        <ActionMenu label={`More actions for request #${row.request_code}`}>
          {rowOptions(row).map((option) =>
            option.href ? (
              <Menu.Item key={option.label} asChild>
                <Link
                  className={actionMenuItem}
                  href={option.href}
                  target={option.external ? "_blank" : undefined}
                  rel={option.external ? "noopener noreferrer" : undefined}
                >
                  {option.label}{" "}
                  {option.external && <ArrowUpRight size={14} aria-hidden />}
                </Link>
              </Menu.Item>
            ) : (
              <Menu.Item
                key={option.label}
                className={cn(
                  actionMenuItem,
                  option.destructive && "text-[var(--red)]",
                )}
                disabled={option.disabled}
                onSelect={() => requestAnimationFrame(() => option.action?.())}
              >
                {option.label}
              </Menu.Item>
            ),
          )}
        </ActionMenu>
      </div>
    );
  }

  function linkHealth(row: Row, showLabel = false) {
    const health = row.link_health;
    const waiting = row.request_type === "guest_post" && !row.live_url;
    const label = waiting ? "No published URL to check" : linkLabel(health);
    const warning =
      health?.removed_at ||
      /missing|not_found/i.test(health?.link_status ?? "");
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]"
      >
        <span
          aria-hidden
          className={cn(
            "size-2 shrink-0 rounded-full",
            warning
              ? "bg-[var(--red)]"
              : health?.link_status === "verified"
                ? "bg-[var(--green)]"
                : "bg-[var(--muted)]",
          )}
        />
        {showLabel && <span aria-hidden>{label}</span>}
      </span>
    );
  }

  function counterpartName(row: Row) {
    return (
      (row.isReceiver ? row.sender : row.receiver)?.full_name ?? partnerName
    );
  }

  function shortTime(date: string) {
    const parsed = new Date(date);
    return Number.isNaN(parsed.getTime())
      ? "Date unavailable"
      : shortDateFormatter.format(parsed);
  }

  function timing(row: Row) {
    if (row.import_date_unknown) return "Date unavailable";
    return shortTime(row.created_at);
  }

  function showAction(action: () => void) {
    setActionRowId(null);
    requestAnimationFrame(action);
  }

  handleKey.current = (event) => {
    const key = (event as CustomEvent<string>).detail;
    if (key === "n") {
      event.preventDefault();
      if (filters.partnershipId) setDrawer?.(true);
      else
        document
          .querySelector<HTMLElement>("[data-request-partner-fallback]")
          ?.focus();
      return;
    }
    const index = matchingRows.findIndex((row) => row.id === keyboardRow);
    if ((key === "j" || key === "k") && matchingRows.length) {
      event.preventDefault();
      const next =
        index < 0
          ? 0
          : Math.max(
              0,
              Math.min(matchingRows.length - 1, index + (key === "j" ? 1 : -1)),
            );
      const id = matchingRows[next].id;
      setKeyboardRow(id);
      const candidates = Array.from(
        document.querySelectorAll<HTMLElement>("[data-keyboard-request]"),
      );
      const element = candidates.find(
        (row) =>
          row.dataset.keyboardRequest === id && row.getClientRects().length > 0,
      );
      element?.focus({ preventScroll: true });
      element?.scrollIntoView({ block: "nearest" });
      return;
    }
    const row = matchingRows[index];
    if (!row) return;
    if (key === "enter" || key === "o") {
      event.preventDefault();
      void openRequest(row);
    } else if (key === "c") {
      event.preventDefault();
      void copySingle(row);
    } else if (
      /^[123]$/.test(key) &&
      statusShortcutEnabled &&
      row.canChangeStatus &&
      !busy
    ) {
      const status = statusShortcuts(row.status)[Number(key) - 1];
      if (status) {
        event.preventDefault();
        void update(row, { status });
      }
    }
  };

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
          <span
            title="Review overdue"
            className="rounded-full bg-[var(--danger-bg)] px-2 py-0.5 text-xs font-medium text-[var(--red)]"
          >
            Late
          </span>
        )}
        {linkHealth(row)}
      </div>
    );
  }

  return (
    <div ref={workspaceRoot} className="page-enter mx-auto max-w-7xl space-y-5">
      {!unified && (
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">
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

      {unified && filters.partnershipId && (
        <ExchangeBalance
          inline
          overview={exchange?.overview}
          error={exchange?.error}
          showExchanges
        />
      )}
      {drawer && setDrawer && (
        <NewRequestDrawer
          key={filters.partnershipId}
          id={filters.partnershipId}
          partner={partnerName}
          open={drawer}
          draftId={draftId}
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
      <section
        className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-1.5 xl:grid-cols-[minmax(12rem,1fr)_auto_auto]"
        aria-label="Request filters"
      >
        <label className="relative block min-w-0">
          <span className="sr-only">Search requests</span>
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden
          />
          <Input
            data-request-search
            ref={searchInput}
            type="search"
            className="pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search requests"
            title="Search requests (/)"
          />
        </label>
        <div className="flex items-center gap-2 xl:order-last">
          <Button
            type="button"
            variant="outline"
            onClick={() => setAdvanced(true)}
            aria-expanded={advanced}
            aria-haspopup="dialog"
            title="Filters"
          >
            <SlidersHorizontal size={16} aria-hidden />
            <span className="sr-only sm:not-sr-only">Filters</span>
          </Button>
          {unified && filters.partnershipId ? (
            <CheckLiveLinks
              key={`${scope}:${filters.partnershipId}`}
              partner={filters.partnershipId}
              partnerName={partnerName}
              direction={scope === "sent" ? "sent" : "received"}
              onFinish={() => {
                invalidateLists();
                void load(undefined, true);
              }}
              renderTrigger={toolsMenu}
            />
          ) : (
            toolsMenu()
          )}
        </div>
        {directionList && (
          <div
            className="col-span-full flex min-w-0 items-center gap-2 overflow-x-auto p-1 md:flex-wrap md:overflow-visible xl:col-span-1"
            role="group"
            aria-label="Request status groups"
          >
            {[...requestViews.slice(1), requestViews[0]].map((option) => (
              <Button
                type="button"
                key={option.value}
                size="sm"
                aria-pressed={view === option.value}
                variant="outline"
                className={cn(
                  "shrink-0 rounded-full",
                  view === option.value &&
                    "border-transparent bg-[var(--brand-soft)] text-[var(--brand-dark)] hover:bg-[var(--brand-soft)]",
                )}
                onClick={() => {
                  selectView(option.value);
                  setStatus("");
                }}
              >
                {option.value === "all" ? "All" : option.label}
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
      </section>
      <Dialog open={advanced} onOpenChange={setAdvanced}>
        <DialogContent
          title="Filters"
          description="Narrow your requests or export the current list."
          placement="sheet"
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void load(undefined, true);
                  setAdvanced(false);
                }}
              >
                Refresh
              </Button>
              <Button type="button" onClick={() => setAdvanced(false)}>
                Done
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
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
            <label className="text-sm font-medium">
              Status
              <Select
                className="mt-1 capitalize"
                value={status}
                onChange={(event) => {
                  const value = event.target.value;
                  setStatus(value);
                  if (directionList && value === "cancelled")
                    selectView("cancelled");
                  else if (
                    value &&
                    ((view === "pending" && value === "live") ||
                      (view === "live" && value !== "live") ||
                      view === "cancelled")
                  )
                    selectView("all");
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
            <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3 sm:col-span-2">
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
          {presets.length > 0 && (
            <ul
              className="mt-4 flex flex-wrap gap-2"
              aria-label="Saved filters"
            >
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
                      selectView(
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
        </DialogContent>
      </Dialog>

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
        <div
          role="status"
          aria-label="Refreshing requests"
          className="h-0.5 overflow-hidden rounded-full bg-[var(--brand-soft)]"
        >
          <div
            aria-hidden="true"
            className="h-full w-1/3 bg-[var(--brand)] motion-safe:animate-pulse"
          />
        </div>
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
              title={
                selectedPartner &&
                !search &&
                !status &&
                view === "all" &&
                !healthFilter &&
                !filters.type &&
                !filters.createdFrom &&
                !filters.createdTo
                  ? `No ${scope === "sent" ? "sent" : "received"} requests with ${partnerName} yet.`
                  : "No matching requests."
              }
              hint={
                filters.partnershipId
                  ? "Create a request or change your filters."
                  : "Choose a partner or change your filters."
              }
            />
            {unified && filters.partnershipId && (
              <Button variant="outline" onClick={() => setDrawer?.(true)}>
                Create the first request for {partnerName}
              </Button>
            )}
          </div>
        )
      ) : (
        <section className="space-y-2" aria-label="Request results">
          {selecting && (
            <div
              data-request-selection
              className="os-card fixed inset-x-4 bottom-[calc(var(--mobile-nav-height)+0.5rem)] z-30 flex flex-wrap items-center gap-2 p-2 shadow-sm md:sticky md:inset-x-auto md:bottom-auto md:top-[var(--header-height)]"
            >
              <span className="px-1 text-sm font-semibold" aria-live="polite">
                {selectedRows.length} selected
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={stopSelecting}
              >
                Done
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
                          throw new Error(
                            "One selected request is unavailable.",
                          );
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
                            (item) =>
                              item !== "rejected" && item !== "cancelled",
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
          )}
          <LinkHealthLegend />
          {view !== "cancelled" && (
            <p className="text-xs text-[var(--muted)]">
              Showing {matchingRows.length} request
              {matchingRows.length === 1 ? "" : "s"}
            </p>
          )}
          <ul className="grid gap-2 md:hidden" aria-label="Requests">
            {matchingRows.map((row) => (
              <li key={row.id} className="min-w-0">
                <RequestMobileCard
                  label={`Request #${row.request_code}, ${placementDomain(row.placement_page_url)}, ${formatStatus(row.status)}`}
                  selecting={selecting}
                  selected={selected.includes(row.id)}
                  compact={compact}
                  onOpen={() => setActionRowId(row.id)}
                  onSelect={() => toggleSelection(row.id)}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate font-semibold">
                      #{row.request_code} ·{" "}
                      {placementDomain(row.placement_page_url)}
                    </span>
                    <StatusBadge
                      status={row.status}
                      className="shrink-0 px-2 py-0.5"
                    />
                  </span>
                  <span className="truncate text-sm text-[var(--muted)]">
                    {requestLabel(row)}
                    {row.target_link
                      ? ` → ${row.target_link.replace(/^https?:\/\//i, "")}`
                      : ""}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)]">
                    <span className="max-w-40 truncate">
                      {counterpartName(row)} · {timing(row)}
                    </span>
                    {overdue(row) && (
                      <span className="rounded-full bg-[var(--danger-bg)] px-1.5 text-[var(--red)]">
                        Late
                      </span>
                    )}
                    {linkHealth(row, true)}
                    {!!unreadChats[row.id] && (
                      <span className="flex items-center gap-1 font-semibold text-[var(--brand-dark)]">
                        <MessageSquare size={13} aria-hidden />{" "}
                        {unreadChats[row.id]} unread
                      </span>
                    )}
                  </span>
                </RequestMobileCard>
              </li>
            ))}
          </ul>
          <div
            tabIndex={0}
            role="region"
            aria-label="Scrollable request table"
            className="os-card hidden max-h-[70dvh] overflow-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] md:block"
          >
            <table className="os-table w-full table-fixed text-left text-sm">
              <thead className="sticky top-0 z-10 text-xs text-[var(--muted)]">
                <tr>
                  {selecting && (
                    <th scope="col" className="w-10 px-3">
                      <span className="sr-only">Select</span>
                    </th>
                  )}
                  <th scope="col" className="px-3 py-3">
                    Request
                  </th>
                  <th scope="col" className="w-[24%] px-3 py-3">
                    Status
                  </th>
                  <th scope="col" className="w-[17%] px-3 py-3">
                    Time
                  </th>
                  <th scope="col" className="w-56 px-3 py-3">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {matchingRows.map((row) => (
                  <tr
                    key={row.id}
                    tabIndex={-1}
                    data-keyboard-request={row.id}
                    className={cn(
                      "cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
                      keyboardRow === row.id && "bg-[var(--brand-soft)]",
                    )}
                    onClick={(event) => {
                      const target = event.target;
                      // Portaled dialogs bubble through React but are outside the row.
                      if (
                        !(target instanceof Element) ||
                        !event.currentTarget.contains(target) ||
                        target.closest(
                          "button, a, input, textarea, select, [role='menuitem']",
                        )
                      )
                        return;
                      if (selecting) toggleSelection(row.id);
                      else void openRequest(row);
                    }}
                  >
                    {selecting && (
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label={`Select request #${row.request_code}`}
                          checked={selected.includes(row.id)}
                          onChange={() => toggleSelection(row.id)}
                        />
                      </td>
                    )}
                    <td
                      className={cn(
                        "min-w-0 px-3",
                        compact ? "py-1.5" : "py-3",
                      )}
                    >
                      <RequestRowSummary row={row} />
                      {!unified && (
                        <p className="truncate text-xs text-[var(--muted)]">
                          {counterpartName(row)}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2">{rowStatus(row)}</td>
                    <td className="px-3 py-2 text-xs text-[var(--muted)]">
                      <div
                        title={
                          row.import_date_unknown
                            ? undefined
                            : displayDate(row.created_at)
                        }
                      >
                        {timing(row)}
                      </div>
                      {!row.import_key && (
                        <div title={displayDate(row.deadline_at)}>
                          Due {shortTime(row.deadline_at)}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pl-3 pr-2">{rowActions(row)}</td>
                  </tr>
                ))}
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

      {actionRow && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setActionRowId(null);
          }}
        >
          <DialogContent
            placement="bottom"
            title={`Request #${actionRow.request_code} · ${placementDomain(actionRow.placement_page_url)}`}
            description={`${counterpartName(actionRow)} · ${formatStatus(actionRow.request_type)}`}
            onSwipeClose={() => setActionRowId(null)}
          >
            <div className="mb-3 grid gap-2 border-b pb-3 text-sm">
              <RequestRowSummary row={actionRow} showCopy={false} />
              {linkHealth(actionRow, true)}
            </div>
            <div className="grid gap-1">
              <Button
                type="button"
                variant="outline"
                className="justify-start"
                onClick={() => showAction(() => void openRequest(actionRow))}
              >
                <Eye size={17} aria-hidden /> View details
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="justify-start"
                onClick={() => showAction(() => openRequestChat(actionRow))}
              >
                <MessageSquare size={17} aria-hidden /> Chat{" "}
                {!!unreadChats[actionRow.id] &&
                  `· ${unreadChats[actionRow.id]} unread`}
              </Button>
              <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1">
                <span className="text-sm">
                  {actionRow.canChangeStatus ? "Change status" : "Status"}
                </span>
                {rowStatus(actionRow)}
              </div>
              {rowOptions(actionRow).map((option) =>
                option.href ? (
                  <Link
                    key={option.label}
                    href={option.href}
                    target={option.external ? "_blank" : undefined}
                    rel={option.external ? "noopener noreferrer" : undefined}
                    className={cn(
                      buttonVariants({ variant: "ghost" }),
                      "justify-start",
                    )}
                    onClick={() => setActionRowId(null)}
                  >
                    {option.label}{" "}
                    {option.external && <ArrowUpRight size={16} aria-hidden />}
                  </Link>
                ) : (
                  <Button
                    key={option.label}
                    type="button"
                    variant="ghost"
                    disabled={option.disabled}
                    className={cn(
                      "justify-start",
                      option.destructive && "mt-2 border-t text-[var(--red)]",
                    )}
                    onClick={() => option.action && showAction(option.action)}
                  >
                    {option.label}
                  </Button>
                ),
              )}
            </div>
          </DialogContent>
        </Dialog>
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
            placement="request"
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
              <div
                role="status"
                aria-label="Loading request details"
                className="grid gap-3"
              >
                <div
                  aria-hidden
                  className="h-10 rounded-lg bg-[var(--border)] motion-safe:animate-pulse"
                />
                <div
                  aria-hidden
                  className="h-24 rounded-lg bg-[var(--border)] motion-safe:animate-pulse"
                />
              </div>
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
            placement="request"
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
      {sharedRequest && <RequestShareDialog requestId={sharedRequest} onClose={() => setSharedRequest(null)} />}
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

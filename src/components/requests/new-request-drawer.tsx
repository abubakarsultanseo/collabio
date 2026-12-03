"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/app/toast";
import {
  ExchangeFields,
  useExchangeOverview,
  refreshExchangeOverview,
} from "@/components/requests/exchange-controls";
import {
  RequestContentFields,
  requestFormBody,
} from "@/components/requests/request-content-fields";
import { CopyRequestButton } from "@/components/requests/copy-request-button";
import { DuplicateNotice } from "@/components/requests/duplicate-notice";
import type { RequestRow } from "@/components/requests/request-list-cache";
import { formatRequests, type FormattedRequest } from "@/lib/format-request";
import { originalAndEdited } from "@/lib/request-content";

export default function NewRequestDrawer({
  id,
  partner,
  open,
  onOpenChange,
  onCreated,
  draftId,
}: {
  id: string;
  draftId?: string;
  partner: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (rows: RequestRow[]) => void;
}) {
  const notify = useToast();
  const form = useRef<HTMLFormElement>(null);
  const formId = useId();
  const overview = useExchangeOverview(open ? id : "");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [initialType, setInitialType] = useState("link_insertion");
  const [paste, setPaste] = useState("");
  const [alternatives, setAlternatives] = useState<FormattedRequest[]>([]);
  const [created, setCreated] = useState<RequestRow[]>([]);
  const [done, setDone] = useState(false);

  const [appliedDraft, setAppliedDraft] = useState("");
  const [draftState, setDraftState] = useState("");
  const autofill = useCallback(
    (result: FormattedRequest, quiet = false) => {
      setAlternatives([]);
      const lines = Object.fromEntries(
        result.text
          .split("\n")
          .slice(0, 3)
          .map((line) => {
            const colon = line.indexOf(":");
            return [line.slice(0, colon), line.slice(colon + 1).trim()];
          }),
      );
      const { original, edited } = originalAndEdited(result.text);
      const values = {
        placementPageUrl: lines.Page,
        anchorText: lines.Anchor,
        targetLink: lines["Target Link"],
        guestAnchorText: lines.Anchor,
        guestTargetLink: lines["Target Link"],
        originalContent: original,
        editedContent: edited,
        instructions: result.text.split("\n").slice(3).join("\n").trim(),
      };
      for (const [name, value] of Object.entries(values)) {
        const control = form.current?.elements.namedItem(name);
        if (
          value &&
          (control instanceof HTMLInputElement ||
            control instanceof HTMLTextAreaElement)
        ) {
          control.value = value;
          control.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
      if (!quiet)
        notify(
          result.issues.length
            ? "Fields filled. Review the paste before sending."
            : "Fields filled.",
        );
      return true;
    },
    [notify],
  );

  useEffect(() => {
    if (!open || !draftId) return;
    const controller = new AbortController();
    setDraftState("Loading AI draft…");
    async function fillDraft() {
      try {
        const response = await fetch(
          "/api/ai/drafts/" + encodeURIComponent(draftId!),
          { signal: controller.signal },
        );
        const data = await response.json();
        const parsed = typeof data.formatted_text === "string"
          ? formatRequests(data.formatted_text)
          : [];
        if (
          !response.ok ||
          data.partnershipId !== id ||
          data.status !== "draft" ||
          !form.current ||
          parsed.length !== 1 ||
          !autofill(parsed[0], true)
        ) {
          throw new Error("Unable to load this draft.");
        }
        setAppliedDraft(draftId!);
        setDraftState("Pre-filled from AI draft — review before sending");
      } catch {
        if (!controller.signal.aborted)
          setDraftState(
            "The AI draft could not be loaded. You can fill this request manually.",
          );
      } finally {
        if (!controller.signal.aborted) {
          const url = new URL(location.href);
          if (url.searchParams.get("draft") === draftId) {
            url.searchParams.delete("draft");
            history.replaceState(null, "", url);
          }
        }
      }
    }
    void fillDraft();
    return () => controller.abort();
  }, [autofill, draftId, id, open]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
        if (!next) {
          setDone(false);
          setCreated([]);
          setPaste("");
          setAlternatives([]);
        }
      }}
    >
      <DialogContent
        title="New request"
        description={`Sent by me · ${partner}`}
        placement="request"
        closeDisabled={busy}
        footer={
          !done && (
            <>
              <Button
                type="submit"
                form={formId}
                value="create"
                disabled={
                  busy ||
                  (Boolean(draftId) && !draftState) ||
                  draftState === "Loading AI draft…"
                }
              >
                Create request
              </Button>
              <Button
                type="submit"
                form={formId}
                value="another"
                variant="outline"
                disabled={
                  busy ||
                  (Boolean(draftId) && !draftState) ||
                  draftState === "Loading AI draft…"
                }
              >
                Create &amp; add another
              </Button>
            </>
          )
        }
      >
        {draftState && (
          <p
            role="status"
            className="mb-3 rounded-lg bg-[var(--brand-soft)] p-3 text-sm"
          >
            {draftState}
          </p>
        )}
        {created.length > 0 && (
          <section
            className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--canvas)] p-3"
            role="status"
          >
            <span>
              {created.length === 1
                ? "Request created"
                : `${created.length} requests created`}
            </span>
            <CopyRequestButton
              rows={created.map((request) => ({ request, partner }))}
            />
            {done && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDone(false)}
              >
                Create another
              </Button>
            )}
          </section>
        )}
        {!done && (
          <>
            <details className="mb-4 rounded-lg border border-[var(--border)] p-3">
              <summary className="cursor-pointer font-medium">
                Paste to auto-fill
              </summary>
              <Textarea
                aria-label="Request text"
                className="my-2"
                value={paste}
                onChange={(event) => { setPaste(event.target.value); setAlternatives([]); }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!paste.trim()}
                onClick={() => {
                  const parsed = formatRequests(paste);
                  if (parsed.length > 1) setAlternatives(parsed);
                  else if (parsed[0]) autofill(parsed[0]);
                  else notify("Paste a request to continue.", "error");
                }}
              >
                Fill request fields
              </Button>
              {alternatives.length > 0 && <div className="mt-3 space-y-2">
                <p className="font-medium">Choose one placement</p>
                {alternatives.map((alternative, index) => (
                  <details key={index} className="rounded-lg border border-[var(--border)] p-2">
                    <summary className="cursor-pointer text-sm font-medium">Request {index + 1}</summary>
                    <pre className="my-2 whitespace-pre-wrap break-words text-xs">{alternative.text}</pre>
                    <Button type="button" size="sm" variant="outline" onClick={() => autofill(alternative)}>Use request {index + 1}</Button>
                  </details>
                ))}
              </div>}
            </details>
            <form
              data-new-request
              ref={form}
              id={formId}
              className="grid gap-3 md:grid-cols-2"
              onSubmit={async (event) => {
                event.preventDefault();
                if (
                  busy ||
                  (draftId && !draftState) ||
                  draftState === "Loading AI draft…"
                )
                  return;
                const element = event.currentTarget;
                const type = String(
                  new FormData(element).get("requestType") ?? "link_insertion",
                );
                const button = (event.nativeEvent as SubmitEvent)
                  .submitter as HTMLButtonElement | null;
                setBusy(true);
                try {
                  const response = await fetch("/api/requests", {
                    method: "POST",
                    ...requestFormBody(element, { partnershipId: id }),
                  });
                  const data = await response.json();
                  if (!response.ok)
                    throw new Error(
                      data.error ?? "Could not create the request.",
                    );
                  const rows = (data.created ?? [data]) as RequestRow[];
                  setCreated(rows);
                  setInitialType(type);
                  setPaste("");
                  setVersion((value) => value + 1);
                  setDone(button?.value !== "another");
                  if (appliedDraft) {
                    void fetch("/api/ai/drafts/" + appliedDraft, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ used: true }),
                    }).catch(() => {});
                    setAppliedDraft("");
                    setDraftState("AI draft request created.");
                  }
                  onCreated(rows);
                  refreshExchangeOverview();
                  notify("Request sent.");
                } catch (error) {
                  notify(
                    error instanceof Error
                      ? error.message
                      : "Could not create the request.",
                    "error",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <h3 className="text-base font-semibold md:col-span-2">
                Exchange
              </h3>
              <ExchangeFields
                key={`exchange-${version}`}
                overview={overview?.overview}
                partnerName={partner}
              />
              <h3 className="mt-2 border-t pt-3 text-base font-semibold md:col-span-2">
                Placement and content
              </h3>
              <RequestContentFields key={version} initialType={initialType} />
              <DuplicateNotice
                form={form}
                version={version}
                precheckPartner={id}
              />
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

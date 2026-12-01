"use client";

import { useId, useRef, useState } from "react";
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
import { formatRequests } from "@/lib/format-request";
import { originalAndEdited } from "@/lib/request-content";

export default function NewRequestDrawer({
  id,
  partner,
  open,
  onOpenChange,
  onCreated,
}: {
  id: string;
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
  const [created, setCreated] = useState<RequestRow[]>([]);
  const [done, setDone] = useState(false);

  function autofill() {
    const parsed = formatRequests(paste);
    if (parsed.length !== 1) {
      notify("Paste one request at a time.", "error");
      return;
    }
    const [result] = parsed;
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
    notify(
      result.issues.length
        ? "Fields filled. Review the paste before sending."
        : "Fields filled.",
    );
  }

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
                disabled={busy}
              >
                Create request
              </Button>
              <Button
                type="submit"
                form={formId}
                value="another"
                variant="outline"
                disabled={busy}
              >
                Create &amp; add another
              </Button>
            </>
          )
        }
      >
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
                onChange={(event) => setPaste(event.target.value)}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!paste.trim()}
                onClick={autofill}
              >
                Fill request fields
              </Button>
            </details>
            <form
              ref={form}
              id={formId}
              className="grid gap-3 md:grid-cols-2"
              onSubmit={async (event) => {
                event.preventDefault();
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
              <DuplicateNotice form={form} version={version} />
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

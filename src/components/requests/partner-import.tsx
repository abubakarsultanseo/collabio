"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  importTemplates,
  importFormats,
  type ImportFormat,
} from "@/lib/request-import-templates";

type Partner = { id: string; name: string; counterpart_name?: string };
type Preview = {
  valid: number;
  issues: { row: number; message: string }[];
  possibleDuplicates: { row: number; count: number }[];
  sample: {
    row: number;
    page: string;
    anchor: string;
    direction: string;
    status: string;
  }[];
};

export function PartnerImport() {
  const [parties, setParties] = useState<Partner[]>([]);
  const [partner, setPartner] = useState("");
  const [format, setFormat] = useState<ImportFormat>("standard");
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/partnerships", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { partnerships } = await response.json();
        if (controller.signal.aborted) return;
        setParties(partnerships);
        const selected = new URLSearchParams(location.search).get("partner");
        setPartner(
          partnerships.some((item: Partner) => item.id === selected)
            ? selected
            : (partnerships[0]?.id ?? ""),
        );
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not load your workspaces.");
      });
    return () => controller.abort();
  }, []);
  async function run(action: "preview" | "import") {
    if (!form.current?.reportValidity()) return;
    const payload = new FormData(form.current);
    payload.set("action", action);
    if (format === "standard") {
      payload.delete("direction");
      payload.delete("blockName");
    }
    setBusy(true);
    setError("");
    setResult("");
    try {
      const response = await fetch("/api/requests/partner-import", {
        method: "POST",
        body: payload,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (action === "preview") setPreview(data);
      else {
        setPreview(undefined);
        setResult(
          `${data.inserted} imported · ${data.skipped} existing rows skipped.`,
        );
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4">
      <form
        ref={form}
        className="os-card space-y-3 p-4"
        onChange={() => setPreview(undefined)}
        onSubmit={(event) => {
          event.preventDefault();
          void run("preview");
        }}
      >
        <label className="block">
          Partner workspace
          <Select
            name="partner"
            value={partner}
            required
            onChange={(event) => setPartner(event.target.value)}
          >
            {parties.map((row) => (
              <option key={row.id} value={row.id}>
                {row.counterpart_name ?? row.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="block">
          1. Choose your template
          <Select
            name="format"
            value={format}
            onChange={(event) => setFormat(event.target.value as ImportFormat)}
          >
            {importFormats.map((item) => (
              <option key={item} value={item}>
                {importTemplates[item].label}
              </option>
            ))}
          </Select>
        </label>
        <a
          className="inline-block underline"
          download={`collabio-${format}-template.csv`}
          href={`data:text/csv;charset=utf-8,${encodeURIComponent(importTemplates[format].csv)}`}
        >
          Download template
        </a>
        {format !== "standard" && (
          <label className="block">
            Direction in this sheet
            <Select name="direction">
              <option value="sent">Sent by me</option>
              <option value="received">Received by me</option>
            </Select>
          </label>
        )}
        {format === "collab" && (
          <label className="block">
            Block name
            <Input name="blockName" placeholder="Partner A" required />
          </label>
        )}
        <label className="block">
          2. Upload CSV or XLSX (first worksheet)
          <Input name="file" type="file" accept=".csv,.xlsx" required />
        </label>
        <Button disabled={busy || !partner}>
          {busy ? "Working…" : "3. Preview import"}
        </Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && <p role="status">{result}</p>}
      {preview && (
        <div className="os-card space-y-3 p-4">
          <h2 className="font-semibold">
            {preview.valid} valid rows · {preview.issues.length} issues
          </h2>
          {preview.issues.length > 0 && (
            <ul className="list-disc pl-5 text-sm">
              {preview.issues.map((issue) => (
                <li key={issue.row}>
                  Row {issue.row}: {issue.message}
                </li>
              ))}
            </ul>
          )}
          {preview.possibleDuplicates.length > 0 && (
            <p className="text-sm">
              Possible existing links in rows{" "}
              {preview.possibleDuplicates.map((item) => item.row).join(", ")}.
              Review before importing.
            </p>
          )}
          <ul className="space-y-1 break-all text-sm">
            {preview.sample.map((row) => (
              <li key={row.row}>
                {row.row} · {row.direction} · {row.status} ·{" "}
                {row.anchor || row.page}
              </li>
            ))}
          </ul>
          <Button
            disabled={busy || !!preview.issues.length || !preview.valid}
            onClick={() => void run("import")}
          >
            Import rows
          </Button>
        </div>
      )}
    </section>
  );
}

"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { linkLabels } from "@/lib/link-health";

type Result = {
  result: string;
  match?: string;
  finalUrl?: string;
  noindex?: boolean;
  canonicalUrl?: string;
  anchor?: string;
  rel?: string;
  error?: string;
};

export function LinkTestForm() {
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  return (
    <form
      className="os-card space-y-3 p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = Object.fromEntries(new FormData(event.currentTarget));
        setTesting(true);
        setResult(undefined);
        setError("");
        try {
          const response = await fetch("/api/link-checks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...form, action: "test" }),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error);
          setResult(data.check);
        } catch (error) {
          setError(error instanceof Error ? error.message : "Check failed.");
        } finally {
          setTesting(false);
        }
      }}
    >
      <h2 className="font-semibold">Test a URL</h2>
      <label className="block">
        Placement URL <Input name="page" type="url" required />
      </label>
      <label className="block">
        Expected anchor <Input name="anchor" maxLength={500} required />
      </label>
      <label className="block">
        Target URL <Input name="target" type="url" required />
      </label>
      <Button disabled={testing}>{testing ? "Checking…" : "Test link"}</Button>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className="break-all text-sm" role="status">
          <p>
            {linkLabels[result.result]}
            {result.match ? ` · ${linkLabels[result.match]}` : ""}
          </p>
          {result.anchor && <p>Found anchor: {result.anchor}</p>}
          {result.rel && <p>Rel: {result.rel}</p>}
          {result.finalUrl && <p>Checked: {result.finalUrl}</p>}
          {result.error && <p>{result.error.replaceAll("_", " ")}</p>}
          {result.noindex && <p>Page is noindex.</p>}
          {result.canonicalUrl && <p>Canonical: {result.canonicalUrl}</p>}
        </div>
      )}
    </form>
  );
}

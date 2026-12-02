"use client";

import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/app/toast";

type Partner = { id: string; name: string; counterpart_name?: string };

export function ExchangeStatementWorkspace({ admin }: { admin: boolean }) {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [partner, setPartner] = useState("");
  const [month, setMonth] = useState(
    new Date()
      .toLocaleDateString("en-CA", {
        year: "numeric",
        month: "2-digit",
        timeZone: "Asia/Karachi",
      })
      .slice(0, 7),
  );
  const [rows, setRows] = useState<(string | number)[][]>([]);
  const [balanceAsOf, setBalanceAsOf] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const notify = useToast();
  const query = new URLSearchParams({ partner, month }).toString();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/partnerships", { signal: controller.signal })
      .then(async (response) => {
        if (response.ok && !controller.signal.aborted) {
          const data = await response.json();
          setPartners(data.partnerships ?? []);
          const preselected = new URLSearchParams(location.search).get(
            "partner",
          );
          setPartner(
            data.partnerships?.some((item: Partner) => item.id === preselected)
              ? preselected
              : (data.partnerships?.[0]?.id ?? ""),
          );
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  async function request(send: boolean) {
    setBusy(true);
    try {
      const response = await fetch(
        `/api/exchange-statements?${query}`,
        send
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ partner, month }),
            }
          : { cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (send) notify("Statement emailed.");
      else {
        setRows(data.rows);
        setBalanceAsOf(data.balanceAsOf ?? "");
        setKey(query);
      }
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not load statement.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <form
        className="os-card flex flex-wrap items-end gap-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void request(false);
        }}
      >
        <label className="text-sm">
          Partner
          <Select
            required
            value={partner}
            onChange={(event) => setPartner(event.target.value)}
          >
            {partners.map((item) => (
              <option key={item.id} value={item.id}>
                {item.counterpart_name ?? item.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-sm">
          Month
          <Input
            type="month"
            value={month}
            required
            onChange={(event) => setMonth(event.target.value)}
          />
        </label>
        <Button disabled={!partner || busy}>View statement</Button>
      </form>
      {key === query && rows.length > 0 && (
        <section className="os-card space-y-3 p-4">
          {balanceAsOf && (
            <p className="text-sm text-[var(--muted)]">{balanceAsOf}</p>
          )}
          <table role="table" className="mobile-table w-full text-left text-sm">
            <thead role="rowgroup">
              <tr role="row">
                {rows[0].map((item, index) => (
                  <th role="columnheader" key={index} scope="col">
                    {item}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {rows.slice(1).map((row, index) => (
                <tr role="row" key={index}>
                  {row.map((item, col) => (
                    <td
                      role="cell"
                      key={col}
                      data-label={col ? String(rows[0][col] ?? "") : undefined}
                      className="border-t border-[var(--border)] py-2"
                    >
                      {item}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap gap-2">
            {["pdf", "csv"].map((format) => (
              <a
                key={format}
                href={`/api/exchange-statements?${query}&format=${format}`}
                className={buttonVariants({ variant: "outline" })}
              >
                Download {format.toUpperCase()}
              </a>
            ))}
            {admin && (
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Email this statement to the selected partner?",
                    )
                  )
                    void request(true);
                }}
              >
                Email to partner
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

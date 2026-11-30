"use client";

import { useEffect, useState, type RefObject } from "react";
import Link from "next/link";

type Duplicate = {
  id: string;
  name: string;
  request_number: number;
  created_at: string;
  status: string;
  partnership_id: string;
};
export function DuplicateNotice({
  form,
  version = 0,
}: {
  form: RefObject<HTMLFormElement | null>;
  version?: number;
}) {
  const [matches, setMatches] = useState<Duplicate[]>([]);
  useEffect(() => {
    const element = form.current;
    if (!element) return;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;
    function check() {
      clearTimeout(timer);
      controller?.abort();
      timer = setTimeout(async () => {
        const rows = [
          ...element!.querySelectorAll("fieldset[data-request-group]"),
        ];
        const entries = (rows.length ? rows : [element!])
          .flatMap((row) => {
            const find = (name: string) =>
              [
                ...row.querySelectorAll<HTMLInputElement>(`[name="${name}"]`),
              ].map((field) => field.value);
            const page = find("placementPageUrl")[0] ?? "";
            const anchors = [...find("anchorText"), ...find("guestAnchorText")];
            const targets = [...find("targetLink"), ...find("guestTargetLink")];
            return (anchors.length ? anchors : [""]).map((anchor, index) => ({
              page,
              anchor,
              target: targets[index] ?? "",
            }));
          })
          .filter(
            ({ page, anchor, target }) =>
              /^https?:\/\//i.test(page) ||
              (anchor && /^https?:\/\//i.test(target)),
          )
          .slice(0, 50);
        if (!entries.length) {
          setMatches([]);
          return;
        }
        controller = new AbortController();
        const signal = controller.signal;
        try {
          const response = await fetch("/api/requests/duplicates", {
            method: "POST",
            signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ entries }),
          });
          if (response.ok && !signal.aborted) {
            const result = (
              await response.json()
            ).matches.flat() as Duplicate[];
            setMatches([
              ...new Map(result.map((item) => [item.id, item])).values(),
            ]);
          }
        } catch {
          /* Keep request creation available. */
        }
      }, 400);
    }
    check();
    element.addEventListener("input", check);
    return () => {
      clearTimeout(timer);
      controller?.abort();
      element.removeEventListener("input", check);
    };
  }, [form, version]);

  if (!matches.length) return null;
  return (
    <aside
      role="status"
      className="space-y-1 rounded-lg bg-[var(--warning-bg)] p-3 text-sm md:col-span-2"
    >
      <strong>Possible duplicate</strong>
      {matches.map((row) => (
        <p key={row.id}>
          {row.name} ·{" "}
          <Link
            className="underline"
            href={`/requests?partner=${row.partnership_id}&request=${row.id}`}
          >
            Request #{row.request_number}
          </Link>{" "}
          · {row.status.replaceAll("_", " ")} ·{" "}
          {new Date(row.created_at).toLocaleDateString("en-PK")}
        </p>
      ))}
    </aside>
  );
}

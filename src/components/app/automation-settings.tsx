"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { automationDefaults } from "@/lib/workspace-automation";

type Workspace = { id: string; name: string; counterpart_name?: string };
type Page = {
  settings: typeof automationDefaults;
  partners: Workspace[];
  overrides: { partnership_id: string; enabled: boolean }[];
  emailReady: boolean;
};

async function action(body?: object) {
  const response = await fetch(
    "/api/workspace-automation",
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

export function AutomationSettings() {
  const [data, setData] = useState<Page>();
  const [settings, setSettings] = useState(automationDefaults);
  const [partner, setPartner] = useState("");
  const [override, setOverride] = useState("default");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  function load() {
    return action().then((result: Page) => {
      setData(result);
      setSettings(result.settings);
    });
  }
  useEffect(() => {
    void load().catch((failure: Error) => setError(failure.message));
  }, []);
  async function save(mode: "settings" | "override" | "preview") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await action(
        mode === "override"
          ? {
              mode,
              override: {
                partnershipId: partner,
                enabled: override === "default" ? null : override === "on",
              },
            }
          : { mode, settings },
      );
      if (mode === "preview")
        setNotice(
          result.eligible +
            " requests meet the age and no-response checks. Preview sent no messages and changed no statuses.",
        );
      else {
        await load();
        setNotice("Automation settings saved.");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="os-card space-y-3 p-5" id="automation">
      <h2 className="font-semibold">Automation</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && (
        <div
          className="h-20 animate-pulse rounded bg-[var(--canvas)] motion-reduce:animate-none"
          role="status"
          aria-label="Loading automation settings"
        />
      )}
      {data && (
        <>
          {!data.emailReady && (
            <p className="text-sm text-[var(--muted)]">
              Email automation needs RESEND_API_KEY in Vercel before it can
              send.
            </p>
          )}
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save("settings");
            }}
          >
            <label className="flex gap-2 sm:col-span-2">
              <input
                type="checkbox"
                checked={settings.staleEnabled}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    staleEnabled: event.target.checked,
                  })
                }
              />{" "}
              Auto-close requests with no response
            </label>
            <label>
              Close after (days)
              <Input
                type="number"
                min={2}
                max={60}
                required
                value={settings.staleDays}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    staleDays: Number(event.target.value),
                  })
                }
              />
            </label>
            <label>
              Warning lead (days)
              <Input
                type="number"
                min={1}
                max={Math.max(1, settings.staleDays - 1)}
                required
                value={settings.warningLead}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    warningLead: Number(event.target.value),
                  })
                }
              />
            </label>
            <p className="text-sm text-[var(--muted)] sm:col-span-2">
              Only untouched requests qualify. The receiver gets a warning
              before a request can close.
            </p>
            <label className="flex gap-2 sm:col-span-2">
              <input
                type="checkbox"
                checked={settings.statementsEnabled}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    statementsEnabled: event.target.checked,
                  })
                }
              />{" "}
              Email previous-month statements on the first of each month
            </label>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button disabled={busy}>Save automation</Button>
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                onClick={() => void save("preview")}
              >
                Preview eligible requests
              </Button>
            </div>
          </form>
          <form
            className="grid items-end gap-2 border-t pt-3 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              void save("override");
            }}
          >
            <label>
              Statement workspace
              <Select
                value={partner}
                required
                onChange={(event) => {
                  const id = event.target.value;
                  setPartner(id);
                  const saved = data.overrides.find(
                    (item) => item.partnership_id === id,
                  );
                  setOverride(
                    saved ? (saved.enabled ? "on" : "off") : "default",
                  );
                }}
              >
                <option value="">Choose a partner</option>
                {data.partners.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.counterpart_name ?? item.name}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Monthly statements
              <Select
                value={override}
                onChange={(event) => setOverride(event.target.value)}
              >
                <option value="default">Use the global setting</option>
                <option value="on">Allow while globally enabled</option>
                <option value="off">Off for this workspace</option>
              </Select>
            </label>
            <Button variant="outline" disabled={!partner || busy}>
              Save workspace
            </Button>
          </form>
        </>
      )}
    </section>
  );
}

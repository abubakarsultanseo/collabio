"use client";

import { useState } from "react";
import { useToast } from "@/components/app/toast";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { defaultLinkSettings } from "@/lib/link-health";
import { copyFields } from "@/lib/share-request";
import { copyRequestPreferences } from "@/components/requests/copy-request-button";
import { preferenceChanged } from "@/components/chat/chat-realtime";
import { defaults, type WorkflowPreferences } from "@/lib/workflow-preferences";

type Settings = {
  email_actions_enabled: boolean;
  email_action_days: number;
  digest_default_hour: number;
  backup_retention: number;
  link_checker: typeof defaultLinkSettings;
};

export function AdminWorkflowSettings({ values }: { values: Settings }) {
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  const fields = [
    ["pendingMinutes", "Pending check interval (minutes)", 15, 1440],
    ["freshHours", "New live links (hours)", 1, 168],
    ["oldHours", "Older live links (hours)", 1, 168],
    ["confirmations", "Misses required", 2, 10],
    ["gapHours", "Minimum gap between misses (hours)", 1, 168],
    ["reminderDays", "Removal reminder (days)", 1, 30],
  ] as const;
  return (
    <form
      id="link-checker"
      className="os-card space-y-4 p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setBusy(true);
        try {
          const response = await fetch("/api/workflow-settings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email_actions_enabled: form.has("email_actions_enabled"),
              email_action_days: Number(form.get("email_action_days")),
              digest_default_hour: Number(form.get("digest_default_hour")),
              backup_retention: Number(form.get("backup_retention")),
              link_checker: {
                alerts: form.has("alerts"),
                ...Object.fromEntries(
                  fields.map(([key]) => [key, Number(form.get(key))]),
                ),
              },
            }),
          });
          if (!response.ok) throw new Error((await response.json()).error);
          notify("Settings saved.");
        } catch (error) {
          notify(
            error instanceof Error ? error.message : "Could not save settings.",
            "error",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="font-semibold">Workflow settings</h2>
      <label className="flex gap-2">
        <input
          type="checkbox"
          defaultChecked={values.email_actions_enabled}
          name="email_actions_enabled"
        />{" "}
        Email action links
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["email_action_days", "Action link lifetime (days)", 1, 30],
          ["digest_default_hour", "Default digest hour", 0, 23],
          ["backup_retention", "Backups to retain", 1, 12],
        ].map(([name, label, min, max]) => (
          <label key={name} className="text-sm">
            {label}
            <Input
              type="number"
              name={String(name)}
              min={min}
              max={max}
              defaultValue={
                values[
                  name as
                    | "email_action_days"
                    | "digest_default_hour"
                    | "backup_retention"
                ]
              }
              required
            />
          </label>
        ))}
      </div>
      <fieldset className="space-y-3 border-t border-[var(--border)] pt-3">
        <legend className="font-semibold">Link Checker</legend>
        <label className="flex gap-2">
          <input
            type="checkbox"
            name="alerts"
            defaultChecked={values.link_checker.alerts}
          />{" "}
          Link checker alerts and automatic Live status
        </label>
        <p className="text-sm text-[var(--muted)]">
          When off, checks are recorded in shadow mode. Review the results
          before enabling alerts.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {fields.map(([key, label, min, max]) => (
            <label key={key} className="text-sm">
              {label}
              <Input
                type="number"
                min={min}
                max={max}
                name={key}
                defaultValue={values.link_checker[key]}
                required
              />
            </label>
          ))}
        </div>
      </fieldset>
      <Button disabled={busy}>{busy ? "Saving…" : "Save settings"}</Button>
    </form>
  );
}

export function PersonalWorkflowSettings({
  values,
}: {
  values?: Partial<WorkflowPreferences>;
}) {
  const [busy, setBusy] = useState(false);
  const [fields, setFields] =
    useState<readonly (typeof copyFields)[number][]>(copyFields);
  const [initialized, setInitialized] = useState(false);
  const notify = useToast();
  const initial = { ...defaults, ...values };
  const copySelection = initialized ? fields : copyFields;
  const flags = [
    ["hide_last_seen", "Hide my last seen and online status"],
    ["chat_sound", "Play a sound for new messages"],
    ["browser_notifications", "Show browser chat notifications"],
    ["digest_enabled", "Send me a daily digest"],
    ["email_link_alerts", "Send link checker alerts by email"],
  ] as const;
  return (
    <form
      className="os-card space-y-4 p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const hour = (key: string) =>
          form.get(key) === "" ? null : Number(form.get(key));
        const preferences = {
          ...Object.fromEntries(flags.map(([key]) => [key, form.has(key)])),
          timezone: String(form.get("timezone")),
          digest_hour: hour("digest_hour"),
          quiet_start: hour("quiet_start"),
          quiet_end: hour("quiet_end"),
        };
        setBusy(true);
        try {
          const response = await fetch("/api/chat-preferences", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "save", preferences }),
          });
          if (!response.ok) throw new Error((await response.json()).error);
          window.dispatchEvent(new Event(preferenceChanged));
          if (initialized) {
            try {
              localStorage.setItem(
                "collabio:copy-fields",
                JSON.stringify(fields),
              );
            } catch {
              /* device storage is optional */
            }
          }
          notify("Preferences saved.");
        } catch (error) {
          notify(
            error instanceof Error
              ? error.message
              : "Could not save preferences.",
            "error",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Timezone
          <Input name="timezone" defaultValue={initial.timezone} required />
        </label>
        <label className="text-sm">
          Digest hour (0–23, optional)
          <Input
            type="number"
            name="digest_hour"
            min={0}
            max={23}
            defaultValue={initial.digest_hour ?? ""}
          />
        </label>
        <label className="text-sm">
          Quiet hours start (optional)
          <Input
            type="number"
            name="quiet_start"
            min={0}
            max={23}
            defaultValue={initial.quiet_start ?? ""}
          />
        </label>
        <label className="text-sm">
          Quiet hours end (optional)
          <Input
            type="number"
            name="quiet_end"
            min={0}
            max={23}
            defaultValue={initial.quiet_end ?? ""}
          />
        </label>
      </div>
      {flags.map(([key, label]) => (
        <label key={key} className="flex gap-2">
          <input
            name={key}
            type="checkbox"
            defaultChecked={initial[key]}
            onChange={
              key === "browser_notifications"
                ? (event) => {
                    if (
                      event.target.checked &&
                      typeof Notification !== "undefined"
                    )
                      void Notification.requestPermission().catch(() => {});
                  }
                : undefined
            }
          />
          {label}
        </label>
      ))}
      <details
        onToggle={(event) => {
          if (event.currentTarget.open && !initialized) {
            setFields(copyRequestPreferences());
            setInitialized(true);
          }
        }}
      >
        <summary className="cursor-pointer font-medium">
          Fields to include when copying requests
        </summary>
        <div className="mt-2 flex flex-wrap gap-3">
          {copyFields.map((field) => (
            <label key={field} className="flex gap-1 text-sm">
              <input
                type="checkbox"
                checked={copySelection.includes(field)}
                onChange={(event) => {
                  setFields((prev) =>
                    event.target.checked
                      ? [...prev, field]
                      : prev.filter((value) => value !== field),
                  );
                  setInitialized(true);
                }}
              />
              {field}
            </label>
          ))}
        </div>
      </details>
      <Button disabled={busy}>{busy ? "Saving…" : "Save preferences"}</Button>
    </form>
  );
}

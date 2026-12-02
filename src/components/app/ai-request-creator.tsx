"use client";

import { useState, useEffect, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { copyPlainText } from "@/components/requests/copy-request-button";
import type { AIResult } from "@/lib/ai-request-format";

const providers = ["openai", "anthropic", "mock"] as const;
type Provider = (typeof providers)[number];
const names = { openai: "OpenAI", anthropic: "Claude", mock: "Mock mode" };
type Settings = {
  providers: Record<Provider, boolean>;
  defaultProvider: Provider;
  remainingThisMonth: number;
  enabled: boolean;
  monthlyCap: number;
  customInstructions: string;
};
type Fields = {
  pageUrl: string;
  anchor: string;
  targetLink: string;
  articleText: string;
};
type Draft = {
  id: string;
  result: AIResult;
  texts: string[];
  provider: Provider;
  chosenIndex?: number;
  status?: string;
  partnershipId?: string;
} & Partial<Fields>;
type Recent = {
  id: string;
  page_url: string;
  anchor_text: string;
  status: string;
};
type Partner = { id: string; name: string; counterpart: string };
type Token = {
  id: string;
  label: string;
  created_at: string;
  last_used_at?: string;
};
const empty: Fields = {
  pageUrl: "",
  anchor: "",
  targetLink: "",
  articleText: "",
};

async function api<T>(url: string, method = "GET", body?: object): Promise<T> {
  const response = await fetch(url, {
    method,
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw new Error(
      data?.error ?? "Could not complete this action. Try again.",
    );
  return data;
}

export function AIRequestCreator() {
  const router = useRouter();
  const [settings, setSettings] = useState<Settings>();
  const [fields, setFields] = useState(empty);
  const [provider, setProvider] = useState<Provider>();
  const [draft, setDraft] = useState<Draft>();
  const [recent, setRecent] = useState<Recent[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [partner, setPartner] = useState("");
  const [index, setIndex] = useState(0);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setMessage("");
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Try again.");
    } finally {
      setBusy("");
    }
  }

  function refreshRecent() {
    return api<{ drafts: Recent[] }>("/api/ai/drafts").then((data) =>
      setRecent(data.drafts),
    );
  }
  function refreshTokens() {
    return api<{ tokens: Token[] }>("/api/extension/token").then((data) =>
      setTokens(data.tokens),
    );
  }
  useEffect(() => {
    void Promise.all([
      api<Settings>("/api/ai/status").then((status) => {
        setSettings(status);
        setProvider(
          status.providers[status.defaultProvider]
            ? status.defaultProvider
            : providers.find((item) => status.providers[item]),
        );
      }),
      api<{ partners: Partner[] }>("/api/extension/partners").then((data) =>
        setPartners(data.partners),
      ),
      refreshRecent(),
      refreshTokens(),
    ]).catch((failure: Error) => setError(failure.message));
  }, []);

  async function suggest(pageUrl: string, selected?: string) {
    setPartner(selected ?? "");
    if (selected) return;
    const host = new URL(pageUrl).hostname;
    const data = await api<{ suggestedPartnership?: string }>(
      "/api/extension/domain?host=" + encodeURIComponent(host),
    ).catch(() => null);
    if (data?.suggestedPartnership) setPartner(data.suggestedPartnership);
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run("generate", async () => {
      const data = await api<Draft>("/api/ai/request-draft", "POST", {
        ...fields,
        provider,
        articleText: fields.articleText.trim() || undefined,
      });
      setDraft({
        ...data,
        anchor: fields.anchor.trim(),
        targetLink: fields.targetLink.trim(),
      });
      setIndex(0);
      setSettings(
        (value) =>
          value && {
            ...value,
            remainingThisMonth: Math.max(0, value.remainingThisMonth - 1),
          },
      );
      await Promise.allSettled([suggest(fields.pageUrl), refreshRecent()]);
    });
  }

  function openDraft(id: string) {
    void run("open", async () => {
      const data = await api<Draft>("/api/ai/drafts/" + id);
      setDraft(data);
      setIndex(data.chosenIndex ?? 0);
      setFields({
        pageUrl: data.pageUrl ?? "",
        targetLink: data.targetLink ?? "",
        anchor: data.anchor ?? "",
        articleText: "",
      });
      setProvider(data.provider);
      await suggest(data.pageUrl ?? "", data.partnershipId);
    });
  }

  const score = draft?.result.relevancy_score ?? 0;
  const anchor = draft?.anchor ?? "";
  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-8">
      <header>
        <h1 className="text-2xl font-semibold">AI Request Creator</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Find a placement and write three variations for a link insertion.
        </p>
        {settings && (
          <p className="mt-2 text-sm" role="status">
            {providers
              .filter((item) => settings.providers[item])
              .map((item) =>
                item === "mock" ? names[item] : names[item] + " ready",
              )
              .join(" · ") || "No key yet"}
            {" · "}
            {settings.remainingThisMonth} uses left this month
            {settings.enabled ? "" : " · Disabled"}
          </p>
        )}
      </header>
      {settings && !providers.some((item) => settings.providers[item]) && (
        <p className="os-card p-4" role="status">
          API key not set yet. In Vercel → Project → Settings → Environment
          Variables, add <code>OPENAI_API_KEY</code> or{" "}
          <code>ANTHROPIC_API_KEY</code>. Add <code>AI_PROVIDER=mock</code> for
          a demo, then redeploy.
        </p>
      )}
      {error && (
        <p role="alert" className="os-card p-3">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <form
        onSubmit={generate}
        className="os-card grid gap-4 p-4 sm:grid-cols-2"
      >
        <label className="space-y-1 sm:col-span-2">
          <span>Blog/article URL</span>
          <Input
            name="pageUrl"
            type="url"
            required
            value={fields.pageUrl}
            onChange={(e) => setFields({ ...fields, pageUrl: e.target.value })}
          />
        </label>
        <label className="space-y-1">
          <span>Anchor text</span>
          <Input
            name="anchor"
            required
            maxLength={160}
            value={fields.anchor}
            onChange={(e) => setFields({ ...fields, anchor: e.target.value })}
          />
        </label>
        <label className="space-y-1">
          <span>Target link</span>
          <Input
            name="targetLink"
            type="url"
            required
            value={fields.targetLink}
            onChange={(e) =>
              setFields({ ...fields, targetLink: e.target.value })
            }
          />
        </label>
        <label className="space-y-1">
          <span>Provider</span>
          <Select
            value={provider ?? ""}
            onChange={(e) => setProvider(e.target.value as Provider)}
          >
            <option value="" disabled>
              Select a provider
            </option>
            {providers.map((item) => (
              <option
                key={item}
                value={item}
                disabled={!settings?.providers[item]}
              >
                {names[item]}
                {settings?.providers[item] ? "" : " (unavailable)"}
              </option>
            ))}
          </Select>
        </label>
        <details className="sm:col-span-2">
          <summary className="cursor-pointer">
            Article text (paste if the site blocks us)
          </summary>
          <Textarea
            aria-label="Article text"
            maxLength={15000}
            rows={5}
            className="mt-2"
            value={fields.articleText}
            onChange={(e) =>
              setFields({ ...fields, articleText: e.target.value })
            }
          />
        </details>
        <div className="sm:col-span-2">
          <Button
            type="submit"
            disabled={
              !!busy ||
              !settings?.enabled ||
              !provider ||
              !settings.providers[provider] ||
              !settings.remainingThisMonth
            }
          >
            {busy === "generate"
              ? "Generating…"
              : draft
                ? "Regenerate"
                : "Generate request"}
          </Button>
        </div>
      </form>
      {busy === "generate" && (
        <div
          role="status"
          aria-label="Generating request"
          className="os-card h-24 animate-pulse bg-[var(--brand-soft)] motion-reduce:animate-none"
        />
      )}
      {draft && (
        <section className="os-card space-y-4 p-4">
          <h2 className="font-semibold">
            Relevancy · {score} —{" "}
            {score >= 70
              ? "Good fit"
              : score >= 45
                ? "Possible fit"
                : "Low fit"}
          </h2>
          <p>{draft.result.relevancy_reason}</p>
          <p className="text-sm">
            <strong>Placement</strong> {draft.result.placement.section}
            <br />
            After: {draft.result.placement.after_sentence}
          </p>
          {draft.result.warnings.length > 0 && (
            <ul className="list-disc pl-5 text-sm">
              {draft.result.warnings.map((warning, i) => (
                <li key={i}>{warning}</li>
              ))}
            </ul>
          )}
          <fieldset className="grid gap-3">
            <legend className="mb-2 font-semibold">Choose a variation</legend>
            {draft.result.variations.map((item, i) => {
              const [before, after] = item.edited_content.split(
                "[" + anchor + "](" + draft.targetLink + ")",
              );
              return (
                <label
                  key={i}
                  className="block space-y-2 rounded-lg border p-3 break-words"
                >
                  <span className="flex items-center gap-2 font-semibold">
                    <input
                      type="radio"
                      name="variation"
                      checked={index === i}
                      onChange={() => setIndex(i)}
                    />
                    {item.label}
                  </span>
                  <span className="block text-sm">
                    <strong>Original</strong> {item.original_content}
                  </span>
                  <span className="block text-sm">
                    <strong>Edited</strong>{" "}
                    {after !== undefined ? (
                      <>
                        {before}
                        <mark>{anchor}</mark>
                        {after}
                      </>
                    ) : (
                      item.edited_content
                    )}
                  </span>
                  <span className="block text-sm text-[var(--muted)]">
                    {item.note}
                  </span>
                </label>
              );
            })}
          </fieldset>
          <div className="flex flex-wrap items-end gap-2">
            <Button
              variant="outline"
              disabled={!!busy}
              onClick={() =>
                void run("copy", async () => {
                  await copyPlainText(draft.texts[index]);
                  setMessage("Request copied.");
                })
              }
            >
              Copy request
            </Button>
            <label className="min-w-36 space-y-1">
              <span className="text-sm">Partner</span>
              <Select
                aria-label="Partner"
                value={partner}
                onChange={(e) => setPartner(e.target.value)}
              >
                <option value="">Choose a partner</option>
                {partners.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.counterpart || item.name}
                  </option>
                ))}
              </Select>
            </label>
            <Button
              disabled={!!busy || !partner || draft.status === "used"}
              onClick={() =>
                void run("share", async () => {
                  await api("/api/ai/drafts/" + draft.id, "PATCH", {
                    chosenIndex: index,
                    partnershipId: partner,
                  });
                  router.push(
                    "/requests?" +
                      new URLSearchParams({ partner, draft: draft.id }),
                  );
                })
              }
            >
              Share to partner
            </Button>
          </div>
        </section>
      )}
      <section className="os-card space-y-2 p-4">
        <h2 className="font-semibold">Recent drafts</h2>
        {!recent.length && (
          <p className="text-sm text-[var(--muted)]">
            Drafts appear here after you generate a request.
          </p>
        )}
        {recent.map((item) => (
          <div key={item.id} className="flex items-center gap-2 border-t pt-2">
            <span className="min-w-0 flex-1 truncate" title={item.page_url}>
              {item.anchor_text}
              {item.status === "used" ? " · Used" : ""}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={!!busy}
              onClick={() => openDraft(item.id)}
            >
              Open
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!!busy}
              onClick={() => {
                if (window.confirm("Delete this draft?"))
                  void run("delete", async () => {
                    await api("/api/ai/drafts/" + item.id, "DELETE");
                    if (draft?.id === item.id) setDraft(undefined);
                    await refreshRecent();
                  });
              }}
            >
              Delete
            </Button>
          </div>
        ))}
      </section>
      <details className="os-card space-y-3 p-4">
        <summary className="cursor-pointer font-semibold">
          Chrome extension and device tokens
        </summary>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>
            <a className="underline" href="/collabio-extension.zip" download>
              Download extension
            </a>{" "}
            and unzip it.
          </li>
          <li>
            Open <code>chrome://extensions</code> and enable Developer mode.
          </li>
          <li>Click Load unpacked and select the unzipped folder.</li>
          <li>
            Generate a device token below and paste it in extension Options.
          </li>
        </ol>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const label = new FormData(e.currentTarget).get("label");
            void run("token", async () => {
              const data = await api<{ token: string }>(
                "/api/extension/token",
                "POST",
                { label },
              );
              setSecret(data.token);
              await refreshTokens();
            });
          }}
        >
          <label className="space-y-1">
            <span>Device label</span>
            <Input
              name="label"
              placeholder="Work Chrome"
              required
              maxLength={80}
            />
          </label>
          <Button variant="outline" disabled={!!busy}>
            Generate token
          </Button>
        </form>
        {secret && (
          <div className="space-y-2">
            <p className="text-sm">
              Copy this token now. Collabio shows it once.
            </p>
            <Input
              readOnly
              value={secret}
              aria-label="Extension token"
              onFocus={(e) => e.target.select()}
            />
            <Button
              variant="outline"
              onClick={() =>
                void run("copy", async () => {
                  await copyPlainText(secret);
                  setSecret("");
                  setMessage("Token copied.");
                })
              }
            >
              Copy token
            </Button>
          </div>
        )}
        {tokens.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-2 border-t pt-2"
          >
            <span>
              {item.label}
              <br />
              <small>
                Created {new Date(item.created_at).toLocaleDateString()} ·{" "}
                {item.last_used_at
                  ? "Last used " +
                    new Date(item.last_used_at).toLocaleDateString()
                  : "Unused"}
              </small>
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={!!busy}
              onClick={() => {
                if (window.confirm("Revoke access for this device?"))
                  void run("revoke", async () => {
                    await api("/api/extension/token?id=" + item.id, "DELETE");
                    setSecret("");
                    await refreshTokens();
                  });
              }}
            >
              Revoke
            </Button>
          </div>
        ))}
      </details>
      {settings && (
        <details className="os-card space-y-3 p-4">
          <summary className="cursor-pointer font-semibold">
            AI settings
          </summary>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void run("settings", async () => {
                await api("/api/ai/settings", "POST", {
                  defaultProvider: form.get("provider"),
                  monthlyCap: Number(form.get("cap")),
                  enabled: form.has("enabled"),
                  customInstructions: form.get("instructions"),
                });
                setSettings(await api<Settings>("/api/ai/status"));
                setMessage("AI settings saved.");
              });
            }}
          >
            <label>
              Default provider
              <Select name="provider" defaultValue={settings.defaultProvider}>
                {providers.map((item) => (
                  <option key={item} value={item}>
                    {names[item]}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Monthly request cap
              <Input
                type="number"
                name="cap"
                min={1}
                max={10000}
                defaultValue={settings.monthlyCap}
                required
              />
            </label>
            <label className="flex items-center gap-2">
              <input
                name="enabled"
                type="checkbox"
                defaultChecked={settings.enabled}
              />{" "}
              Enable AI generation
            </label>
            <label className="sm:col-span-2">
              Custom instructions
              <Textarea
                name="instructions"
                rows={4}
                maxLength={3000}
                defaultValue={settings.customInstructions}
                placeholder="Example: Use an existing sentence whenever possible."
              />
            </label>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button disabled={!!busy}>Save settings</Button>
              <Button
                variant="ghost"
                type="button"
                onClick={(e) => {
                  const input =
                    e.currentTarget.form?.elements.namedItem("instructions");
                  if (input instanceof HTMLTextAreaElement) input.value = "";
                }}
              >
                Reset instructions
              </Button>
            </div>
          </form>
        </details>
      )}
    </div>
  );
}

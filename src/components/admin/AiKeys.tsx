"use client";

import { useActionState, useState, useTransition } from "react";
import clsx from "clsx";
import { addAiKey, deleteAiKey, moveAiKey, setAiKeyEnabled, testAiKey, updateAiKey, type KeyResult } from "@/app/admin/ai-keys/actions";
import { Button } from "../ui";

export interface AiKeyView {
  id: string;
  provider: "nvidia" | "groq" | "openrouter";
  label: string;
  key_hint: string;
  model: string | null;
  priority: number;
  enabled: boolean;
  status: "unknown" | "ok" | "limited" | "invalid" | "error";
  limited_until: string | null;
  last_error: string | null;
  last_used_at: string | null;
  last_checked_at: string | null;
}

const NAMES = { nvidia: "NVIDIA NIM", groq: "Groq", openrouter: "OpenRouter" } as const;

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });

function statusOf(k: AiKeyView, now: number): { text: string; tone: "ok" | "warn" | "bad" | "off" | "plain" } {
  if (!k.enabled) return { text: "Switched off", tone: "off" };
  if (k.status === "invalid") return { text: "Rejected: fix or replace", tone: "bad" };
  if (k.status === "limited" && k.limited_until && Date.parse(k.limited_until) > now) return { text: `Limit reached · back ${fmt(k.limited_until)}`, tone: "warn" };
  if (k.status === "limited") return { text: "Limit has reset", tone: "ok" };
  if (k.status === "ok") return { text: "Working", tone: "ok" };
  if (k.status === "error") return { text: "Last call failed", tone: "warn" };
  return { text: "Not checked yet", tone: "plain" };
}

const small = "inline-flex h-8 items-center rounded-full border border-line bg-white px-3 text-xs font-medium text-ink-soft transition hover:border-ink/30 hover:text-ink disabled:opacity-40";

export function AiKeyRow({ k, index, last, defaultModel }: { k: AiKeyView; index: number; last: boolean; defaultModel: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<KeyResult>(null);
  const [editing, setEditing] = useState(false);
  const [now] = useState(() => Date.now());
  const st = statusOf(k, now);

  const run = (fn: () => Promise<KeyResult>) =>
    start(async () => {
      setMsg(null);
      try {
        setMsg(await fn());
      } catch (e) {
        setMsg({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });
      }
    });

  return (
    <li className={clsx("py-4", !k.enabled && "opacity-70")} aria-busy={pending}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-butter font-serif text-sm font-semibold">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {k.label} <span className="font-normal text-mute">· {NAMES[k.provider]}</span>
          </p>
          <p className="mt-0.5 text-xs text-mute">
            <span className="font-mono">••••{k.key_hint}</span> · {k.model || defaultModel}
            {k.last_used_at && <> · last answered {fmt(k.last_used_at)}</>}
          </p>
          <span
            className={clsx(
              "mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
              st.tone === "ok" && "bg-mint text-moss",
              st.tone === "warn" && "bg-butter text-[#7a5b00]",
              st.tone === "bad" && "bg-rust/15 text-rust",
              st.tone === "off" && "bg-cream text-mute",
              st.tone === "plain" && "bg-cream text-ink-soft",
            )}
          >
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
            {st.text}
          </span>
          {k.last_error && k.status !== "ok" && <p className="mt-1.5 line-clamp-2 text-xs text-mute" title={k.last_error}>{k.last_error}</p>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={small} disabled={pending || index === 0} onClick={() => run(() => moveAiKey(k.id, "top"))}>
            Use first
          </button>
          <button type="button" className={small} disabled={pending || index === 0} onClick={() => run(() => moveAiKey(k.id, "up"))} aria-label={`Move ${k.label} up`}>
            ↑
          </button>
          <button type="button" className={small} disabled={pending || last} onClick={() => run(() => moveAiKey(k.id, "down"))} aria-label={`Move ${k.label} down`}>
            ↓
          </button>
          <button type="button" className={small} disabled={pending} onClick={() => run(() => testAiKey(k.id))}>
            {pending ? "…" : "Test"}
          </button>
          <button type="button" className={small} disabled={pending} onClick={() => run(() => setAiKeyEnabled(k.id, !k.enabled))}>
            {k.enabled ? "Switch off" : "Switch on"}
          </button>
          <button type="button" className={small} disabled={pending} onClick={() => setEditing((v) => !v)}>
            Edit
          </button>
          <button
            type="button"
            className={clsx(small, "hover:border-rust/50 hover:text-rust")}
            disabled={pending}
            onClick={() => {
              if (window.confirm(`Remove "${k.label}"? Bee stops using it straight away.`)) run(() => deleteAiKey(k.id));
            }}
          >
            Remove
          </button>
        </div>
      </div>

      {editing && (
        <form
          className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:pl-12"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(async () => {
              const r = await updateAiKey(k.id, String(f.get("label") ?? ""), String(f.get("model") ?? ""));
              if (r?.ok) setEditing(false);
              return r;
            });
          }}
        >
          <input name="label" defaultValue={k.label} maxLength={60} className="field" aria-label="Key name" />
          <input name="model" defaultValue={k.model ?? ""} placeholder={defaultModel} maxLength={120} className="field font-mono text-xs" aria-label="Model" />
          <Button disabled={pending} className="!h-11">Save</Button>
        </form>
      )}

      {msg && (
        <p role="status" className={clsx("mt-2 text-xs sm:pl-12", msg.ok ? "text-moss" : "text-rust")}>
          {msg.ok ? msg.message : msg.error}
        </p>
      )}
    </li>
  );
}

export function AddAiKeyForm({ disabled, defaultModel, providers }: { disabled: boolean; defaultModel: string; providers: { id: string; name: string; getKey: string }[] }) {
  const [state, action, pending] = useActionState(addAiKey, null);
  const [provider, setProvider] = useState(providers[0]?.id ?? "groq");
  const link = providers.find((p) => p.id === provider)?.getKey;

  return (
    <form action={action} className="space-y-4" key={state?.ok ? state.message : "form"}>
      <label className="block">
        <span className="label">Provider</span>
        <select name="provider" className="field" value={provider} onChange={(e) => setProvider(e.target.value)} disabled={disabled}>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-block text-xs text-ink-soft underline underline-offset-4">
            Get a key from {providers.find((p) => p.id === provider)?.name} ↗
          </a>
        )}
      </label>
      <label className="block">
        <span className="label">API key</span>
        <input name="key" type="password" required autoComplete="off" spellCheck={false} className="field font-mono" placeholder="Paste the key" disabled={disabled} />
        <span className="mt-1.5 block text-xs text-mute">Tested before it&rsquo;s saved, then stored encrypted. Nobody can read it back, only replace it.</span>
      </label>
      <label className="block">
        <span className="label">Name</span>
        <input name="label" maxLength={60} className="field" placeholder="e.g. Groq, second account" disabled={disabled} />
      </label>
      <label className="block">
        <span className="label">Model (optional)</span>
        <input name="model" maxLength={120} className="field font-mono text-xs" placeholder={defaultModel} disabled={disabled} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="first" className="h-4 w-4 accent-[#c89a1f]" disabled={disabled} />
        Use this key first
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={disabled || pending}>{pending ? "Testing the key…" : "Test & save key"}</Button>
        {state && (
          <span role="status" className={clsx("text-sm", state.ok ? "text-moss" : "text-rust")}>
            {state.ok ? state.message : state.error}
          </span>
        )}
      </div>
    </form>
  );
}

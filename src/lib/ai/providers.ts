import "server-only";
import { after } from "next/server";
import { log } from "@/lib/log";
import { SITE_URL } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import { sendTelegram } from "@/lib/telegram";
import { AI_PROVIDERS, DEFAULT_MODEL, classifyFailure, decryptKey, keyProof, readerHash, readerProof, type AiProviderId } from "./keys";

/**
 * One chat-completion call that survives a provider outage or a used-up key.
 *
 * NVIDIA NIM, Groq and OpenRouter all speak the OpenAI chat-completions format, so the
 * exact same messages (system prompt, memory, tool results) go to whichever key is up.
 *
 * Order: the keys in /admin/ai-keys (top to bottom), then any keys in env vars as a backup
 * (AI_PROVIDER_ORDER). A key that hits its limit is marked "limited" until the provider
 * says it resets, so every server instance skips it, and the team gets one Telegram alert.
 */

export type ChatRole = "system" | "user" | "assistant" | "tool";
export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}
export interface ChatMessage {
  role: ChatRole;
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
}
export interface ToolSpec {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}
export interface Completion {
  message: ChatMessage;
  provider: string;
  model: string;
}

interface Key {
  /** ai_keys row id, or env:<provider> */
  id: string;
  provider: AiProviderId;
  label: string;
  url: string;
  key: string;
  model: string;
  headers?: Record<string, string>;
  fromDb: boolean;
  dbStatus?: string;
  /** epoch ms; 0 when not limited */
  limitedUntil: number;
}

const headersFor = (p: AiProviderId): Record<string, string> | undefined =>
  p === "openrouter" ? { "X-Title": "Book Bee assistant", "HTTP-Referer": SITE_URL } : undefined;

function envKeys(): Key[] {
  const order = (process.env.AI_PROVIDER_ORDER || "nvidia,groq,openrouter")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is AiProviderId => s in AI_PROVIDERS);
  return [...new Set(order)].flatMap((p) => {
    const key = process.env[AI_PROVIDERS[p].envKey];
    if (!key) return [];
    return [{
      id: `env:${p}`,
      provider: p,
      label: `${AI_PROVIDERS[p].name} (env)`,
      url: AI_PROVIDERS[p].url,
      key,
      model: process.env[AI_PROVIDERS[p].envModel] || DEFAULT_MODEL,
      headers: headersFor(p),
      fromDb: false,
      limitedUntil: 0,
    }];
  });
}

interface DbRow {
  id: string;
  provider: AiProviderId;
  key_cipher: string;
  model: string | null;
  enabled: boolean;
  status: string;
  limited_until: string | null;
  label: string;
}

// Keys change rarely; reading them on every message would add a round trip to each reply.
let cache: { at: number; keys: Key[] } | null = null;
const TTL_MS = 30_000;

/** Called after an admin edits keys, so this instance picks the change up at once. */
export function forgetAiKeys() {
  cache = null;
}

export interface StoredKeyRow {
  id: string;
  provider: string;
  key_cipher: string;
  model: string | null;
  enabled: boolean;
  status: string;
  limited_until: string | null;
  label: string;
}

type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }> };

/**
 * Reads the saved keys (still encrypted). Sends the server's reader proof; databases
 * from before migration 1100 have the old no-argument function, so fall back to that.
 */
export async function readStoredKeys(supabase: Rpc) {
  const proof = readerProof();
  let res = await supabase.rpc("ai_keys_for_server", { p_proof: proof ?? "" });
  if (res.error?.code === "PGRST202") res = await supabase.rpc("ai_keys_for_server");
  return { rows: (res.data ?? []) as StoredKeyRow[], error: res.error };
}

/**
 * Tells the database which server may read the keys (a hash of the reader proof).
 * Only an admin's session can do this; it runs when an admin opens or changes AI keys.
 */
export async function registerKeyReader(supabase: Rpc) {
  const proof = readerProof();
  if (!proof) return;
  const { error } = await supabase.rpc("ai_keys_set_reader", { p_hash: readerHash(proof) });
  if (error && error.code !== "PGRST202") log.warn("ai_key_reader_register_failed", { code: error.code, message: error.message });
}

async function dbKeys(): Promise<Key[]> {
  try {
    const supabase = await createClient();
    if (!supabase) return [];
    const { rows: data, error } = await readStoredKeys(supabase as unknown as Rpc);
    if (error) {
      // PGRST202: migration 0900 not run yet. The env keys still work.
      if (error.code !== "PGRST202") log.warn("ai_keys_load_failed", { code: error.code, message: error.message });
      return [];
    }
    return ((data ?? []) as DbRow[]).flatMap((r) => {
      if (!r.enabled || r.status === "invalid" || !(r.provider in AI_PROVIDERS)) return [];
      const key = decryptKey(r.key_cipher);
      if (!key) {
        log.warn("ai_key_unreadable", { id: r.id, hint: "AI_KEYS_SECRET differs from the one this key was saved with" });
        return [];
      }
      return [{
        id: r.id,
        provider: r.provider,
        label: `${AI_PROVIDERS[r.provider].name} · ${r.label}`,
        url: AI_PROVIDERS[r.provider].url,
        key,
        model: r.model || DEFAULT_MODEL,
        headers: headersFor(r.provider),
        fromDb: true,
        dbStatus: r.status,
        limitedUntil: r.status === "limited" && r.limited_until ? Date.parse(r.limited_until) : 0,
      }];
    });
  } catch {
    // Outside a request (no cookies) or Supabase unreachable: fall back to env keys.
    return [];
  }
}

async function keys(): Promise<Key[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.keys;
  const list = [...(await dbKeys()), ...envKeys()];
  cache = { at: Date.now(), keys: list };
  return list;
}

export async function aiConfigured() {
  return (await keys()).length > 0;
}

// Short per-instance cool-down after a one-off failure (timeouts, 5xx).
const coolDown = new Map<string, number>();
const COOL_MS = 60_000;
const lastOkReport = new Map<string, number>();

export class AllProvidersFailed extends Error {
  constructor(public attempts: { provider: string; error: string }[]) {
    super("All AI providers failed");
  }
}

class ProviderError extends Error {
  constructor(message: string, public httpStatus: number | null, public retryAfter: string | null) {
    super(message);
  }
}

/** Runs after the response when possible, so reporting never slows a reply. */
function later(fn: () => Promise<unknown>) {
  const run = () => fn().catch((e) => log.warn("ai_key_report_failed", { message: e instanceof Error ? e.message : String(e) }));
  try {
    after(run);
  } catch {
    void run();
  }
}

async function report(k: Key, status: "ok" | "limited" | "invalid" | "error", until?: Date, error?: string) {
  if (!k.fromDb) return;
  const supabase = await createClient();
  if (!supabase) return;
  const { data: changed } = await supabase.rpc("ai_key_report", {
    p_id: k.id,
    p_proof: keyProof(k.key),
    p_status: status,
    p_limited_until: until?.toISOString() ?? null,
    p_error: error?.slice(0, 300) ?? null,
  });
  // Per-minute limits (a "slow down, retry in 2 s" 429) clear by themselves: Bee just uses the next
  // key for a minute. Only alert for real outages: a rejected key, or a limit lasting 15 minutes or more.
  const longLimit = status === "limited" && (!until || until.getTime() - Date.now() >= ALERT_LIMIT_MS);
  if (changed && (status === "invalid" || longLimit)) {
    const what =
      status === "invalid"
        ? "was <b>rejected</b> (wrong, expired or revoked key). It is switched out until you fix it."
        : `hit its <b>limit</b>${until ? ` until ${until.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" })}` : ""}.`;
    await sendTelegram(`🐝 AI key <b>${k.label.replace(/[<>&]/g, "")}</b> ${what}\nBee has moved to the next key.\nManage keys: ${SITE_URL}/admin/ai-keys`);
  }
}

let lastAllFailedAlert = 0;
const ALERT_LIMIT_MS = 15 * 60_000;

async function callOne(k: Key, messages: ChatMessage[], tools: ToolSpec[] | undefined, opts: { maxTokens: number; temperature: number; timeoutMs: number }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs);
  try {
    const res = await fetch(k.url, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${k.key}`, ...k.headers },
      body: JSON.stringify({
        model: k.model,
        messages,
        ...(tools?.length ? { tools, tool_choice: "auto" } : {}),
        max_tokens: opts.maxTokens,
        temperature: opts.temperature,
        stream: false,
      }),
    });
    if (!res.ok) {
      const body = (await res.text().catch(() => "")).slice(0, 300);
      throw new ProviderError(`HTTP ${res.status}: ${body}`, res.status, res.headers.get("retry-after"));
    }
    const json = (await res.json()) as { choices?: { message?: ChatMessage }[] };
    const msg = json.choices?.[0]?.message;
    if (!msg || (!msg.content && !msg.tool_calls?.length)) throw new ProviderError("Empty response", null, null);
    return { role: "assistant" as const, content: msg.content ?? null, ...(msg.tool_calls?.length ? { tool_calls: msg.tool_calls } : {}) };
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    throw new ProviderError(ctrl.signal.aborted ? `Timed out after ${opts.timeoutMs} ms` : e instanceof Error ? e.message : String(e), null, null);
  } finally {
    clearTimeout(timer);
  }
}

/** Sends a tiny request with one key. Used by the admin "Test" button. */
export async function testKey(provider: AiProviderId, key: string, model: string | null) {
  const k: Key = {
    id: "test",
    provider,
    label: "test",
    url: AI_PROVIDERS[provider].url,
    key,
    model: model || DEFAULT_MODEL,
    headers: headersFor(provider),
    fromDb: false,
    limitedUntil: 0,
  };
  const started = Date.now();
  try {
    await callOne(k, [{ role: "user", content: "Reply with the single word OK." }], undefined, { maxTokens: 20, temperature: 0, timeoutMs: 20_000 });
    return { ok: true as const, ms: Date.now() - started };
  } catch (e) {
    const pe = e as ProviderError;
    const verdict = pe.httpStatus ? classifyFailure(pe.httpStatus, pe.retryAfter) : { status: "error" as const };
    return { ok: false as const, ms: Date.now() - started, error: pe.message.slice(0, 300), ...verdict };
  }
}

/** Try each usable key in order with the same context; return the first good answer. */
export async function complete(
  messages: ChatMessage[],
  tools?: ToolSpec[],
  opts: Partial<{ maxTokens: number; temperature: number; timeoutMs: number }> = {},
): Promise<Completion> {
  const o = { maxTokens: 700, temperature: 0.4, timeoutMs: 20_000, ...opts };
  const list = await keys();
  if (!list.length) throw new AllProvidersFailed([{ provider: "none", error: "No AI key configured" }]);

  const now = Date.now();
  const resting = (k: Key) => k.limitedUntil > now || (coolDown.get(k.id) ?? 0) > now;
  // Fresh keys first in their set order; limited or cooling keys are still tried last rather than never.
  const ordered = [...list.filter((k) => !resting(k)), ...list.filter(resting)];
  const attempts: { provider: string; error: string }[] = [];

  for (const k of ordered) {
    const started = Date.now();
    try {
      const message = await callOne(k, messages, tools, o);
      coolDown.delete(k.id);
      if (k.fromDb && (k.dbStatus !== "ok" || Date.now() - (lastOkReport.get(k.id) ?? 0) > 10 * 60_000)) {
        k.dbStatus = "ok";
        k.limitedUntil = 0;
        lastOkReport.set(k.id, Date.now());
        later(() => report(k, "ok"));
      }
      if (attempts.length) log.warn("ai_fallback_used", { provider: k.provider, key: k.id, failed: attempts.map((a) => a.provider).join(",") });
      return { message, provider: k.provider, model: k.model };
    } catch (e) {
      const pe = e as ProviderError;
      const error = pe.message;
      attempts.push({ provider: k.label, error });
      coolDown.set(k.id, Date.now() + COOL_MS);
      const verdict = pe.httpStatus ? classifyFailure(pe.httpStatus, pe.retryAfter) : { status: "error" as const, until: undefined };
      if (verdict.status === "limited" && verdict.until) k.limitedUntil = verdict.until.getTime();
      if (verdict.status === "invalid") coolDown.set(k.id, Date.now() + 10 * 60_000);
      if (verdict.status !== "error" || k.dbStatus !== "error") {
        k.dbStatus = verdict.status;
        later(() => report(k, verdict.status, verdict.until, error));
      }
      log.warn("ai_provider_failed", { provider: k.provider, key: k.id, model: k.model, ms: Date.now() - started, error: error.slice(0, 200) });
    }
  }

  if (Date.now() - lastAllFailedAlert > 30 * 60_000) {
    lastAllFailedAlert = Date.now();
    later(() => sendTelegram(`🚨 <b>Every AI key failed</b> for the Bee assistant. Readers are being offered a call-back instead.\nAdd or switch a key: ${SITE_URL}/admin/ai-keys`));
  }
  throw new AllProvidersFailed(attempts);
}

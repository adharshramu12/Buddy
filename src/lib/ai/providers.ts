import "server-only";
import { log } from "@/lib/log";

/**
 * One chat-completion call that survives a provider outage.
 *
 * NVIDIA NIM, Groq and OpenRouter all speak the OpenAI chat-completions format, so the
 * exact same messages (system prompt, memory, tool results) go to whichever is up.
 * Order: AI_PROVIDER_ORDER (default nvidia,groq,openrouter). A provider that fails is
 * skipped for a short cool-down so the next visitor doesn't wait for it to time out again.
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

interface Provider {
  id: "nvidia" | "groq" | "openrouter";
  url: string;
  key: string | undefined;
  model: string;
  headers?: Record<string, string>;
}

// gpt-oss-120b is served by all three and handles tool calls well. Override per provider
// (e.g. GROQ_MODEL) when a provider retires a model — Groq retired Llama 3.3 70B in Aug 2026.
const DEFAULT_MODEL = "openai/gpt-oss-120b";

function providers(): Provider[] {
  const all: Record<Provider["id"], Provider> = {
    nvidia: {
      id: "nvidia",
      url: "https://integrate.api.nvidia.com/v1/chat/completions",
      key: process.env.NVIDIA_API_KEY,
      model: process.env.NVIDIA_MODEL || DEFAULT_MODEL,
    },
    groq: {
      id: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: process.env.GROQ_API_KEY,
      model: process.env.GROQ_MODEL || DEFAULT_MODEL,
    },
    openrouter: {
      id: "openrouter",
      url: "https://openrouter.ai/api/v1/chat/completions",
      key: process.env.OPENROUTER_API_KEY,
      model: process.env.OPENROUTER_MODEL || DEFAULT_MODEL,
      headers: { "X-Title": "Book Bee assistant", ...(process.env.NEXT_PUBLIC_SITE_URL ? { "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL } : {}) },
    },
  };
  const order = (process.env.AI_PROVIDER_ORDER || "nvidia,groq,openrouter")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is Provider["id"] => s in all);
  return [...new Set(order)].map((id) => all[id]).filter((p) => !!p.key);
}

export function aiConfigured() {
  return providers().length > 0;
}

// Per-instance cool-down after a failure (serverless instances each keep their own).
const coolDown = new Map<string, number>();
const COOL_MS = 60_000;

export class AllProvidersFailed extends Error {
  constructor(public attempts: { provider: string; error: string }[]) {
    super("All AI providers failed");
  }
}

class ProviderError extends Error {
  constructor(message: string, public retryable: boolean) {
    super(message);
  }
}

async function callOne(p: Provider, messages: ChatMessage[], tools: ToolSpec[] | undefined, opts: { maxTokens: number; temperature: number; timeoutMs: number }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs);
  try {
    const res = await fetch(p.url, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}`, ...p.headers },
      body: JSON.stringify({
        model: p.model,
        messages,
        ...(tools?.length ? { tools, tool_choice: "auto" } : {}),
        max_tokens: opts.maxTokens,
        temperature: opts.temperature,
        stream: false,
      }),
    });
    if (!res.ok) {
      const body = (await res.text().catch(() => "")).slice(0, 300);
      // 400/404/422 usually mean this provider can't take the request as written
      // (model retired, tools unsupported); another provider may still manage it.
      throw new ProviderError(`HTTP ${res.status}: ${body}`, true);
    }
    const json = (await res.json()) as { choices?: { message?: ChatMessage }[] };
    const msg = json.choices?.[0]?.message;
    if (!msg || (!msg.content && !msg.tool_calls?.length)) throw new ProviderError("Empty response", true);
    return { role: "assistant" as const, content: msg.content ?? null, ...(msg.tool_calls?.length ? { tool_calls: msg.tool_calls } : {}) };
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    throw new ProviderError(ctrl.signal.aborted ? `Timed out after ${opts.timeoutMs} ms` : e instanceof Error ? e.message : String(e), true);
  } finally {
    clearTimeout(timer);
  }
}

/** Try each configured provider in order with the same context; return the first good answer. */
export async function complete(
  messages: ChatMessage[],
  tools?: ToolSpec[],
  opts: Partial<{ maxTokens: number; temperature: number; timeoutMs: number }> = {},
): Promise<Completion> {
  const o = { maxTokens: 700, temperature: 0.4, timeoutMs: 20_000, ...opts };
  const list = providers();
  if (!list.length) throw new AllProvidersFailed([{ provider: "none", error: "No AI provider key configured" }]);

  const now = Date.now();
  // Healthy providers first; cooled-down ones are still tried last rather than never.
  const ordered = [...list.filter((p) => (coolDown.get(p.id) ?? 0) <= now), ...list.filter((p) => (coolDown.get(p.id) ?? 0) > now)];
  const attempts: { provider: string; error: string }[] = [];

  for (const p of ordered) {
    const started = Date.now();
    try {
      const message = await callOne(p, messages, tools, o);
      coolDown.delete(p.id);
      if (attempts.length) log.warn("ai_fallback_used", { provider: p.id, failed: attempts.map((a) => a.provider).join(",") });
      return { message, provider: p.id, model: p.model };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      attempts.push({ provider: p.id, error });
      coolDown.set(p.id, Date.now() + COOL_MS);
      log.warn("ai_provider_failed", { provider: p.id, model: p.model, ms: Date.now() - started, error: error.slice(0, 200) });
    }
  }
  throw new AllProvidersFailed(attempts);
}

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSettings } from "@/lib/data";
import { log } from "@/lib/log";
import { systemPrompt } from "./knowledge";
import { AllProvidersFailed, complete, type ChatMessage } from "./providers";
import { runTool, TOOL_SPECS, type ToolContext } from "./tools";

/**
 * One turn of the conversation:
 *   1. save the reader's message (so nothing is lost even if every AI is down),
 *   2. rebuild context = rules + running summary + recent messages,
 *   3. let the model call tools (orders, search, hand-over) for up to MAX_STEPS rounds,
 *      with every model call able to fall back to the next provider mid-turn,
 *   4. save the reply.
 * Older messages are folded into a running summary so long chats keep their memory
 * without sending the whole history every time.
 */

const MAX_STEPS = 4;
const RECENT = 16; // messages sent verbatim
const SUMMARISE_EVERY = 10; // re-summarise after this many new messages

export interface TurnInput {
  supabase: SupabaseClient;
  user: { id: string; email?: string } | null;
  name: string | null;
  conversationId: string;
  token: string;
  message: string;
  page: string | null;
}

export interface TurnResult {
  reply: string;
  provider: string | null;
  handoff: boolean; // true: AI unavailable, show the direct "talk to the team" form
  ticket: string | null;
  links: { href: string; label: string }[];
}

interface Stored {
  role: "user" | "assistant";
  content: string;
}

async function history(supabase: SupabaseClient, id: string, token: string, limit: number) {
  const { data, error } = await supabase.rpc("assistant_history", { p_conversation: id, p_token: token, p_limit: limit });
  if (error) throw error;
  return data as { summary: string; count: number; messages: Stored[] };
}

async function append(supabase: SupabaseClient, id: string, token: string, role: "user" | "assistant", content: string, meta: Record<string, unknown> = {}) {
  const { error } = await supabase.rpc("assistant_append", { p_conversation: id, p_token: token, p_role: role, p_content: content, p_meta: meta });
  if (error) throw error;
}

/** Internal links the reply mentions, offered as tappable chips. */
function linksIn(text: string) {
  const seen = new Set<string>();
  const out: { href: string; label: string }[] = [];
  const LABELS: Record<string, string> = {
    "/explore": "Browse books",
    "/library": "My library",
    "/profile#orders": "My orders",
    "/saved": "Saved books",
    "/sell": "Sell",
    "/sell/new": "List a book",
    "/sell/earnings": "Earnings",
    "/support": "Help requests",
    "/login": "Sign in",
    "/legal/refunds": "Refund policy",
    "/how-it-works": "How it works",
  };
  for (const m of text.matchAll(/(?<![\w/])(\/(?:books|orders|support)\/[\w-]+|\/(?:explore|library|profile#orders|saved|sell\/new|sell\/earnings|sell|support|login|legal\/refunds|how-it-works))(?![\w-])/g)) {
    const href = m[1];
    if (seen.has(href) || out.length >= 4) continue;
    seen.add(href);
    out.push({
      href,
      label: LABELS[href] ?? (href.startsWith("/books/") ? "View book" : href.startsWith("/orders/") ? "View order" : "View request"),
    });
  }
  return out;
}

/** Folds everything but the most recent messages into the running summary. Best-effort. */
export async function maybeSummarise(supabase: SupabaseClient, id: string, token: string) {
  try {
    const h = await history(supabase, id, token, 60);
    if (h.count < RECENT + SUMMARISE_EVERY || h.count % SUMMARISE_EVERY > 1) return;
    const older = h.messages.slice(0, Math.max(0, h.messages.length - RECENT));
    if (!older.length) return;
    const transcript = older.map((m) => `${m.role === "user" ? "Reader" : "Bee"}: ${m.content}`).join("\n").slice(-12000);
    const { message } = await complete(
      [
        {
          role: "system",
          content:
            "Update the running summary of a support chat between a Book Bee reader and the assistant Bee. Keep: who the reader is, books and orders mentioned (titles, order and ticket codes), problems and what was agreed or promised, preferences. Plain text, max 120 words. No phone numbers or emails.",
        },
        { role: "user", content: `Current summary:\n${h.summary || "(none)"}\n\nOlder messages:\n${transcript}` },
      ],
      undefined,
      { maxTokens: 250, temperature: 0.2, timeoutMs: 15_000 },
    );
    if (message.content) {
      await supabase.rpc("assistant_set_summary", { p_conversation: id, p_token: token, p_summary: message.content.trim() });
    }
  } catch (e) {
    log.warn("assistant_summary_failed", { message: e instanceof Error ? e.message : String(e) });
  }
}

export async function runTurn(input: TurnInput): Promise<TurnResult> {
  const { supabase, conversationId: id, token } = input;
  await append(supabase, id, token, "user", input.message);

  const [h, settings] = await Promise.all([history(supabase, id, token, RECENT), getSettings()]);
  const recent = h.messages; // includes the message just saved

  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt(settings, { signedIn: !!input.user, name: input.name, page: input.page }, h.summary) },
    ...recent.map((m) => ({ role: m.role, content: m.content }) as ChatMessage),
  ];

  const ctx: ToolContext = {
    supabase,
    user: input.user,
    name: input.name,
    conversationId: id,
    token,
    recap: () =>
      recent
        .slice(-8)
        .map((m) => `${m.role === "user" ? "Reader" : "Bee"}: ${m.content.slice(0, 200)}`)
        .join("\n"),
  };

  let provider: string | null = null;
  let ticket: string | null = null;
  const used: string[] = [];

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      // Last round: no tools, so the model has to answer.
      const res = await complete(messages, step < MAX_STEPS - 1 ? TOOL_SPECS : undefined);
      provider = res.provider;
      const calls = res.message.tool_calls?.slice(0, 3) ?? [];
      if (!calls.length) {
        const reply = (res.message.content ?? "").trim() || "Sorry, I lost my train of thought. Could you say that again?";
        await append(supabase, id, token, "assistant", reply, { provider, model: res.model, tools: used });
        return { reply, provider, handoff: false, ticket, links: linksIn(reply) };
      }
      messages.push({ role: "assistant", content: res.message.content ?? null, tool_calls: calls });
      for (const call of calls) {
        used.push(call.function.name);
        const out = await runTool(call.function.name, call.function.arguments, ctx);
        if (call.function.name === "create_support_ticket" && out && typeof out === "object" && "ticket_code" in out) {
          ticket = String((out as { ticket_code: string }).ticket_code);
        }
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(out).slice(0, 4000) });
      }
    }
    throw new Error("Too many tool rounds");
  } catch (e) {
    const all = e instanceof AllProvidersFailed;
    log.error("assistant_turn_failed", { all_providers: all, message: e instanceof Error ? e.message : String(e), tools: used.join(",") });
    const reply = ticket
      ? `I've passed this to the Book Bee team (request ${ticket}). They'll get back to you soon.`
      : "I'm having trouble answering right now. Leave your number and a line about the problem below, and someone from the Book Bee team will call you.";
    await append(supabase, id, token, "assistant", reply, { provider: null, error: true }).catch(() => undefined);
    return { reply, provider: null, handoff: !ticket, ticket, links: [] };
  }
}

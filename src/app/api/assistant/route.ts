import { after } from "next/server";
import { z } from "zod";
import { maybeSummarise, runTurn } from "@/lib/ai/agent";
import { aiConfigured } from "@/lib/ai/providers";
import { log } from "@/lib/log";
import { TICKET_CATEGORIES } from "@/lib/support";
import { ticketAlert } from "@/lib/telegram";
import { getSessionUser } from "@/lib/supabase/server";
import { clientIp, rateLimit } from "@/lib/upstash";

/**
 * The Bee assistant's single endpoint.
 *   open     → start or resume a chat, returns recent messages
 *   message  → one conversational turn (AI with tools, provider fallback, memory)
 *   handoff  → reach a human directly with a phone number; works even if every AI is down
 * A chat is identified by its id plus a random token that only the visitor's browser holds.
 */

export const maxDuration = 60;

const token = z.string().regex(/^[A-Za-z0-9_-]{32,128}$/);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), conversationId: z.uuid().nullable(), token }),
  z.object({
    action: z.literal("message"),
    conversationId: z.uuid(),
    token,
    message: z.string().trim().min(1).max(1000),
    page: z.string().max(200).nullable().optional(),
  }),
  z.object({
    action: z.literal("handoff"),
    conversationId: z.uuid(),
    token,
    phone: z.string().trim().max(20),
    description: z.string().trim().min(5, { error: "Tell us a little about the problem." }).max(1500),
    category: z.enum(TICKET_CATEGORIES).default("other"),
  }),
]);

/** "null" (sandboxed frames) or a malformed Origin must be refused, not crash the route. */
function originHost(origin: string) {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

export async function POST(request: Request) {
  // Same-origin only: the widget is the only client.
  const origin = request.headers.get("origin");
  if (origin && originHost(origin) !== request.headers.get("host")) return json({ error: "Forbidden" }, 403);

  const raw = await request.text();
  if (raw.length > 6000) return json({ error: "Message too long" }, 413);
  let body: z.infer<typeof schema>;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Bad request" }, 400);
    body = parsed.data;
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  const { supabase, user } = await getSessionUser();
  if (!supabase) return json({ error: "The assistant isn't available on this deployment." }, 503);

  const ip = clientIp(request.headers);
  const who = `${ip}:${user?.id ?? "guest"}`;

  try {
    if (body.action === "open") {
      const { data: id, error } = await supabase.rpc("assistant_open", { p_conversation: body.conversationId, p_token: body.token });
      if (error) {
        // An old or foreign id: start fresh instead of failing.
        if (body.conversationId && error.code === "P0002") {
          const fresh = await supabase.rpc("assistant_open", { p_conversation: null, p_token: body.token });
          if (fresh.error) throw fresh.error;
          return json({ conversationId: fresh.data, messages: [], ai: await aiConfigured() });
        }
        throw error;
      }
      const { data: h, error: hErr } = await supabase.rpc("assistant_history", { p_conversation: id, p_token: body.token, p_limit: 30 });
      if (hErr) throw hErr;
      return json({ conversationId: id, messages: (h as { messages: unknown[] }).messages, ai: await aiConfigured() });
    }

    if (body.action === "message") {
      const [minute, day] = await Promise.all([rateLimit("assistant", who), rateLimit("assistantDay", who)]);
      if (!minute.ok || !day.ok) {
        return json({ error: "You're sending messages quickly. Give me a few seconds.", retryAfter: Math.min(minute.retryAfter, day.retryAfter) }, 429);
      }
      if (!(await aiConfigured())) {
        return json({ reply: "Our assistant is resting right now. Leave your number and the problem below and the team will call you.", handoff: true, links: [], ticket: null });
      }
      let name: string | null = null;
      if (user) {
        const { data } = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
        name = data?.display_name ?? null;
      }
      const result = await runTurn({
        supabase,
        user,
        name,
        conversationId: body.conversationId,
        token: body.token,
        message: body.message,
        page: body.page ?? null,
      });
      after(() => maybeSummarise(supabase, body.conversationId, body.token));
      return json(result);
    }

    // handoff
    const limit = await rateLimit("write", `handoff:${who}`);
    if (!limit.ok) return json({ error: "We already have your request. The team will call you soon." }, 429);
    const phone = body.phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    if (!/^[6-9]\d{9}$/.test(phone)) return json({ error: "Enter a 10-digit mobile number." }, 400);
    const subject = body.description.split(/[.\n!?]/)[0].slice(0, 100) || "Call back request";
    const { data, error } = await supabase.rpc("create_support_ticket", {
      p_category: body.category,
      p_subject: subject.length >= 3 ? subject : "Call back request",
      p_description: body.description,
      p_order: null,
      p_listing: null,
      p_phone: phone,
      p_priority: "normal",
      p_source: "assistant",
      p_conversation: body.conversationId,
      p_token: body.token,
    });
    if (error) {
      if (error.code === "P0001") return json({ error: error.message }, 400);
      throw error;
    }
    const t = data as { code: string };
    let name: string | null = null;
    if (user) {
      const { data: p } = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
      name = p?.display_name ?? null;
    }
    await ticketAlert({
      code: t.code,
      category: body.category,
      priority: "normal",
      source: "assistant",
      subject,
      description: body.description,
      name,
      phone,
      email: user?.email ?? null,
      signedIn: !!user,
    });
    const reply = `Thanks — request ${t.code} is with the Book Bee team. Someone will call you on ${phone.slice(0, 2)}xxxxxx${phone.slice(-2)} soon.`;
    await supabase.rpc("assistant_append", { p_conversation: body.conversationId, p_token: body.token, p_role: "assistant", p_content: reply, p_meta: { handoff: true } });
    return json({ reply, ticket: t.code, handoff: false, links: user ? [{ href: `/support/${t.code}`, label: "View request" }] : [] });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    // Missing tables/functions = migration 0800 not run yet.
    const notReady = err.code === "PGRST202" || err.code === "42883" || err.code === "42P01";
    log.error("assistant_route_failed", { action: body.action, code: err.code, message: err.message?.slice(0, 200) });
    return json({ error: notReady ? "The assistant is being set up. Please use the Contact page for now." : "Something went wrong. Please try again." }, notReady ? 503 : 500);
  }
}

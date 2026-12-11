import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getListings } from "@/lib/data";
import { log } from "@/lib/log";
import { ticketAlert } from "@/lib/telegram";
import { TICKET_CATEGORIES, type TicketCategory } from "@/lib/support";
import type { ToolSpec } from "./providers";

/**
 * The assistant's tools. Every read runs through the visitor's own Supabase session,
 * so row-level security decides what it can see: a reader's tools can only ever return
 * that reader's orders and tickets, whatever the model asks for.
 */

export interface ToolContext {
  supabase: SupabaseClient;
  user: { id: string; email?: string } | null;
  name: string | null;
  conversationId: string;
  token: string;
  /** Last few lines of the chat, sent with a hand-over alert so the team has context. */
  recap: () => string;
}

export const TOOL_SPECS: ToolSpec[] = [
  {
    type: "function",
    function: {
      name: "search_books",
      description: "Search Book Bee's live shop by title, author, subject or ISBN. Returns up to 6 verified books with price and condition.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Title, author, subject or ISBN" },
          mode: { type: "string", enum: ["buy", "rent"], description: "Only books for sale or only for rent" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "my_orders",
      description: "The signed-in reader's recent orders (status, items, totals) and their rentals with due dates and deposit status.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "order_status",
      description: "Details and delivery tracking for one of the signed-in reader's orders, by its code like BB-1A2B3C4D.",
      parameters: { type: "object", properties: { code: { type: "string" } }, required: ["code"] },
    },
  },
  {
    type: "function",
    function: {
      name: "my_tickets",
      description: "The signed-in reader's help requests and their status.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "create_support_ticket",
      description:
        "Hand the conversation to Book Bee's human team. They get an instant alert with the details. Use once per problem, after you understand it. Guests must give a phone number.",
      parameters: {
        type: "object",
        properties: {
          category: { type: "string", enum: [...TICKET_CATEGORIES] },
          subject: { type: "string", description: "Short summary, max 120 characters" },
          description: { type: "string", description: "What happened, what the reader wants, and anything useful the team should know" },
          phone: { type: "string", description: "10-digit Indian mobile number for a call back, if the reader gave one" },
          order_code: { type: "string", description: "Order code if this is about an order, like BB-1A2B3C4D" },
          priority: { type: "string", enum: ["low", "normal", "high"], description: "high = money taken with no order, damaged/wrong book, safety, or a very upset reader" },
        },
        required: ["category", "subject", "description"],
      },
    },
  },
];

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const SIGN_IN = { error: "not_signed_in", tell_reader: "They need to sign in at /login to see their orders and requests." };

async function searchBooks(args: Record<string, unknown>) {
  const q = str(args.query, 80);
  if (q.length < 2) return { results: [] };
  const mode = args.mode === "buy" || args.mode === "rent" ? args.mode : undefined;
  const list = await getListings({ q, ...(mode ? { mode } : {}) }, 6);
  return {
    results: list.slice(0, 6).map((l) => ({
      id: l.id,
      link: `/books/${l.id}`,
      title: l.title,
      author: l.author,
      condition: l.verifiedCondition ? `${l.verifiedCondition}/10` : null,
      buy_price: l.mode !== "rent" ? l.price : null,
      rent: l.mode !== "buy" ? { fee: l.rentalFee, days: l.rentalDays, refundable_deposit: l.deposit } : null,
      sold_by: l.seller.name,
    })),
  };
}

async function myOrders(ctx: ToolContext) {
  if (!ctx.user) return SIGN_IN;
  const [orders, rentals] = await Promise.all([
    ctx.supabase
      .from("orders")
      .select("id, code, status, total, deposit_total, payment_method, created_at, order_items(title, kind)")
      .order("created_at", { ascending: false })
      .limit(8),
    ctx.supabase
      .from("rentals")
      .select("status, due_at, deposit, deposit_status, order_items(title)")
      .not("status", "eq", "completed")
      .order("due_at", { ascending: true })
      .limit(8),
  ]);
  if (orders.error) throw orders.error;
  return {
    orders: (orders.data ?? []).map((o) => ({
      code: o.code,
      status: o.status,
      placed: o.created_at.slice(0, 10),
      total: o.total,
      deposits_included: o.deposit_total,
      payment: o.payment_method,
      items: (o.order_items as { title: string; kind: string }[] | null)?.map((i) => `${i.title} (${i.kind})`),
      link: `/orders/${o.id}`,
    })),
    active_rentals: (rentals.data ?? []).map((r) => ({
      book: (r.order_items as unknown as { title: string } | null)?.title,
      status: r.status,
      due: r.due_at?.slice(0, 10) ?? null,
      deposit: r.deposit,
      deposit_status: r.deposit_status,
    })),
    all_orders: "/profile#orders",
  };
}

async function orderStatus(ctx: ToolContext, args: Record<string, unknown>) {
  if (!ctx.user) return SIGN_IN;
  const code = str(args.code, 20).toUpperCase().replace(/^BB(?!-)/, "BB-");
  if (!/^BB-[0-9A-F]{8}$/.test(code)) return { error: "bad_code", tell_reader: "Order codes look like BB-1A2B3C4D." };
  const { data, error } = await ctx.supabase
    .from("orders")
    .select("id, code, status, total, deposit_total, delivery_fee, payment_method, created_at, order_items(title, author, kind, price, rental_fee, rental_days, deposit), deliveries(kind, status, eta, tracking_note, updated_at), payments(status)")
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { error: "not_found", tell_reader: "No order with that code on this account." };
  return { ...data, link: `/orders/${data.id}`, can_cancel_online: ["pending_payment", "confirmed"].includes(data.status) };
}

async function myTickets(ctx: ToolContext) {
  if (!ctx.user) return SIGN_IN;
  const { data, error } = await ctx.supabase
    .from("support_tickets")
    .select("code, status, category, subject, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(8);
  if (error) throw error;
  return { tickets: (data ?? []).map((t) => ({ ...t, link: `/support/${t.code}` })) };
}

async function createTicket(ctx: ToolContext, args: Record<string, unknown>) {
  const category = (TICKET_CATEGORIES as readonly string[]).includes(str(args.category)) ? (str(args.category) as TicketCategory) : "other";
  const subject = str(args.subject, 120) || "Help request from the assistant";
  const description = str(args.description, 3000);
  if (description.length < 5) return { error: "need_details", tell_reader: "Ask what happened before handing over." };
  const phone = str(args.phone, 20).replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "") || null;
  const priority = ["low", "normal", "high"].includes(str(args.priority)) ? str(args.priority) : "normal";

  let orderId: string | null = null;
  const orderCode = str(args.order_code, 20).toUpperCase() || null;
  if (orderCode && ctx.user) {
    const { data } = await ctx.supabase.from("orders").select("id").eq("code", orderCode).maybeSingle();
    orderId = data?.id ?? null;
  }

  const { data, error } = await ctx.supabase.rpc("create_support_ticket", {
    p_category: category,
    p_subject: subject,
    p_description: description,
    p_order: orderId,
    p_listing: null,
    p_phone: phone,
    p_priority: priority,
    p_source: "assistant",
    p_conversation: ctx.conversationId,
    p_token: ctx.token,
  });
  if (error) {
    // Business-rule messages from the database are safe to pass on.
    if (error.code === "P0001") return { error: "rejected", tell_reader: error.message };
    throw error;
  }
  const t = data as { id: string; code: string; phone: boolean };
  const alerted = await ticketAlert({
    code: t.code,
    category,
    priority,
    source: "assistant",
    subject,
    description,
    name: ctx.name,
    phone,
    email: ctx.user?.email ?? null,
    orderCode: orderId ? orderCode : null,
    signedIn: !!ctx.user,
    conversation: ctx.recap(),
  });
  return {
    ok: true,
    ticket_code: t.code,
    team_alerted: alerted,
    callback_number_on_file: t.phone,
    track_at: ctx.user ? `/support/${t.code}` : null,
  };
}

/** Runs one tool call; never throws (errors go back to the model as data). */
export async function runTool(name: string, rawArgs: string, ctx: ToolContext): Promise<unknown> {
  let args: Record<string, unknown> = {};
  try {
    args = rawArgs ? (JSON.parse(rawArgs) as Record<string, unknown>) : {};
  } catch {
    return { error: "bad_arguments" };
  }
  try {
    switch (name) {
      case "search_books":
        return await searchBooks(args);
      case "my_orders":
        return await myOrders(ctx);
      case "order_status":
        return await orderStatus(ctx, args);
      case "my_tickets":
        return await myTickets(ctx);
      case "create_support_ticket":
        return await createTicket(ctx, args);
      default:
        return { error: "unknown_tool" };
    }
  } catch (e) {
    log.error("assistant_tool_failed", { tool: name, message: e instanceof Error ? e.message : String(e) });
    return { error: "tool_failed", tell_reader: "That lookup didn't work just now. Offer to connect them with the team." };
  }
}

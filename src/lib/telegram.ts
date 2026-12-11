import "server-only";
import { log } from "@/lib/log";
import { SITE_URL } from "@/lib/site";

/**
 * Alerts the Book Bee team on Telegram. TELEGRAM_BOT_TOKEN comes from @BotFather;
 * TELEGRAM_CHAT_ID is the team group (or a person) the bot posts to. Both stay on
 * the server. A failed alert never fails the customer's request: the ticket is
 * already saved and shows up in /admin/support either way.
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function telegramConfigured() {
  return !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

export async function sendTelegram(html: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    log.warn("telegram_not_configured", {});
    return false;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: html.slice(0, 4000), parse_mode: "HTML", disable_web_page_preview: true }),
    });
    if (!res.ok) log.warn("telegram_failed", { status: res.status, body: (await res.text().catch(() => "")).slice(0, 200) });
    return res.ok;
  } catch (e) {
    log.warn("telegram_failed", { error: e instanceof Error ? e.message : String(e) });
    return false;
  } finally {
    clearTimeout(timer);
  }
}

const PRIORITY_ICON: Record<string, string> = { urgent: "🚨", high: "🔴", normal: "🟡", low: "⚪" };

export interface TicketAlert {
  code: string;
  category: string;
  priority: string;
  source: string;
  subject: string;
  description: string;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  orderCode?: string | null;
  signedIn: boolean;
  conversation?: string | null; // short recap of the chat so far
}

export function ticketAlert(t: TicketAlert) {
  const lines = [
    `${PRIORITY_ICON[t.priority] ?? "🟡"} <b>New ${esc(t.category.replaceAll("_", " "))} request</b> · <code>${esc(t.code)}</code>`,
    `<b>${esc(t.subject)}</b>`,
    "",
    esc(t.description.slice(0, 1200)),
    "",
    `👤 ${esc(t.name || (t.signedIn ? "Reader" : "Guest"))}${t.signedIn ? "" : " (not signed in)"}`,
    t.phone ? `📞 <a href="tel:+91${esc(t.phone)}">+91 ${esc(t.phone)}</a>` : "📞 No number given",
    t.email ? `✉️ ${esc(t.email)}` : null,
    t.orderCode ? `📦 Order <code>${esc(t.orderCode)}</code>` : null,
    `Via ${t.source === "assistant" ? "the Bee assistant" : "the help form"} · priority ${esc(t.priority)}`,
    t.conversation ? `\n<b>Chat so far</b>\n<i>${esc(t.conversation.slice(0, 1200))}</i>` : null,
    "",
    `<a href="${SITE_URL}/admin/support/${encodeURIComponent(t.code)}">Open in admin →</a>`,
  ];
  return sendTelegram(lines.filter((l) => l !== null).join("\n"));
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BeeGlyph } from "./BeeGlyph";

interface Msg {
  role: "user" | "assistant";
  content: string;
  links?: { href: string; label: string }[];
  handoff?: boolean;
  error?: boolean;
}

const STORE = "bb-bee-chat";
const GREETING: Msg = {
  role: "assistant",
  content: "Hi, I'm Bee 🐝 I can find books, check your orders and rentals, explain how renting and selling work, or get a person from the Book Bee team for you. What do you need?",
};
const STARTERS = ["Find a book for me", "Where is my order?", "How does renting work?", "I have a problem with a book"];

function newToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

function loadSession(): { id: string | null; token: string } {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "null") as { id?: string; token?: string } | null;
    if (s?.token && /^[0-9a-f]{64}$/.test(s.token)) return { id: s.id ?? null, token: s.token };
  } catch {}
  return { id: null, token: newToken() };
}

async function call<T>(body: unknown): Promise<T> {
  const res = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

/** Plain text with internal links (/books/…, /library) made tappable and **bold** rendered. */
function rich(text: string): ReactNode {
  const parts = text.split(/(\/(?:books|orders|support)\/[\w-]+|\/(?:explore|library|profile#orders|saved|sell\/new|sell\/earnings|sell|support|login|legal\/refunds|how-it-works)(?![\w-])|\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => {
    if (!p) return null;
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (p.startsWith("/")) {
      return (
        <Link key={i} href={p} className="underline decoration-honey-deep decoration-2 underline-offset-2">
          {p}
        </Link>
      );
    }
    return <Fragment key={i}>{p}</Fragment>;
  });
}

export function BeeChat({ open, onClose }: { open: boolean; onClose: () => void }) {
  const path = usePathname();
  const [session, setSession] = useState<{ id: string | null; token: string } | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [handoff, setHandoff] = useState<{ phone: string; description: string; sending: boolean; error: string | null } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Start or resume the conversation the first time the panel opens.
  useEffect(() => {
    if (!open || session) return;
    const s = loadSession();
    call<{ conversationId: string; messages: { role: "user" | "assistant"; content: string }[] }>({ action: "open", conversationId: s.id, token: s.token })
      .then((r) => {
        const next = { id: r.conversationId, token: s.token };
        localStorage.setItem(STORE, JSON.stringify(next));
        setSession(next);
        if (r.messages.length) setMsgs([GREETING, ...r.messages]);
      })
      .catch((e: Error) => {
        setSession({ id: null, token: s.token });
        setMsgs([GREETING, { role: "assistant", content: e.message, error: true }]);
      })
      .finally(() => setReady(true));
  }, [open, session]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy, handoff]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || busy || !session?.id) return;
      setInput("");
      setMsgs((m) => [...m, { role: "user", content: message }]);
      setBusy(true);
      try {
        const r = await call<{ reply: string; links: Msg["links"]; handoff: boolean }>({
          action: "message",
          conversationId: session.id,
          token: session.token,
          message,
          page: path,
        });
        setMsgs((m) => [...m, { role: "assistant", content: r.reply, links: r.links, handoff: r.handoff }]);
        if (r.handoff) setHandoff({ phone: "", description: message, sending: false, error: null });
      } catch (e) {
        setMsgs((m) => [...m, { role: "assistant", content: (e as Error).message, error: true }]);
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy, session, path],
  );

  const submitHandoff = async (e: FormEvent) => {
    e.preventDefault();
    if (!handoff || !session?.id) return;
    setHandoff({ ...handoff, sending: true, error: null });
    try {
      const r = await call<{ reply: string; links: Msg["links"] }>({
        action: "handoff",
        conversationId: session.id,
        token: session.token,
        phone: handoff.phone,
        description: handoff.description,
        category: "other",
      });
      setHandoff(null);
      setMsgs((m) => [...m, { role: "assistant", content: r.reply, links: r.links }]);
    } catch (err) {
      setHandoff((h) => (h ? { ...h, sending: false, error: (err as Error).message } : h));
    }
  };

  const restart = () => {
    const fresh = { id: null, token: newToken() };
    localStorage.setItem(STORE, JSON.stringify(fresh));
    setSession(null);
    setMsgs([GREETING]);
    setHandoff(null);
    setReady(false);
  };

  return (
    <div
      id="bee-chat"
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-label="Bee, the Book Bee assistant"
      hidden={!open}
      className="fixed inset-x-2 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] z-[60] flex max-h-[min(36rem,calc(100dvh-11rem))] flex-col overflow-hidden rounded-[1.6rem] border-2 border-dashed border-honey/80 bg-[#fffef9] shadow-[var(--shadow-lift)] sm:inset-x-auto sm:right-4 sm:w-[24rem] md:right-6 md:bottom-24 md:max-h-[min(38rem,calc(100dvh-8rem))] short:bottom-2 short:max-h-[calc(100dvh-1rem)]"
    >
      <header className="flex items-center gap-3 border-b border-dashed border-honey/60 bg-butter/70 px-4 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-honey/90">
          <BeeGlyph className="h-8 w-8" busy={busy} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-serif text-lg leading-tight font-semibold">Bee</span>
          <span className="flex items-center gap-1.5 text-xs text-ink-soft">
            <span className="h-2 w-2 rounded-full bg-sage" aria-hidden="true" /> Book Bee assistant · a person can step in
          </span>
        </span>
        <button type="button" onClick={restart} className="rounded-full px-2 py-1 text-xs text-ink-soft underline-offset-4 hover:underline" title="Start a new conversation">
          New chat
        </button>
        <button type="button" onClick={onClose} aria-label="Close chat" className="grid h-9 w-9 place-items-center rounded-full hover:bg-honey/40">
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite" data-lenis-prevent>
        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex gap-2"}>
            {m.role === "assistant" && (
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-butter">
                <BeeGlyph className="h-5 w-5" />
              </span>
            )}
            <div className="max-w-[85%]">
              <p
                className={
                  m.role === "user"
                    ? "rounded-2xl rounded-br-md bg-ink px-3.5 py-2 text-[0.92rem] leading-snug whitespace-pre-wrap text-paper"
                    : `rounded-2xl rounded-tl-md px-3.5 py-2 text-[0.92rem] leading-snug whitespace-pre-wrap ${m.error ? "bg-blush text-ink" : "bg-mint/80 text-ink"}`
                }
              >
                {m.role === "assistant" ? rich(m.content) : m.content}
              </p>
              {!!m.links?.length && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {m.links.map((l) => (
                    <Link key={l.href} href={l.href} className="rounded-full border border-dashed border-honey-deep/60 bg-paper px-3 py-1 text-xs font-medium hover:bg-butter">
                      {l.label} →
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2 text-xs text-ink-soft" role="status">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-butter">
              <BeeGlyph className="h-5 w-5" busy />
            </span>
            <span className="bee-typing" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="sr-only">Bee is typing</span>
          </div>
        )}

        {msgs.length === 1 && ready && !busy && (
          <div className="flex flex-wrap gap-2 pt-1">
            {STARTERS.map((s) => (
              <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-dashed border-honey-deep/60 bg-paper px-3 py-1.5 text-xs hover:bg-butter">
                {s}
              </button>
            ))}
          </div>
        )}

        {handoff && (
          <form onSubmit={submitHandoff} className="space-y-2 rounded-2xl border border-dashed border-honey-deep/60 bg-butter/50 p-3">
            <p className="text-sm font-medium">Talk to the Book Bee team</p>
            <label className="block text-xs text-ink-soft">
              Mobile number
              <input
                inputMode="tel"
                autoComplete="tel-national"
                required
                value={handoff.phone}
                onChange={(e) => setHandoff({ ...handoff, phone: e.target.value })}
                placeholder="10-digit number"
                className="mt-1 h-10 w-full rounded-xl border border-line bg-paper px-3 text-sm text-ink"
              />
            </label>
            <label className="block text-xs text-ink-soft">
              What&rsquo;s the problem?
              <textarea
                required
                rows={3}
                maxLength={1500}
                value={handoff.description}
                onChange={(e) => setHandoff({ ...handoff, description: e.target.value })}
                className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink"
              />
            </label>
            {handoff.error && <p className="text-xs text-rust">{handoff.error}</p>}
            <div className="flex gap-2">
              <button disabled={handoff.sending} className="h-9 flex-1 rounded-full bg-honey text-sm font-medium disabled:opacity-60">
                {handoff.sending ? "Sending…" : "Ask them to call me"}
              </button>
              <button type="button" onClick={() => setHandoff(null)} className="h-9 rounded-full px-3 text-sm text-ink-soft">
                Not now
              </button>
            </div>
            <p className="text-[0.7rem] text-mute">Only the Book Bee team sees your number. It&rsquo;s never shared with buyers or sellers.</p>
          </form>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex items-end gap-2 border-t border-dashed border-honey/60 bg-paper px-3 py-3"
      >
        <label htmlFor="bee-input" className="sr-only">
          Message Bee
        </label>
        <textarea
          id="bee-input"
          ref={inputRef}
          rows={1}
          maxLength={1000}
          value={input}
          disabled={!session?.id}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder={session?.id ? "Ask about a book, order or rental…" : ready ? "Chat is unavailable right now" : "Connecting…"}
          className="max-h-28 min-h-10 flex-1 resize-none rounded-2xl border border-line bg-[#fffef9] px-3.5 py-2 text-[0.92rem] leading-snug outline-none focus:border-honey-deep"
        />
        <button
          type="submit"
          disabled={busy || !input.trim() || !session?.id}
          aria-label="Send"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-honey transition-opacity disabled:opacity-40"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
            <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </form>
      <p className="bg-paper px-4 pb-2 text-center text-[0.65rem] text-mute">
        Bee is an AI and can make mistakes. Chats are kept to help you; see our <Link href="/legal/privacy" className="underline">privacy policy</Link>.
      </p>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

type Result = { ok: true } | { ok: false; error: string };

/** Reply box for a help request. Staff also get "internal note" (never shown to the customer). */
export function TicketReplyBox({
  ticketId,
  send,
  staff = false,
  closed = false,
}: {
  ticketId: string;
  send: (input: { ticketId: string; body: string; internal?: boolean }) => Promise<Result>;
  staff?: boolean;
  closed?: boolean;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (closed && !staff) {
    return <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-ink-soft">This request is closed. If you still need help, open a new one.</p>;
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await send({ ticketId, body, ...(staff ? { internal } : {}) });
          if (!r.ok) return setError(r.error);
          setBody("");
          toast.success(staff && internal ? "Note saved" : "Message sent");
          router.refresh();
        });
      }}
    >
      <label htmlFor={`reply-${ticketId}`} className="label">
        {staff ? (internal ? "Internal note (only staff see this)" : "Reply to the customer") : "Add a message"}
      </label>
      <textarea
        id={`reply-${ticketId}`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={4}
        maxLength={4000}
        required
        className={`field min-h-28 w-full ${internal ? "!border-dashed !border-honey-deep !bg-butter/40" : ""}`}
        placeholder={staff ? "Write a reply…" : "Anything to add? Photos can be described here; the team may call you."}
      />
      {error && <p className="text-sm text-rust">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending || !body.trim()} className="h-11 rounded-full bg-honey px-6 text-sm font-medium disabled:opacity-50">
          {pending ? "Sending…" : staff && internal ? "Save note" : "Send"}
        </button>
        {staff && (
          <label className="flex items-center gap-2 text-sm text-ink-soft">
            <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} className="accent-[#c89a1f]" />
            Internal note
          </label>
        )}
      </div>
    </form>
  );
}

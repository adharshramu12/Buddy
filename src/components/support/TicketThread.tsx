import clsx from "clsx";
import { fmtDate } from "@/lib/pricing";

export interface ThreadMessage {
  id: number;
  body: string;
  is_staff: boolean;
  internal: boolean;
  created_at: string;
}

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** A help request's messages. `viewer` decides the labels: the reader sees "You", staff see "Customer". */
export function TicketThread({ messages, viewer }: { messages: ThreadMessage[]; viewer: "reader" | "staff" }) {
  if (!messages.length) return <p className="text-sm text-mute">No messages yet.</p>;
  return (
    <ol className="space-y-4">
      {messages.map((m) => {
        const mine = viewer === "staff" ? m.is_staff : !m.is_staff;
        const who = m.is_staff ? (m.internal ? "Internal note" : "Book Bee team") : viewer === "staff" ? "Customer" : "You";
        return (
          <li key={m.id} className={clsx("flex", mine ? "justify-end" : "justify-start")}>
            <div
              className={clsx(
                "max-w-[min(36rem,88%)] rounded-2xl px-4 py-3 text-sm leading-relaxed",
                m.internal ? "border border-dashed border-honey-deep/70 bg-butter/60" : mine ? "bg-ink text-paper" : "border border-line bg-mint/60",
              )}
            >
              <p className={clsx("mb-1 text-[0.7rem] font-medium tracking-wide uppercase", mine && !m.internal ? "text-paper/70" : "text-ink-soft")}>
                {who} · {fmtDate(m.created_at)} {time(m.created_at)}
              </p>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

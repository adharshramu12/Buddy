"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createTicket } from "@/app/actions";
import { CATEGORY_LABEL, TICKET_CATEGORIES, type TicketCategory } from "@/lib/support";

/** Open a help request: complaint, return, refund, delivery, payout or anything else. */
export function NewTicketForm({
  orders,
  defaultOrderId,
  defaultCategory,
  hasPhone,
}: {
  orders: { id: string; code: string; label: string }[];
  defaultOrderId?: string | null;
  defaultCategory?: TicketCategory | null;
  hasPhone: boolean;
}) {
  const router = useRouter();
  const [category, setCategory] = useState<TicketCategory | "">(defaultCategory ?? (defaultOrderId ? "order" : ""));
  const [orderId, setOrderId] = useState(defaultOrderId ?? "");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="card space-y-5 p-6 md:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await createTicket({ category, subject, description, orderId: orderId || null, phone });
          if (!r.ok) return setError(r.error);
          toast.success(`Request ${r.data} sent. The team has been alerted.`);
          router.push(`/support/${r.data}`);
        });
      }}
    >
      <fieldset>
        <legend className="label">What is it about?</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {TICKET_CATEGORIES.map((c) => (
            <label
              key={c}
              className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm has-[:checked]:border-honey-deep has-[:checked]:bg-butter/50"
            >
              <input type="radio" name="category" value={c} checked={category === c} onChange={() => setCategory(c)} className="accent-[#c89a1f]" required />
              {CATEGORY_LABEL[c]}
            </label>
          ))}
        </div>
      </fieldset>

      {orders.length > 0 && (
        <label className="block">
          <span className="label">Which order? (optional)</span>
          <select value={orderId} onChange={(e) => setOrderId(e.target.value)} className="field mt-2 w-full">
            <option value="">Not about a specific order</option>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.code} · {o.label}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block">
        <span className="label">Subject</span>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} required className="field mt-2 w-full" placeholder="e.g. Pages missing in the book I received" />
      </label>

      <label className="block">
        <span className="label">Tell us what happened</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={5}
          maxLength={3000}
          required
          className="field mt-2 min-h-32 w-full"
          placeholder="What went wrong, when, and what you'd like us to do."
        />
      </label>

      <label className="block">
        <span className="label">Mobile number for a call back {hasPhone ? "(optional, we have one on file)" : "(recommended)"}</span>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel-national" className="field mt-2 w-full" placeholder="10-digit number" />
        <span className="mt-1 block text-xs text-mute">Only the Book Bee team sees it. It&rsquo;s never shared with buyers or sellers.</span>
      </label>

      {error && <p className="text-sm text-rust">{error}</p>}
      <button disabled={pending} className="h-12 w-full rounded-full bg-honey text-sm font-medium disabled:opacity-60 sm:w-auto sm:px-8">
        {pending ? "Sending…" : "Send to the Book Bee team"}
      </button>
    </form>
  );
}

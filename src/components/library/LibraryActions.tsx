"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { addReview, requestReturn } from "@/app/actions";
import { Button } from "../ui";

const SLOTS = ["Tomorrow, 9am – 1pm", "Tomorrow, 2pm – 7pm", "Day after, 9am – 1pm", "Day after, 2pm – 7pm"];

export function ReturnButton({ rentalId }: { rentalId: string }) {
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState(SLOTS[0]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open)
    return (
      <Button className="h-9 px-4 text-sm" onClick={() => setOpen(true)}>
        Request return pickup
      </Button>
    );
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">When should we collect it?</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {SLOTS.map((s) => (
          <button key={s} onClick={() => setSlot(s)} className={clsx("rounded-xl border px-3 py-2.5 text-left text-sm", slot === s ? "border-ink bg-white" : "border-line text-ink-soft")}>
            {s}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-rust">{error}</p>}
      <div className="flex gap-2">
        <Button
          className="h-9 px-4 text-sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await requestReturn(rentalId, slot);
              if (!r.ok) setError(r.error);
            })
          }
        >
          {pending ? "Scheduling…" : "Confirm pickup"}
        </Button>
        <Button variant="ghost" className="h-9 px-4 text-sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function ReviewButton({ orderItemId, sellerId, sellerName }: { orderItemId: string; sellerId: string; sellerName: string }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(9);
  const [body, setBody] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  if (done) return <p className="text-sm text-moss">Thanks for rating {sellerName}.</p>;
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="text-sm font-medium underline underline-offset-4 hover:text-honey-deep">
        Rate the seller
      </button>
    );
  return (
    <div className="mt-2 space-y-3 rounded-2xl bg-cream/70 p-4">
      <p className="text-sm font-medium">How was {sellerName}?</p>
      <div className="flex gap-1">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} onClick={() => setRating(n)} className={clsx("h-8 w-8 rounded-lg text-xs font-medium", n <= rating ? "bg-honey" : "bg-white text-mute")}>
            {n}
          </button>
        ))}
      </div>
      <textarea className="field min-h-20" placeholder="Was the copy as described?" value={body} onChange={(e) => setBody(e.target.value)} maxLength={1500} />
      {msg && <p className="text-sm text-rust">{msg}</p>}
      <Button
        className="h-9 px-4 text-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await addReview({ orderItemId, sellerId, rating, body });
            if (r.ok) setDone(true);
            else setMsg(r.error);
          })
        }
      >
        Post review
      </Button>
    </div>
  );
}

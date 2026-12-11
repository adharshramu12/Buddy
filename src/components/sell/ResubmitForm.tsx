"use client";

import { useState, useTransition } from "react";
import { resubmitListing } from "@/app/actions";
import type { Listing } from "@/lib/types";
import { Button } from "../ui";
import { ConditionPicker, PricingFields, pricingToNumbers, type PricingValue } from "./fields";
import { usePriceSignals } from "./usePriceSignals";

export function ResubmitForm({ l, commission }: { l: Listing; commission: number }) {
  const [open, setOpen] = useState(false);
  const [p, setP] = useState<PricingValue>({
    mode: l.mode,
    price: l.price?.toString() ?? "",
    rentalFee: l.rentalFee?.toString() ?? "",
    rentalDays: l.rentalDays?.toString() ?? "14",
    deposit: l.deposit?.toString() ?? "",
    originalPrice: l.originalPrice?.toString() ?? "",
  });
  const [condition, setCondition] = useState(l.sellerCondition);
  const [notes, setNotes] = useState(l.conditionNotes);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const signals = usePriceSignals({ isbn: l.isbn, title: l.title, author: l.author, category: l.categorySlug, exclude: l.id }, open);

  if (!open)
    return (
      <Button variant="secondary" className="h-9 px-4 text-sm" onClick={() => setOpen(true)}>
        Edit and resubmit
      </Button>
    );

  return (
    <div className="mt-4 space-y-6 rounded-3xl border border-line bg-paper p-5">
      <PricingFields v={p} set={(patch) => setP({ ...p, ...patch })} commission={commission} condition={condition} signals={signals} coverRequired={false} />
      <div>
        <span className="label">Condition</span>
        <ConditionPicker value={condition} onChange={setCondition} />
      </div>
      <label className="block">
        <span className="label">Notes for readers</span>
        <textarea className="field min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={400} />
      </label>
      {error && <p className="text-sm text-rust">{error}</p>}
      <div className="flex gap-2">
        <Button
          variant="honey"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await resubmitListing(l.id, { ...pricingToNumbers(p), condition, conditionNotes: notes });
              if (!res.ok) setError(res.error);
              else setOpen(false);
            })
          }
        >
          {pending ? "Sending…" : "Send back for verification"}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

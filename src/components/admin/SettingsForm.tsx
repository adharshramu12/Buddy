"use client";

import { useActionState } from "react";
import { updateSettings } from "@/app/admin/actions";
import { Button } from "../ui";

export interface SettingsValues {
  seller_commission_rate: number;
  rental_commission_rate: number;
  platform_fee_rate: number;
  delivery_fee: number;
  free_delivery_over: number;
  late_fee_per_day: number;
}

export function SettingsForm({ s, canEdit }: { s: SettingsValues; canEdit: boolean }) {
  const [state, action, pending] = useActionState(updateSettings, null);
  const pct = (n: number) => Math.round(Number(n) * 1000) / 10;
  const fields: [string, string, number, string, string][] = [
    ["seller_commission", "Commission on sales", pct(s.seller_commission_rate), "%", "Book Bee's share of each sale. Proposed 30–35%."],
    ["rental_commission", "Commission on rentals", pct(s.rental_commission_rate), "%", "Book Bee's share of each rental fee."],
    ["platform_fee", "Buyer platform fee", pct(s.platform_fee_rate), "%", "Added to purchases at checkout. 0 = off."],
    ["delivery_fee", "Delivery fee", Number(s.delivery_fee), "₹", "Per order."],
    ["free_delivery_over", "Free delivery over", Number(s.free_delivery_over), "₹", "Order value for free delivery."],
    ["late_fee", "Late fee per day", Number(s.late_fee_per_day), "₹", "Recorded for policy; not charged automatically yet."],
  ];
  return (
    <form action={action} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        {fields.map(([name, label, value, unit, hint]) => (
          <label key={name} className="block rounded-2xl border border-line bg-[#fffef9] p-4">
            <span className="label">{label}</span>
            <span className="relative block">
              {unit === "₹" && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute">₹</span>}
              <input name={name} defaultValue={value} inputMode="decimal" disabled={!canEdit} className={`field ${unit === "₹" ? "pl-7" : "pr-8"}`} />
              {unit === "%" && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-mute">%</span>}
            </span>
            <span className="mt-1.5 block text-xs text-mute">{hint}</span>
          </label>
        ))}
      </div>
      {canEdit ? (
        <div className="flex items-center gap-4">
          <Button disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button>
          {state?.ok && <span className="text-sm text-moss">Saved. New orders use these numbers.</span>}
          {state && !state.ok && <span className="text-sm text-rust">{state.error}</span>}
        </div>
      ) : (
        <p className="text-sm text-mute">Only admins can change these.</p>
      )}
    </form>
  );
}

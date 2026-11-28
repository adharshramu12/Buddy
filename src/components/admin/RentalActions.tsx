"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import { completeInspection, receiveReturn } from "@/app/admin/actions";
import { inr } from "@/lib/pricing";
import { Button } from "../ui";

export function RentalActions({ rentalId, status, deposit, startCondition }: { rentalId: string; status: string; deposit: number; startCondition: number | null }) {
  const [pending, start] = useTransition();
  const [inspecting, setInspecting] = useState(status === "inspecting");
  const [condition, setCondition] = useState(startCondition ?? 8);
  const [deduction, setDeduction] = useState("0");
  const [notes, setNotes] = useState("");
  const d = Math.min(deposit, Math.max(0, Number(deduction) || 0));

  if (status === "completed" || status === "awaiting_delivery") return null;

  if (!inspecting)
    return (
      <div className="flex flex-wrap gap-2">
        <Button
          className="h-9 px-4 text-sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await receiveReturn(rentalId);
              if (!r.ok) return void toast.error(r.error);
              toast("Marked as received. Inspect it next.");
              setInspecting(true);
            })
          }
        >
          {status === "active" ? "Book came back early" : "Book received at Book Bee"}
        </Button>
      </div>
    );

  return (
    <div className="space-y-3 rounded-xl border border-dashed border-honey/70 bg-butter/30 p-4">
      <p className="text-sm font-medium">
        Inspection <span className="font-normal text-mute">· left at {startCondition ?? "—"}/10</span>
      </p>
      <div className="grid grid-cols-10 gap-1">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setCondition(n)}
            className={clsx("h-8 rounded-md border text-xs font-medium", n <= condition ? "border-moss bg-moss text-paper" : "border-line bg-white text-ink-soft")}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <label>
          <span className="label">Damage deduction (₹)</span>
          <input className="field h-10 py-0" inputMode="numeric" value={deduction} onChange={(e) => setDeduction(e.target.value.replace(/[^\d]/g, ""))} />
          <span className="mt-1 block text-xs text-mute">Max {inr(deposit)}</span>
        </label>
        <label>
          <span className="label">What was wrong? (shown to the reader)</span>
          <input className="field h-10 py-0" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Water damage on pages 40–48" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          className="h-9 px-4 text-sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await completeInspection({ rentalId, condition, deduction: d, notes });
              if (r.ok) toast(d ? `Refunding ${inr(deposit - d)} after ${inr(d)} deduction` : `Full deposit of ${inr(deposit)} refunded`);
              else toast.error(r.error);
            })
          }
        >
          Finish and refund {inr(deposit - d)}
        </Button>
        {d > 0 && <span className="text-xs text-rust">Keeping {inr(d)} of the deposit</span>}
      </div>
    </div>
  );
}

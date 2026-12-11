"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addHouseStock } from "@/app/admin/actions";
import type { Category } from "@/lib/types";
import type { ConditionReport } from "@/lib/validation";
import { Button } from "../ui";
import { ConditionPicker, PricingFields, pricingToNumbers, type PricingValue } from "../sell/fields";
import { PhotoSlots, isUploading, uploadedPhotos, type SlotPhotos } from "../sell/PhotoSlots";
import { ConditionChecklist, checklistComplete, type ChecklistValue } from "../sell/ConditionChecklist";
import { usePriceSignals } from "../sell/usePriceSignals";

const EMPTY_PRICING: PricingValue = { mode: "buy", price: "", rentalFee: "", rentalDays: "14", deposit: "", originalPrice: "" };

/** Staff form for books Book Bee bought offline. They're inspected in hand, so they publish immediately. */
export function HouseStockForm({ categories }: { categories: Category[] }) {
  const [d, setD] = useState({ title: "", author: "", isbn: "", category: "", description: "" });
  const [photos, setPhotos] = useState<SlotPhotos>({});
  const [report, setReport] = useState<ChecklistValue>({});
  const [condition, setCondition] = useState(8);
  const [notes, setNotes] = useState("");
  const [p, setP] = useState<PricingValue>(EMPTY_PRICING);
  const [cost, setCost] = useState("");
  const [from, setFrom] = useState("");
  const [internal, setInternal] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const signals = usePriceSignals({ isbn: d.isbn, title: d.title, author: d.author, category: d.category });
  const groups = [...new Set(categories.map((c) => c.group))];
  const ready = uploadedPhotos(photos);

  const reset = () => {
    setD({ title: "", author: "", isbn: "", category: "", description: "" });
    setPhotos({});
    setReport({});
    setCondition(8);
    setNotes("");
    setP(EMPTY_PRICING);
    setCost("");
    setFrom("");
    setInternal("");
    setCreated(null);
  };

  const submit = () =>
    start(async () => {
      setError(null);
      if (isUploading(photos)) return setError("Wait for the photos to finish uploading.");
      if (ready.length < 4) return setError("Add at least 4 photos: front, back, spine and page edges.");
      if (!checklistComplete(report)) return setError("Complete the condition checklist.");
      const res = await addHouseStock({
        ...d,
        ...pricingToNumbers(p),
        condition,
        conditionNotes: notes,
        conditionReport: report as ConditionReport,
        photos: ready,
        cost: cost === "" ? null : Number(cost),
        acquiredFrom: from,
        notes: internal,
      });
      if (!res.ok) return setError(res.error);
      toast.success(`${d.title} is live`);
      setCreated(res.id);
    });

  if (created)
    return (
      <div className="rounded-2xl border border-dashed border-honey/70 bg-butter/30 p-6 text-sm">
        <p className="font-medium">{d.title} is on the shelf.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/books/${created}`} className="rounded-full bg-ink px-4 py-2 text-paper">
            View listing
          </Link>
          <Button variant="secondary" onClick={reset}>
            Add another book
          </Button>
        </div>
      </div>
    );

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-line bg-[#fffef9] p-5">
        <h2 className="text-lg font-semibold">The book</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="label">Title</span>
            <input className="field" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
          </label>
          <label>
            <span className="label">Author</span>
            <input className="field" value={d.author} onChange={(e) => setD({ ...d, author: e.target.value })} />
          </label>
          <label>
            <span className="label">ISBN (optional)</span>
            <input className="field" inputMode="numeric" value={d.isbn} onChange={(e) => setD({ ...d, isbn: e.target.value })} />
          </label>
          <label>
            <span className="label">Category</span>
            <select className="field" value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })}>
              <option value="">Choose…</option>
              {groups.map((g) => (
                <optgroup key={g} label={g}>
                  {categories
                    .filter((c) => c.group === g)
                    .map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2">
            <span className="label">Description for readers (optional)</span>
            <textarea className="field min-h-20" maxLength={600} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-[#fffef9] p-5">
        <h2 className="text-lg font-semibold">Photos</h2>
        <p className="mt-1 text-sm text-ink-soft">The first four are required. Add the rest so readers see what they&rsquo;re getting.</p>
        <div className="mt-4">
          <PhotoSlots value={photos} onChange={setPhotos} optionalFrom={4} />
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-[#fffef9] p-5">
        <h2 className="text-lg font-semibold">Condition</h2>
        <div className="mt-4">
          <ConditionChecklist value={report} onChange={setReport} seller={false} />
        </div>
        <div className="mt-6">
          <span className="label">Verified condition, out of 10</span>
          <ConditionPicker value={condition} onChange={setCondition} />
        </div>
        <label className="mt-6 block">
          <span className="label">Notes readers will see (optional)</span>
          <textarea className="field min-h-20" maxLength={400} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </section>

      <section className="rounded-2xl border border-line bg-[#fffef9] p-5">
        <h2 className="text-lg font-semibold">Price</h2>
        <div className="mt-4">
          <PricingFields v={p} set={(patch) => setP({ ...p, ...patch })} commission={0} condition={condition} signals={signals} coverRequired={false} />
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-[#fffef9] p-5">
        <h2 className="text-lg font-semibold">Purchase record</h2>
        <p className="mt-1 text-sm text-ink-soft">Staff only. Never shown on the listing.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label>
            <span className="label">What we paid (₹, optional)</span>
            <input className="field" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^0-9.]/g, ""))} />
          </label>
          <label>
            <span className="label">Bought from (optional)</span>
            <input className="field" maxLength={120} value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Shop, fair, donor…" />
          </label>
          <label className="sm:col-span-2">
            <span className="label">Internal notes (optional)</span>
            <textarea className="field min-h-16" maxLength={500} value={internal} onChange={(e) => setInternal(e.target.value)} />
          </label>
        </div>
      </section>

      {error && <p className="rounded-xl bg-rust/10 px-4 py-3 text-sm text-rust">{error}</p>}
      <Button variant="honey" disabled={pending} onClick={submit}>
        {pending ? "Publishing…" : "Publish to the shelf"}
      </Button>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { lookupIsbn, submitListing, type IsbnInfo } from "@/app/actions";
import { PHOTO_SLOTS, type ConditionReport } from "@/lib/validation";
import { toast } from "sonner";
import type { Category } from "@/lib/types";
import { inr } from "@/lib/pricing";
import { Cover } from "../Cover";
import { Button } from "../ui";
import { ConditionPicker, PricingFields, pricingToNumbers, type PricingValue } from "./fields";
import { PhotoSlots, isUploading, uploadedPhotos, type SlotPhotos } from "./PhotoSlots";
import { ConditionChecklist, checklistComplete, type ChecklistValue } from "./ConditionChecklist";
import { usePriceSignals } from "./usePriceSignals";

gsap.registerPlugin(useGSAP);

const STEPS = ["Photos", "Details", "Condition", "Pricing", "Review"];

export function SellWizard({ categories, commission, rentalCommission }: { categories: Category[]; commission: number; rentalCommission?: number }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [photos, setPhotos] = useState<SlotPhotos>({});
  const [d, setD] = useState({ title: "", author: "", isbn: "", category: "", description: "" });
  const [looking, setLooking] = useState(false);
  const [found, setFound] = useState<IsbnInfo | null>(null);

  const lookup = async () => {
    setLooking(true);
    const r = await lookupIsbn(d.isbn);
    setLooking(false);
    if (!r.ok) {
      setFound(null);
      return void toast.error(r.error);
    }
    setFound(r.data!);
    setD((cur) => ({ ...cur, title: r.data!.title, author: r.data!.author || cur.author }));
  };
  const [condition, setCondition] = useState(8);
  const [notes, setNotes] = useState("");
  const [report, setReport] = useState<ChecklistValue>({});
  const [p, setP] = useState<PricingValue>({ mode: "both", price: "", rentalFee: "", rentalDays: "14", deposit: "", originalPrice: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const panel = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    gsap.fromTo(panel.current, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.6, ease: "expo.out" });
  }, [step]);

  const signals = usePriceSignals({ isbn: d.isbn, title: d.title, author: d.author, category: d.category }, step >= 3);
  const ready = uploadedPhotos(photos);
  const uploading = isUploading(photos);
  const cover = photos.front?.preview;
  const stepError = (): string | null => {
    if (step === 0) {
      if (uploading) return "Wait for the photos to finish uploading.";
      const missing = PHOTO_SLOTS.filter((s) => !photos[s.key]?.path);
      if (missing.length) return `Add all ${PHOTO_SLOTS.length} photos. Still missing: ${missing.map((s) => s.label.toLowerCase()).join(", ")}.`;
    }
    if (step === 1) {
      if (!d.title.trim()) return "Add the title.";
      if (!d.author.trim()) return "Add the author.";
      if (!d.category) return "Choose a category.";
      if (d.isbn && !/^[0-9Xx-]{10,17}$/.test(d.isbn.trim())) return "That ISBN doesn't look right.";
    }
    if (step === 2) {
      if (report.pages_complete === false) return "Books with missing pages can't be listed.";
      if (!checklistComplete(report)) return "Answer every question and confirm the checklist is accurate.";
    }
    if (step === 3) {
      const n = pricingToNumbers(p);
      if (!(n.originalPrice! >= 10)) return "Enter the cover price (MRP) printed on the book.";
      if (p.mode !== "rent" && !(n.price! > 0)) return "Set a selling price.";
      if (p.mode !== "rent" && n.price! > n.originalPrice!) return "A used copy can't cost more than its cover price.";
      if (p.mode !== "buy" && (!(n.rentalFee! > 0) || !(n.rentalDays! >= 3) || n.deposit === null)) return "Fill in the rental fee, duration (3+ days) and deposit.";
    }
    return null;
  };

  const next = () => {
    const e = stepError();
    setError(e);
    if (!e) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const submit = () =>
    start(async () => {
      setError(null);
      const res = await submitListing({ ...d, ...pricingToNumbers(p), condition, conditionNotes: notes, conditionReport: report as ConditionReport, photos: ready });
      if (!res.ok) return setError(res.error);
      router.push(`/sell/listings?submitted=${res.data}`);
    });

  const groups = [...new Set(categories.map((c) => c.group))];
  const n = pricingToNumbers(p);

  return (
    <div className="grid gap-12 lg:grid-cols-[220px_1fr]">
      <ol className="flex gap-2 overflow-x-auto lg:flex-col lg:gap-1">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => i < step && setStep(i)}
              className={clsx(
                "flex w-full items-center gap-3 whitespace-nowrap rounded-full py-2 pl-2 pr-4 text-sm transition",
                i === step ? "bg-white font-medium shadow-[var(--shadow-soft)]" : i < step ? "text-ink hover:bg-white/60" : "text-mute",
              )}
            >
              <span className={clsx("grid h-6 w-6 place-items-center rounded-full text-xs", i < step ? "bg-moss text-paper" : i === step ? "bg-ink text-paper" : "bg-line")}>
                {i < step ? "✓" : i + 1}
              </span>
              {s}
            </button>
          </li>
        ))}
      </ol>

      <div ref={panel} className="card p-6 md:p-10">
        {step === 0 && (
          <section>
            <h2 className="display text-3xl">Show us the book.</h2>
            <p className="mt-2 text-ink-soft">
              Ten photos, one for each spot below. Good light, the whole book in frame. These are what Book Bee checks before anything goes live, and only
              you and our team can see them until it&rsquo;s approved.
            </p>
            <p className="mt-3 text-sm text-mute">
              {ready.length} of {PHOTO_SLOTS.length} added
            </p>
            <div className="mt-6">
              <PhotoSlots value={photos} onChange={setPhotos} />
            </div>
          </section>
        )}
        {step === 1 && (
          <section>
            <h2 className="display text-3xl">What is it?</h2>
            <div className="mt-8 rounded-2xl border border-dashed border-honey/70 bg-butter/30 p-4">
              <span className="label">Fastest way: look it up by ISBN</span>
              <p className="-mt-1 mb-3 text-xs text-mute">The 10 or 13 digit number on the back cover, near the barcode.</p>
              <div className="flex gap-2">
                <input
                  className="field flex-1"
                  value={d.isbn}
                  onChange={(e) => setD({ ...d, isbn: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), lookup())}
                  placeholder="978…"
                  inputMode="numeric"
                  aria-label="ISBN"
                />
                <Button type="button" variant="secondary" className="shrink-0" disabled={looking || d.isbn.replace(/[^0-9Xx]/g, "").length < 10} onClick={lookup}>
                  {looking ? "Looking…" : "Look up"}
                </Button>
              </div>
              {found && (
                <div className="mt-4 flex items-center gap-4">
                  <div className="w-14 shrink-0">
                    <Cover id={d.isbn} title={found.title} author={found.author} isbn={d.isbn} size="sm" />
                  </div>
                  <p className="text-sm">
                    <span className="font-medium">{found.title}</span>
                    <span className="block text-mute">
                      {found.author}
                      {found.publishYear ? ` · ${found.publishYear}` : ""}
                      {found.pages ? ` · ${found.pages} pages` : ""}
                    </span>
                    <span className="block text-xs text-moss">Filled in below. Check it matches your copy.</span>
                  </p>
                </div>
              )}
            </div>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="label">Title</span>
                <input className="field" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="The Midnight Library" />
              </label>
              <label>
                <span className="label">Author</span>
                <input className="field" value={d.author} onChange={(e) => setD({ ...d, author: e.target.value })} placeholder="Matt Haig" />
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
                <span className="label">A line or two for readers (optional)</span>
                <textarea className="field min-h-28" maxLength={600} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} placeholder="Edition, why you loved it, who it's for…" />
              </label>
            </div>
          </section>
        )}

        {step === 2 && (
          <section>
            <h2 className="display text-3xl">How has it been treated?</h2>
            <p className="mt-2 text-ink-soft">Be exact. Book Bee checks the physical copy against this before it&rsquo;s listed, and readers see the verified result.</p>
            <div className="mt-8">
              <ConditionChecklist value={report} onChange={setReport} />
            </div>
            <div className="mt-8">
              <span className="label">Overall, out of 10</span>
              <ConditionPicker value={condition} onChange={setCondition} />
            </div>
            <label className="mt-8 block">
              <span className="label">Anything a reader should know?</span>
              <textarea className="field min-h-24" maxLength={400} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Highlighting in chapter 2, small tear on back cover…" />
            </label>
          </section>
        )}

        {step === 3 && (
          <section>
            <h2 className="display text-3xl">Set your terms.</h2>
            <p className="mt-2 text-ink-soft">
              Start from the price guide: it reads the cover price, your condition rating and how much readers want this book right now. You can still set
              your own numbers; verification checks they&rsquo;re fair.
            </p>
            <div className="mt-8">
              <PricingFields
                v={p}
                set={(patch) => setP({ ...p, ...patch })}
                commission={commission}
                rentalCommission={rentalCommission}
                condition={condition}
                signals={signals}
              />
            </div>
          </section>
        )}

        {step === 4 && (
          <section>
            <h2 className="display text-3xl">Ready for verification.</h2>
            <div className="mt-8 grid gap-8 sm:grid-cols-[140px_1fr]">
              <Cover id={d.title + d.author} title={d.title} author={d.author} photo={cover} />
              <dl className="grid content-start gap-3 text-sm">
                <Row k="Title" v={d.title} />
                <Row k="Author" v={d.author} />
                <Row k="Category" v={categories.find((c) => c.slug === d.category)?.name ?? ""} />
                <Row k="Your condition" v={`${condition}/10`} />
                <Row k="Photos" v={`${ready.length} of ${PHOTO_SLOTS.length}`} />
                <Row k="Pages" v={report.pages_complete ? "All present" : "Not confirmed"} />
                {n.originalPrice !== null && <Row k="Cover price" v={inr(n.originalPrice)} />}
                {n.price !== null && <Row k="Selling price" v={inr(n.price)} />}
                {n.rentalFee !== null && <Row k="Rental" v={`${inr(n.rentalFee)} for ${n.rentalDays} days`} />}
                {n.deposit !== null && <Row k="Refundable deposit" v={inr(n.deposit)} />}
              </dl>
            </div>
            <div className="mt-8 rounded-2xl bg-butter/50 p-5 text-sm leading-relaxed">
              <p className="font-medium">What happens next</p>
              <p className="mt-1 text-ink-soft">
                Your listing goes into Book Bee&rsquo;s verification queue. It isn&rsquo;t public yet. We&rsquo;ll arrange a pickup, inspect the copy, and either
                publish it or tell you what to change.
              </p>
            </div>
          </section>
        )}

        {error && <p className="mt-6 rounded-xl bg-rust/10 px-4 py-3 text-sm text-rust">{error}</p>}

        <div className="mt-10 flex items-center justify-between border-t border-line pt-6">
          <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
            Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button type="button" onClick={next}>
              Continue
            </Button>
          ) : (
            <Button type="button" variant="honey" onClick={submit} disabled={pending}>
              {pending ? "Submitting…" : "Submit for verification"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line pb-2">
      <dt className="text-ink-soft">{k}</dt>
      <dd className="text-right font-medium">{v}</dd>
    </div>
  );
}

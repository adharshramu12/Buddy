"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { getBrowserClient } from "@/lib/supabase/client";
import { PHOTO_BUCKET } from "@/lib/supabase/env";
import { lookupIsbn, submitListing, type IsbnInfo } from "@/app/actions";
import { toast } from "sonner";
import type { Category } from "@/lib/types";
import { inr } from "@/lib/pricing";
import { Cover } from "../Cover";
import { Button } from "../ui";
import { CameraIcon, CloseIcon } from "../Icons";
import { ConditionPicker, PricingFields, pricingToNumbers, type PricingValue } from "./fields";

gsap.registerPlugin(useGSAP);

const STEPS = ["Photos", "Details", "Condition", "Pricing", "Review"];
const MAX_PHOTOS = 6;
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

interface Photo {
  key: string;
  preview: string;
  url: string | null;
  error?: string;
}

export function SellWizard({ categories, commission, rentalCommission }: { categories: Category[]; commission: number; rentalCommission?: number }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [photos, setPhotos] = useState<Photo[]>([]);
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
  const [p, setP] = useState<PricingValue>({ mode: "both", price: "", rentalFee: "", rentalDays: "14", deposit: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const panel = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    gsap.fromTo(panel.current, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.6, ease: "expo.out" });
  }, [step]);

  const upload = async (files: FileList | null) => {
    if (!files) return;
    const supabase = getBrowserClient();
    if (!supabase) return setError("Connect Supabase to upload photos.");
    const { data } = await supabase.auth.getUser();
    if (!data.user) return setError("Please sign in again.");
    const room = MAX_PHOTOS - photos.length;
    for (const file of Array.from(files).slice(0, room)) {
      const key = crypto.randomUUID();
      const preview = URL.createObjectURL(file);
      if (!TYPES.includes(file.type) || file.size > MAX_BYTES) {
        setPhotos((ps) => [...ps, { key, preview, url: null, error: "JPG, PNG or WebP under 5 MB" }]);
        continue;
      }
      setPhotos((ps) => [...ps, { key, preview, url: null }]);
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const path = `${data.user.id}/${key}.${ext}`;
      const { error: e } = await supabase.storage.from(PHOTO_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      const url = e ? null : supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
      setPhotos((ps) => ps.map((x) => (x.key === key ? { ...x, url, error: e ? "Upload failed. Remove and try again." : undefined } : x)));
    }
  };

  const ready = photos.filter((x) => x.url);
  const uploading = photos.some((x) => !x.url && !x.error);

  const stepError = (): string | null => {
    if (step === 0) return ready.length ? (uploading ? "Wait for photos to finish uploading." : null) : "Add at least one clear photo of the book.";
    if (step === 1) {
      if (!d.title.trim()) return "Add the title.";
      if (!d.author.trim()) return "Add the author.";
      if (!d.category) return "Choose a category.";
      if (d.isbn && !/^[0-9Xx-]{10,17}$/.test(d.isbn.trim())) return "That ISBN doesn't look right.";
    }
    if (step === 3) {
      const n = pricingToNumbers(p);
      if (p.mode !== "rent" && !(n.price! > 0)) return "Set a selling price.";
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
      const res = await submitListing({ ...d, ...pricingToNumbers(p), condition, conditionNotes: notes, photos: ready.map((x) => x.url!) } as Parameters<typeof submitListing>[0]);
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
            <p className="mt-2 text-ink-soft">Front cover, spine, back and any marks or damage. Honest photos get verified faster.</p>
            <div className="mt-8 grid grid-cols-3 gap-3 sm:grid-cols-4">
              {photos.map((ph) => (
                <div key={ph.key} className="relative aspect-square overflow-hidden rounded-2xl bg-cream">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ph.preview} alt="" className={clsx("h-full w-full object-cover", !ph.url && "opacity-50")} />
                  {!ph.url && !ph.error && <span className="absolute inset-x-3 bottom-3 h-1 overflow-hidden rounded-full bg-white/60"><span className="block h-full w-1/2 animate-pulse bg-honey" /></span>}
                  {ph.error && <span className="absolute inset-x-2 bottom-2 rounded-lg bg-rust/90 px-2 py-1 text-[0.65rem] text-paper">{ph.error}</span>}
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => setPhotos((ps) => ps.filter((x) => x.key !== ph.key))}
                    className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-white/90"
                  >
                    <CloseIcon width={14} height={14} />
                  </button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <label className="dashed grid aspect-square cursor-pointer place-items-center rounded-2xl text-center text-sm text-ink-soft transition hover:bg-cream/50">
                  <span>
                    <CameraIcon className="mx-auto mb-2" />
                    Add photos
                  </span>
                  <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => upload(e.target.files)} />
                </label>
              )}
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
            <p className="mt-2 text-ink-soft">Your rating out of 10. Book Bee checks the physical copy and sets the final verified score.</p>
            <div className="mt-8">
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
            <p className="mt-2 text-ink-soft">We&rsquo;ll flag the price during verification if it seems unfair to readers.</p>
            <div className="mt-8">
              <PricingFields v={p} set={(patch) => setP({ ...p, ...patch })} commission={commission} rentalCommission={rentalCommission} />
            </div>
          </section>
        )}

        {step === 4 && (
          <section>
            <h2 className="display text-3xl">Ready for verification.</h2>
            <div className="mt-8 grid gap-8 sm:grid-cols-[140px_1fr]">
              <Cover id={d.title + d.author} title={d.title} author={d.author} photo={ready[0]?.url} />
              <dl className="grid content-start gap-3 text-sm">
                <Row k="Title" v={d.title} />
                <Row k="Author" v={d.author} />
                <Row k="Category" v={categories.find((c) => c.slug === d.category)?.name ?? ""} />
                <Row k="Your condition" v={`${condition}/10`} />
                <Row k="Photos" v={String(ready.length)} />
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

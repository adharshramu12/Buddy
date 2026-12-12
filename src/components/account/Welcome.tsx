"use client";

import { useRouter } from "next/navigation";
import { safeNext as safeNextPath } from "@/lib/safe-next";
import { useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { completeOnboarding } from "@/app/actions";
import type { Category } from "@/lib/types";
import { BeeIllustration } from "../Logo";
import { Button } from "../ui";

gsap.registerPlugin(useGSAP);

const AREAS = ["Benz Circle", "Gunadala", "Moghalrajpuram", "Patamata", "Labbipet", "Governorpet", "Auto Nagar", "Poranki", "Kanuru", "Bhavanipuram", "Ajit Singh Nagar", "Tadepalli", "Other"];

export function Welcome({ next, name: initialName, categories }: { next: string; name: string; categories: Category[] }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [area, setArea] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const panel = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    gsap.fromTo(panel.current, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.7, ease: "expo.out" });
  }, [step]);

  const safe = safeNextPath(next, "/explore");
  const safeNext = safe.startsWith("/welcome") ? "/explore" : safe;
  const toggle = (slug: string) => setInterests((xs) => (xs.includes(slug) ? xs.filter((x) => x !== slug) : [...xs, slug]));

  const finish = (skip = false) =>
    start(async () => {
      setError(null);
      const r = await completeOnboarding({ name, phone, area, interests, skip });
      if (!r.ok) return setError(r.error);
      router.replace(safeNext);
      router.refresh();
    });

  const groups = [...new Set(categories.map((c) => c.group))];

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8 flex items-center gap-4">
        <BeeIllustration className="w-16 -rotate-12 text-ink/80" />
        <div className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <span key={i} className={clsx("h-1.5 rounded-full transition-all duration-500", i <= step ? "w-8 bg-honey" : "w-4 bg-line")} />
          ))}
        </div>
      </div>

      <div ref={panel}>
        {step === 0 && (
          <section>
            <h1 className="display text-[clamp(2.6rem,7vw,4.4rem)]">Welcome to the hive.</h1>
            <p className="mt-4 max-w-md text-[1.05rem] leading-relaxed text-ink-soft">Here&rsquo;s how Book Bee works, in thirty seconds.</p>
            <ol className="mt-10 grid gap-3 sm:grid-cols-3">
              {[
                ["Buy", "Pre-loved books, condition checked by our team. Yours to keep.", "bg-butter/70"],
                ["Rent", "Pay a small fee for set days. The deposit comes back after you return it.", "bg-mint"],
                ["Sell", "List your books. We collect, verify, deliver, and pay you.", "bg-cream"],
              ].map(([t, d, bg]) => (
                <li key={t} className={clsx("rounded-2xl border border-dashed border-honey/70 p-5", bg)}>
                  <p className="display text-3xl">{t}</p>
                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">{d}</p>
                </li>
              ))}
            </ol>
            <p className="mt-6 text-sm text-mute">Book Bee handles every pickup and delivery. You never have to meet a stranger.</p>
            <div className="mt-10 flex gap-3">
              <Button onClick={() => setStep(1)}>Let&rsquo;s set you up</Button>
              <Button variant="ghost" onClick={() => finish(true)} disabled={pending}>
                Skip for now
              </Button>
            </div>
          </section>
        )}

        {step === 1 && (
          <section>
            <h1 className="display text-5xl">A little about you.</h1>
            <p className="mt-3 text-ink-soft">So our delivery team knows where to find you.</p>
            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="label">Your name</span>
                <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </label>
              <label>
                <span className="label">Mobile (optional)</span>
                <input className="field" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="98xxxxxxxx" />
                <span className="mt-1 block text-xs text-mute">Only used by the courier for your deliveries.</span>
              </label>
              <div>
                <span className="label">Your area in Vijayawada</span>
                <select className="field" value={area} onChange={(e) => setArea(e.target.value)}>
                  <option value="">Choose…</option>
                  {AREAS.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </div>
            </div>
            {error && <p className="mt-5 rounded-xl bg-rust/10 px-3 py-2.5 text-sm text-rust">{error}</p>}
            <div className="mt-10 flex gap-3">
              <Button
                onClick={() => {
                  if (!name.trim()) return setError("What should we call you?");
                  setError(null);
                  setStep(2);
                }}
              >
                Continue
              </Button>
              <Button variant="ghost" onClick={() => setStep(0)}>
                Back
              </Button>
            </div>
          </section>
        )}

        {step === 2 && (
          <section>
            <h1 className="display text-5xl">What do you love reading?</h1>
            <p className="mt-3 text-ink-soft">Pick a few. We&rsquo;ll put them first on your home page.</p>
            <div className="mt-8 space-y-6">
              {groups.map((g) => (
                <div key={g}>
                  <p className="eyebrow mb-3">{g}</p>
                  <div className="flex flex-wrap gap-2">
                    {categories
                      .filter((c) => c.group === g)
                      .map((c) => {
                        const on = interests.includes(c.slug);
                        return (
                          <button
                            key={c.slug}
                            type="button"
                            aria-pressed={on}
                            onClick={() => toggle(c.slug)}
                            className={clsx(
                              "h-10 rounded-full border px-4 text-sm transition",
                              on ? "border-honey bg-honey font-medium text-ink" : "border-line bg-white text-ink-soft hover:border-ink/30",
                            )}
                          >
                            {on && "✓ "}
                            {c.name}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>
            {error && <p className="mt-5 rounded-xl bg-rust/10 px-3 py-2.5 text-sm text-rust">{error}</p>}
            <div className="mt-10 flex flex-wrap gap-3">
              <Button onClick={() => finish()} disabled={pending}>
                {pending ? "Saving…" : interests.length ? `Show me ${interests.length} shelves` : "Finish"}
              </Button>
              <Button variant="ghost" onClick={() => setStep(1)}>
                Back
              </Button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

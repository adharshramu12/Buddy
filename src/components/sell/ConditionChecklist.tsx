"use client";

import clsx from "clsx";
import type { ConditionReport } from "@/lib/validation";

export type ChecklistValue = { [K in keyof ConditionReport]?: ConditionReport[K] | boolean | string };

type Choice = { value: string | boolean; label: string };
const QUESTIONS: { key: keyof ConditionReport; q: string; choices: Choice[] }[] = [
  { key: "pages_complete", q: "Are all the pages there?", choices: [{ value: true, label: "Yes, every page" }, { value: false, label: "Some are missing" }] },
  { key: "torn_pages", q: "Any torn pages?", choices: [{ value: "none", label: "None" }, { value: "few", label: "1–3 small tears" }, { value: "many", label: "More than that" }] },
  { key: "writing", q: "Writing or highlighting?", choices: [{ value: "none", label: "None" }, { value: "some", label: "A few pages" }, { value: "heavy", label: "Lots" }] },
  { key: "binding", q: "How's the binding?", choices: [{ value: "tight", label: "Tight" }, { value: "loose", label: "A bit loose" }, { value: "broken", label: "Pages falling out" }] },
  { key: "cover", q: "The cover?", choices: [{ value: "clean", label: "Clean" }, { value: "worn", label: "Worn edges" }, { value: "damaged", label: "Torn or creased" }] },
  { key: "water_damage", q: "Any water damage?", choices: [{ value: false, label: "No" }, { value: true, label: "Yes" }] },
  { key: "stains_or_smell", q: "Stains, mould or smell?", choices: [{ value: false, label: "No" }, { value: true, label: "Yes" }] },
];

export const checklistComplete = (v: ChecklistValue) => QUESTIONS.every((q) => v[q.key] !== undefined) && v.honesty_confirmed === true;

/** What the seller declares. Book Bee compares it with the photos and the physical copy. */
export function ConditionChecklist({ value, onChange, seller = true }: { value: ChecklistValue; onChange: (v: ChecklistValue) => void; seller?: boolean }) {
  return (
    <div className="space-y-5">
      {QUESTIONS.map((q) => (
        <fieldset key={q.key}>
          <legend className="mb-2 text-sm font-medium">{q.q}</legend>
          <div className="flex flex-wrap gap-2">
            {q.choices.map((c) => {
              const on = value[q.key] === c.value;
              return (
                <button
                  key={String(c.value)}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange({ ...value, [q.key]: c.value })}
                  className={clsx("min-h-10 rounded-full border px-4 text-sm transition", on ? "border-ink bg-ink text-paper" : "border-line bg-white hover:border-ink/40")}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          {q.key === "pages_complete" && value.pages_complete === false && (
            <p className="mt-2 rounded-xl bg-rust/10 px-3 py-2 text-sm text-rust">Books with missing pages can&rsquo;t be listed on Book Bee. Readers expect the whole story.</p>
          )}
        </fieldset>
      ))}
      <label className="flex items-start gap-3 rounded-2xl bg-butter/50 p-4 text-sm leading-relaxed">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 shrink-0 accent-[#4e7b47]"
          checked={value.honesty_confirmed === true}
          onChange={(e) => onChange({ ...value, honesty_confirmed: e.target.checked })}
        />
        <span>
          {seller
            ? "I confirm this checklist and my photos honestly show the book. If Book Bee's inspection finds it doesn't match, the listing is rejected and the book is returned to me."
            : "Checked in hand by Book Bee staff."}
        </span>
      </label>
    </div>
  );
}

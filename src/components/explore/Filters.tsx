"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import clsx from "clsx";
import type { Category } from "@/lib/types";
import { SearchIcon } from "../Icons";

const MODES = [
  ["", "All"],
  ["buy", "Buy"],
  ["rent", "Rent"],
] as const;

export function Filters({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    start(() => router.replace(`${path}?${next.toString()}`, { scroll: false }));
  };

  const groups = [...new Set(categories.map((c) => c.group))];
  const group = sp.get("group") ?? "";
  const subcats = categories.filter((c) => !group || c.group === group);

  return (
    <div className={clsx("space-y-5 transition-opacity", pending && "opacity-60")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          set({ q: new FormData(e.currentTarget).get("q")?.toString().trim() || null });
        }}
        className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-[var(--shadow-soft)]"
      >
        <SearchIcon className="shrink-0 text-mute" />
        <input
          key={sp.get("q") ?? ""}
          name="q"
          defaultValue={sp.get("q") ?? ""}
          placeholder="Search by title, author, ISBN, subject or seller"
          className="w-full bg-transparent text-[0.95rem] outline-none placeholder:text-mute"
        />
        <button className="shrink-0 rounded-full bg-ink px-4 py-1.5 text-xs font-medium text-paper">Search</button>
      </form>

      {/* Phones: one swipeable row of chips. Larger screens: wrap. */}
      <div className="-mx-5 flex watch:mx-0 watch:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden snap-x items-center gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&>*]:shrink-0 [&>*]:snap-start">
        <div className="flex rounded-full bg-cream p-1">
          {MODES.map(([v, label]) => (
            <button
              key={label}
              onClick={() => set({ mode: v || null })}
              className={clsx(
                "h-8 rounded-full px-4 text-[0.82rem] font-medium transition",
                (sp.get("mode") ?? "") === v ? "bg-white shadow-[var(--shadow-soft)]" : "text-ink-soft hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <span className="mx-1 h-5 w-px bg-line" />

        {["", ...groups].map((g) => (
          <button
            key={g || "all"}
            onClick={() => set({ group: g || null, category: null })}
            className={clsx(
              "h-9 rounded-full border px-4 text-[0.82rem] transition",
              group === g ? "border-ink bg-ink text-paper" : "border-line bg-white text-ink-soft hover:border-ink/30",
            )}
          >
            {g || "Every shelf"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Select label="Subcategory" value={sp.get("category") ?? ""} onChange={(v) => set({ category: v || null })}>
          <option value="">All</option>
          {subcats.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select label="Condition" value={sp.get("condition") ?? ""} onChange={(v) => set({ condition: v || null })}>
          <option value="">Any</option>
          <option value="9">9+ Like new</option>
          <option value="7">7+ Very good</option>
          <option value="5">5+ Good</option>
        </Select>
        <Select label="Max price" value={sp.get("max") ?? ""} onChange={(v) => set({ max: v || null })}>
          <option value="">Any</option>
          {[100, 200, 300, 500].map((n) => (
            <option key={n} value={n}>
              Under ₹{n}
            </option>
          ))}
        </Select>
        <Select label="Sort" value={sp.get("sort") ?? "new"} onChange={(v) => set({ sort: v === "new" ? null : v })}>
          <option value="new">Newest</option>
          <option value="price-asc">Price: low to high</option>
          <option value="price-desc">Price: high to low</option>
          <option value="condition">Best condition</option>
        </Select>
      </div>
    </div>
  );
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="field h-11 appearance-none py-0">
        {children}
      </select>
    </label>
  );
}

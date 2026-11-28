import Link from "next/link";
import clsx from "clsx";
import type { ComponentProps, ReactNode } from "react";
import type { ListingStatus } from "@/lib/types";

type Variant = "primary" | "secondary" | "ghost" | "honey" | "dark";

// Mood board: soft honey pill for the main action, white outlined pill for the second.
const variants: Record<Variant, string> = {
  primary: "bg-honey text-ink shadow-[0_1px_0_rgba(255,255,255,.6)_inset,0_6px_16px_-8px_rgba(200,154,31,.7)] hover:bg-[#f5d264]",
  honey: "bg-honey text-ink shadow-[0_1px_0_rgba(255,255,255,.6)_inset,0_6px_16px_-8px_rgba(200,154,31,.7)] hover:bg-[#f5d264]",
  dark: "bg-ink text-paper hover:bg-ink/85",
  secondary: "bg-white text-ink border border-honey/60 hover:border-honey-deep",
  ghost: "text-ink hover:bg-ink/5",
};

const sizing = "inline-flex items-center justify-center gap-2 rounded-full px-5 h-11 text-[0.9rem] font-medium transition-[background,border-color,transform] duration-300 active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none";

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={clsx(sizing, variants[variant], className)} {...p} />;
}

export function ButtonLink({ variant = "primary", className, ...p }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={clsx(sizing, variants[variant], className)} {...p} />;
}

/** 1–10 verified condition, shown as ten small bars. */
export function ConditionMeter({ value, label = "Verified condition", compact }: { value: number | null; label?: string; compact?: boolean }) {
  const v = value ?? 0;
  const word = v >= 9 ? "Like new" : v >= 7 ? "Very good" : v >= 5 ? "Good" : v > 0 ? "Well read" : "Awaiting check";
  return (
    <div className={clsx(compact ? "flex items-center gap-2" : "space-y-2")}>
      {!compact && (
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-ink-soft">{label}</span>
          <span className="font-medium">
            {value ? `${value}/10` : "—"} <span className="text-mute">· {word}</span>
          </span>
        </div>
      )}
      <div className="flex gap-[3px]" aria-label={`${label}: ${value ?? "not yet"} out of 10`}>
        {Array.from({ length: 10 }, (_, i) => (
          <span
            key={i}
            className={clsx("h-1.5 rounded-full", compact ? "w-2" : "flex-1", i < v ? (v >= 7 ? "bg-moss" : v >= 5 ? "bg-honey" : "bg-rust") : "bg-line")}
          />
        ))}
      </div>
      {compact && <span className="text-xs text-ink-soft">{value ? `${value}/10` : "—"}</span>}
    </div>
  );
}

const STATUS: Record<ListingStatus, [string, string]> = {
  draft: ["Draft", "bg-line text-ink-soft"],
  submitted: ["Submitted", "bg-butter text-ink"],
  pending_verification: ["Being verified", "bg-butter text-ink"],
  approved: ["Approved", "bg-mint text-moss"],
  rejected: ["Needs changes", "bg-rust/15 text-rust"],
  available: ["✓ Live", "bg-mint text-moss"],
  reserved: ["Reserved", "bg-cream text-ink-soft"],
  sold: ["Sold", "bg-ink text-paper"],
  rented: ["Out on rent", "bg-cream text-ink-soft"],
  unavailable: ["Unavailable", "bg-line text-mute"],
};

export function StatusPill({ status }: { status: ListingStatus }) {
  const [label, cls] = STATUS[status];
  return <span className={clsx("inline-flex h-6 items-center rounded-full px-2.5 text-[0.72rem] font-medium", cls)}>{label}</span>;
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={clsx("inline-flex h-6 items-center rounded-full px-2.5 text-[0.72rem] font-medium", className)}>{children}</span>;
}

export function SupabaseNotice({ what }: { what: string }) {
  return (
    <div className="panel bg-butter/40 p-8 text-center">
      <p className="display text-2xl">Almost there.</p>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft">
        {what} needs the Book Bee database. Add <code className="rounded bg-white px-1.5 py-0.5 text-xs">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code className="rounded bg-white px-1.5 py-0.5 text-xs">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to <code className="text-xs">.env.local</code>, run the
        migration in <code className="text-xs">supabase/</code>, then restart the dev server.
      </p>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="shell pb-10 pt-32 md:pt-40">
      {eyebrow && <p className="eyebrow mb-4">{eyebrow}</p>}
      <h1 className="display text-[clamp(2.6rem,6vw,4.75rem)]">{title}</h1>
      {children && <div className="mt-5 max-w-xl text-[1.05rem] leading-relaxed text-ink-soft">{children}</div>}
    </div>
  );
}

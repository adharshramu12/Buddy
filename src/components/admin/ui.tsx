import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";

export function AdminHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="display text-4xl md:text-5xl">{title}</h1>
        {sub && <p className="mt-2 text-sm text-ink-soft">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Stat({ label, value, hint, tone = "plain", href }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "plain" | "honey" | "mint" | "alert"; href?: string }) {
  const body = (
    <div
      className={clsx(
        "h-full rounded-2xl border p-5 transition",
        tone === "plain" && "border-line bg-[#fffef9]",
        tone === "honey" && "border-honey/60 bg-butter/70",
        tone === "mint" && "border-sage/40 bg-mint",
        tone === "alert" && "border-rust/40 bg-rust/10",
        href && "hover:shadow-[var(--shadow-soft)]",
      )}
    >
      <p className="text-xs font-medium tracking-wide text-ink-soft uppercase">{label}</p>
      <p className="mt-2 font-serif text-3xl font-medium tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-mute">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Panel({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("rounded-2xl border border-line bg-[#fffef9]", className)}>
      <div className="flex items-center justify-between border-b border-dashed border-line px-5 py-3.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Tabs({ items, current }: { items: { href: string; label: string; count?: number; value: string }[]; current: string }) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto rounded-full bg-cream p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {items.map((t) => (
        <Link
          key={t.value}
          href={t.href}
          className={clsx(
            "flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-sm transition",
            current === t.value ? "bg-white font-medium shadow-[var(--shadow-soft)]" : "text-ink-soft hover:text-ink",
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="text-xs text-mute">{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-honey/70 bg-butter/30 px-6 py-14 text-center text-sm text-ink-soft">{children}</div>;
}

export const th = "px-4 py-3 text-left text-xs font-medium tracking-wide text-ink-soft uppercase";
export const td = "px-4 py-3.5 align-top";

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-[#fffef9]">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="border-b border-line bg-cream/50">
          <tr>
            {head.map((h) => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

const TONE: Record<string, string> = {
  pending_payment: "bg-line text-ink-soft",
  confirmed: "bg-butter text-ink",
  packed: "bg-butter text-ink",
  out_for_delivery: "bg-honey text-ink",
  delivered: "bg-mint text-moss",
  cancelled: "bg-line text-mute",
  awaiting_delivery: "bg-butter text-ink",
  active: "bg-mint text-moss",
  overdue: "bg-rust text-paper",
  return_requested: "bg-honey text-ink",
  return_in_transit: "bg-honey text-ink",
  inspecting: "bg-butter text-ink",
  completed: "bg-line text-ink-soft",
  held: "bg-butter text-ink",
  refunded: "bg-mint text-moss",
  partially_refunded: "bg-blush text-ink",
  forfeited: "bg-rust/20 text-rust",
};

export function Badge({ status, children }: { status: string; children?: ReactNode }) {
  return (
    <span className={clsx("inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[0.7rem] font-medium", TONE[status] ?? "bg-line text-ink-soft")}>
      {children ?? status.replaceAll("_", " ")}
    </span>
  );
}

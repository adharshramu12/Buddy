"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

const ITEMS = [
  { href: "/admin", label: "Overview", key: null },
  { href: "/admin/analytics", label: "Analytics", key: null },
  { href: "/admin/support", label: "Support", key: "support" },
  { href: "/admin/verification", label: "Verification", key: "verification" },
  { href: "/admin/orders", label: "Orders", key: "orders" },
  { href: "/admin/rentals", label: "Rentals & returns", key: "rentals" },
  { href: "/admin/payouts", label: "Payouts", key: "payouts" },
  { href: "/admin/reports", label: "Reports", key: "reports" },
  { href: "/admin/listings", label: "Listings", key: null },
  { href: "/admin/stock", label: "Add stock", key: null },
  { href: "/admin/users", label: "Users", key: null },
  { href: "/admin/activity", label: "Activity log", key: null },
  { href: "/admin/ai-keys", label: "AI keys", key: "ai" },
  { href: "/admin/settings", label: "Settings", key: null },
] as const;

export function AdminNav({ counts, isAdmin }: { counts: Record<"verification" | "orders" | "rentals" | "payouts" | "reports" | "support" | "ai", number>; isAdmin: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin">
      <ul className="flex gap-1 overflow-x-auto px-3 pb-3 [scrollbar-width:none] lg:flex-col lg:px-3 lg:pb-0 [&::-webkit-scrollbar]:hidden">
        {ITEMS.filter((it) => isAdmin || it.href !== "/admin/ai-keys").map((it) => {
          const active = it.href === "/admin" ? path === "/admin" : path.startsWith(it.href);
          const n = it.key ? counts[it.key] : 0;
          return (
            <li key={it.href} className="shrink-0">
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex h-10 items-center justify-between gap-3 rounded-xl px-3 text-sm transition-colors",
                  active ? "bg-honey/90 font-medium text-ink" : "text-ink-soft hover:bg-butter/60 hover:text-ink",
                )}
              >
                {it.label}
                {n > 0 && (
                  <span className={clsx("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[0.65rem] font-semibold", active ? "bg-ink text-paper" : "bg-rust text-paper")}>
                    {n}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

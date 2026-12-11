import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/admin";
import { keysNeedingAttention, type KeyState } from "@/lib/ai/key-status";
import { LogoMark } from "@/components/Logo";
import { AdminNav } from "@/components/admin/AdminNav";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Book Bee Admin" }, robots: { index: false } };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const { supabase, profile } = await requireStaff();

  const isAdmin = profile.role === "admin";
  const [pending, orders, returns, overdue, payouts, reports, support, aiKeys] = await Promise.all([
    supabase.from("listings").select("id", { count: "exact", head: true }).eq("status", "pending_verification"),
    supabase.from("orders").select("id", { count: "exact", head: true }).in("status", ["confirmed", "packed", "out_for_delivery"]),
    supabase.from("rentals").select("id", { count: "exact", head: true }).in("status", ["return_requested", "return_in_transit", "inspecting"]),
    supabase.from("rentals").select("id", { count: "exact", head: true }).eq("status", "overdue"),
    supabase.from("order_items").select("id", { count: "exact", head: true }).eq("payout_status", "payable"),
    supabase.from("listing_reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("support_tickets").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress"]),
    // Keys that need a person: rejected, or every key used up. Admin-only table.
    isAdmin ? supabase.from("ai_keys").select("id, status, enabled, limited_until") : Promise.resolve({ data: null }),
  ]);
  const aiAttention = keysNeedingAttention((aiKeys.data ?? []) as KeyState[]);

  const counts = {
    verification: pending.count ?? 0,
    orders: orders.count ?? 0,
    rentals: (returns.count ?? 0) + (overdue.count ?? 0),
    payouts: payouts.error ? 0 : (payouts.count ?? 0),
    reports: reports.error ? 0 : (reports.count ?? 0),
    support: support.error ? 0 : (support.count ?? 0),
    ai: aiAttention,
  };

  return (
    <div className="min-h-dvh bg-[#fbf7ea] lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="border-b border-line bg-paper lg:sticky lg:top-0 lg:h-dvh lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-5 pb-3 pt-[calc(1rem+env(safe-area-inset-top))] lg:block lg:pb-6 lg:pt-6">
          <Link href="/admin" className="flex items-center gap-2">
            <LogoMark />
            <span>
              <span className="block font-serif text-lg font-semibold leading-none">Book Bee</span>
              <span className="text-[0.65rem] tracking-[0.18em] text-mute uppercase">Operations</span>
            </span>
          </Link>
          <Link href="/" className="text-xs text-ink-soft underline underline-offset-4 lg:hidden">
            View site
          </Link>
        </div>
        <AdminNav counts={counts} isAdmin={isAdmin} />
        <div className="hidden px-5 pb-6 lg:absolute lg:bottom-0 lg:block">
          <p className="text-sm font-medium">{profile.display_name ?? "Staff"}</p>
          <p className="text-xs capitalize text-mute">{profile.role}</p>
          <Link href="/" className="mt-3 inline-block text-xs text-ink-soft underline underline-offset-4">
            ← Back to the shop
          </Link>
        </div>
      </aside>
      <div className="min-w-0 px-4 pb-24 pt-6 sm:px-8 lg:pt-10">{children}</div>
    </div>
  );
}

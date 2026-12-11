import { getSessionUser } from "@/lib/supabase/server";
import { log } from "@/lib/log";

/**
 * Staff-only CSV of orders for a period, for accounting and reconciliation.
 * Row-level security still applies: only staff can read every order.
 * Customer phone numbers and addresses are deliberately left out.
 */

const DAYS: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90, "12m": 365 };

function cell(v: unknown) {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formulas (CSV injection) and quote everything.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const { supabase, user } = await getSessionUser();
  if (!supabase || !user) return new Response("Not found", { status: 404 });
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin" && me?.role !== "verifier") return new Response("Not found", { status: 404 });

  const period = new URL(request.url).searchParams.get("period") ?? "30d";
  const days = DAYS[period] ?? 30;
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const { data, error } = await supabase
    .from("orders")
    .select(
      "code, status, created_at, payment_method, purchase_subtotal, rental_subtotal, delivery_fee, platform_fee, deposit_total, total, customer:profiles!orders_user_id_fkey(display_name), order_items(title, kind, commission_amount), payments(status)",
    )
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(10_000);
  if (error) {
    log.error("admin_export_failed", { code: error.code, message: error.message });
    return new Response("Export failed", { status: 500 });
  }

  const head = ["Order", "Placed", "Status", "Customer", "Items", "Payment method", "Payment status", "Purchases", "Rental fees", "Delivery", "Platform fee", "Commission", "Deposits", "Total"];
  const rows = (data ?? []).map((o) => {
    const items = (o.order_items ?? []) as { title: string; kind: string; commission_amount: number | null }[];
    const customer = Array.isArray(o.customer) ? o.customer[0] : o.customer;
    return [
      o.code,
      o.created_at,
      o.status,
      (customer as { display_name: string | null } | null)?.display_name ?? "",
      items.map((i) => `${i.title} (${i.kind})`).join("; "),
      o.payment_method,
      (o.payments as { status: string }[] | null)?.[0]?.status ?? "",
      o.purchase_subtotal,
      o.rental_subtotal,
      o.delivery_fee,
      o.platform_fee,
      items.reduce((s, i) => s + Number(i.commission_amount ?? 0), 0).toFixed(2),
      o.deposit_total,
      o.total,
    ];
  });
  const csv = "﻿" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  log.info("admin_export", { by: user.id, period, rows: rows.length });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bookbee-orders-${period}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

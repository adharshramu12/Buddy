import Link from "next/link";
import clsx from "clsx";
import { AdminHeader, Badge, Empty, Tabs } from "@/components/admin/ui";
import { OrderActions } from "@/components/admin/OrderActions";
import { ORDER_LABEL, one, requireStaff } from "@/lib/admin";
import { fmtDate, inr } from "@/lib/pricing";

export const metadata = { title: "Orders" };

const FILTERS: Record<string, { label: string; statuses: string[] | null }> = {
  open: { label: "Open", statuses: ["pending_payment", "confirmed", "packed", "out_for_delivery"] },
  confirmed: { label: "To pack", statuses: ["confirmed"] },
  in_transit: { label: "On the way", statuses: ["packed", "out_for_delivery"] },
  delivered: { label: "Delivered", statuses: ["delivered"] },
  cancelled: { label: "Cancelled", statuses: ["cancelled"] },
  all: { label: "All", statuses: null },
};

interface Row {
  id: string;
  code: string;
  status: string;
  total: number;
  deposit_total: number;
  payment_method: string;
  created_at: string;
  address_snapshot: { recipient: string; phone: string; line1: string; line2?: string; city: string; pincode: string };
  customer: { display_name: string | null; phone: string | null } | { display_name: string | null; phone: string | null }[] | null;
  order_items: { id: string; title: string; kind: string; price: number | null; rental_fee: number | null; rental_days: number | null; deposit: number | null; seller: { display_name: string | null } | null }[];
  payments: { status: string }[];
}

export default async function AdminOrders({ searchParams }: PageProps<"/admin/orders">) {
  const sp = await searchParams;
  const key = typeof sp.status === "string" && sp.status in FILTERS ? sp.status : "open";
  const focus = typeof sp.focus === "string" ? sp.focus : null;
  const q = typeof sp.q === "string" ? sp.q.trim().toUpperCase() : "";
  const { supabase } = await requireStaff();

  const { data: all } = await supabase.from("orders").select("status");
  const counts = Object.fromEntries(
    Object.entries(FILTERS).map(([k, f]) => [k, (all ?? []).filter((o) => !f.statuses || f.statuses.includes(o.status)).length]),
  );

  let query = supabase
    .from("orders")
    .select(
      `id, code, status, total, deposit_total, payment_method, created_at, address_snapshot,
       customer:profiles!orders_user_id_fkey(display_name, phone),
       order_items(id, title, kind, price, rental_fee, rental_days, deposit, seller:profiles!order_items_seller_id_fkey(display_name)),
       payments(status)`,
    )
    .order("created_at", { ascending: key === "open" || key === "confirmed" })
    .limit(100);
  if (focus && /^[0-9a-f-]{36}$/i.test(focus)) query = query.eq("id", focus);
  else if (FILTERS[key].statuses) query = query.in("status", FILTERS[key].statuses!);
  if (q) query = query.ilike("code", `%${q.replace(/[%,()]/g, "")}%`);
  const { data } = await query;
  const orders = (data ?? []) as unknown as Row[];

  return (
    <>
      <AdminHeader title="Orders" sub="Move each order along as it happens. Every step notifies the reader.">
        <form className="flex gap-2">
          <input name="q" defaultValue={q} placeholder="Order code, e.g. BB-1A2B" className="field h-10 w-52 py-0 text-sm" />
          <input type="hidden" name="status" value="all" />
        </form>
      </AdminHeader>

      <Tabs current={focus ? "" : key} items={Object.entries(FILTERS).map(([k, f]) => ({ value: k, label: f.label, count: counts[k], href: `/admin/orders?status=${k}` }))} />

      {orders.length === 0 ? (
        <Empty>No orders here.</Empty>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => {
            const c = one(o.customer);
            const a = o.address_snapshot;
            return (
              <article key={o.id} className={clsx("rounded-2xl border bg-[#fffef9] p-5", focus === o.id ? "border-honey ring-4 ring-honey/20" : "border-line")}>
                <div className="flex flex-wrap items-center gap-3">
                  <Link href={`/orders/${o.id}`} className="font-mono text-sm font-semibold hover:underline">
                    {o.code}
                  </Link>
                  <Badge status={o.status}>{ORDER_LABEL[o.status]}</Badge>
                  <span className="text-xs text-mute">{fmtDate(o.created_at)}</span>
                  <span className="ml-auto text-right">
                    <span className="block font-semibold tabular-nums">{inr(o.total)}</span>
                    <span className="text-xs text-mute">
                      {o.payment_method === "cod" ? "Pay on delivery" : o.payment_method.toUpperCase()} · {o.payments?.[0]?.status ?? "—"}
                      {Number(o.deposit_total) > 0 && ` · incl. ${inr(o.deposit_total)} deposit`}
                    </span>
                  </span>
                </div>

                <div className="mt-4 grid gap-4 text-sm md:grid-cols-[1fr_1.3fr]">
                  <div>
                    <p className="text-xs font-medium text-mute uppercase">Deliver to</p>
                    <p className="mt-1 font-medium">{a?.recipient ?? c?.display_name}</p>
                    <p className="text-ink-soft">
                      {a?.line1}
                      {a?.line2 ? `, ${a.line2}` : ""}, {a?.city} {a?.pincode}
                    </p>
                    <a href={`tel:${a?.phone}`} className="text-ink-soft underline underline-offset-4">
                      {a?.phone}
                    </a>
                  </div>
                  <ul className="space-y-1.5">
                    {o.order_items.map((it) => (
                      <li key={it.id} className="flex items-baseline gap-2">
                        <Badge status={it.kind === "rent" ? "active" : "confirmed"}>{it.kind === "rent" ? `Rent ${it.rental_days}d` : "Buy"}</Badge>
                        <span className="truncate font-medium">{it.title}</span>
                        <span className="truncate text-xs text-mute">from {it.seller?.display_name ?? "seller"}</span>
                        <span className="ml-auto tabular-nums">{it.kind === "rent" ? `${inr(it.rental_fee)} + ${inr(it.deposit)}` : inr(it.price)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 border-t border-dashed border-line pt-4">
                  <OrderActions orderId={o.id} status={o.status} />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

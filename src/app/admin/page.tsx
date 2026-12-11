import Link from "next/link";
import { AdminHeader, Badge, Empty, Panel, Stat } from "@/components/admin/ui";
import { ORDER_LABEL, one, requireStaff } from "@/lib/admin";
import { fmtDate, inr } from "@/lib/pricing";

export const metadata = { title: "Overview" };

interface OrderRow {
  id: string;
  code: string;
  status: string;
  total: number;
  purchase_subtotal: number;
  rental_subtotal: number;
  delivery_fee: number;
  platform_fee: number;
  created_at: string;
  customer: { display_name: string | null } | { display_name: string | null }[] | null;
}

const DAY = 86400000;
/** Request time; a helper so render stays pure for the React compiler lint. */
const nowMs = () => Date.now();

export default async function AdminOverview() {
  const { supabase } = await requireStaff();
  const since = new Date(nowMs() - 30 * DAY).toISOString();

  const [ordersQ, rentalsQ, listingsQ, usersQ, settingsQ, activityQ, ticketsQ] = await Promise.all([
    supabase
      .from("orders")
      .select("id, code, status, total, purchase_subtotal, rental_subtotal, delivery_fee, platform_fee, created_at, customer:profiles!orders_user_id_fkey(display_name)")
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("rentals").select("status, deposit, deposit_status, due_at"),
    supabase.from("listings").select("status"),
    supabase.from("profiles").select("id, created_at"),
    supabase.from("platform_settings").select("seller_commission_rate, rental_commission_rate").eq("id", 1).single(),
    supabase.from("audit_log").select("id, action, entity, detail, created_at").order("created_at", { ascending: false }).limit(8),
    supabase.from("support_tickets").select("priority, assigned_to").in("status", ["open", "in_progress"]),
  ]);
  const tickets = ticketsQ.error ? [] : (ticketsQ.data ?? []);
  const ledger = await supabase.from("order_items").select("commission_amount, payout_status").neq("payout_status", "cancelled");

  const orders = (ordersQ.data ?? []) as unknown as OrderRow[];
  const live = orders.filter((o) => o.status !== "cancelled");
  const recent30 = live.filter((o) => o.created_at >= since);
  const sum = (xs: OrderRow[], f: (o: OrderRow) => number) => xs.reduce((s, o) => s + Number(f(o) || 0), 0);

  const sc = Number(settingsQ.data?.seller_commission_rate ?? 0.3);
  const rc = Number(settingsQ.data?.rental_commission_rate ?? 0.3);
  const gross = sum(live, (o) => Number(o.purchase_subtotal) + Number(o.rental_subtotal));
  // Recorded commission (ledger) when available; otherwise estimate from current rates.
  const fees = sum(live, (o) => Number(o.delivery_fee) + Number(o.platform_fee));
  const earnings = ledger.error
    ? sum(live, (o) => Number(o.purchase_subtotal) * sc + Number(o.rental_subtotal) * rc) + fees
    : (ledger.data ?? []).reduce((t, r) => t + Number(r.commission_amount ?? 0), 0) + fees;

  const rentals = rentalsQ.data ?? [];
  const depositsHeld = rentals.filter((r) => r.deposit_status === "held").reduce((s, r) => s + Number(r.deposit), 0);
  const activeRentals = rentals.filter((r) => r.status === "active").length;
  const overdue = rentals.filter((r) => r.status === "overdue").length;
  const returns = rentals.filter((r) => ["return_requested", "return_in_transit", "inspecting"].includes(r.status)).length;

  const listings = listingsQ.data ?? [];
  const countL = (s: string) => listings.filter((l) => l.status === s).length;
  const users = usersQ.data ?? [];
  const newUsers = users.filter((u) => u.created_at >= since).length;

  const toPack = orders.filter((o) => o.status === "confirmed").length;
  const inTransit = orders.filter((o) => o.status === "packed" || o.status === "out_for_delivery").length;

  // 14-day order bars
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(nowMs() - (13 - i) * DAY);
    const key = d.toISOString().slice(0, 10);
    return { key, label: d.toLocaleDateString("en-IN", { day: "numeric" }), n: live.filter((o) => o.created_at.slice(0, 10) === key).length };
  });
  const maxN = Math.max(1, ...days.map((d) => d.n));

  const attention = [
    { n: tickets.filter((t) => t.priority === "urgent" || t.priority === "high").length, label: "high-priority support requests", href: "/admin/support" },
    { n: tickets.filter((t) => !t.assigned_to).length, label: "support requests nobody has picked up", href: "/admin/support" },
    { n: countL("pending_verification"), label: "listings waiting for verification", href: "/admin/verification" },
    { n: toPack, label: "orders to pack", href: "/admin/orders?status=confirmed" },
    { n: inTransit, label: "orders on the way", href: "/admin/orders?status=in_transit" },
    { n: returns, label: "returns to collect or inspect", href: "/admin/rentals?status=returns" },
    { n: overdue, label: "overdue rentals", href: "/admin/rentals?status=overdue" },
  ].filter((a) => a.n > 0);

  return (
    <>
      <AdminHeader title="Overview" sub={`Everything happening on Book Bee. Updated ${new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}.`}>
        <Link href="/admin/analytics" className="inline-flex h-10 items-center rounded-full bg-ink px-5 text-sm text-paper">
          Full analytics →
        </Link>
      </AdminHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Gross sales" value={inr(gross)} hint="Purchases + rental fees, all time" tone="honey" />
        <Stat label="Book Bee earnings" value={inr(earnings)} hint={ledger.error ? `Est. at ${Math.round(sc * 100)}% / ${Math.round(rc * 100)}% + delivery` : "Commission + delivery + fees"} />
        <Stat label="Deposits held" value={inr(depositsHeld)} hint="Readers' money, not revenue" tone="mint" />
        <Stat label="Orders, 30 days" value={recent30.length} hint={`${inr(sum(recent30, (o) => o.total))} collected or due`} href="/admin/orders" />
        <Stat label="Live books" value={countL("available")} hint={`${countL("sold")} sold · ${countL("rented") + countL("reserved")} out or reserved`} href="/admin/listings" />
        <Stat label="Waiting verification" value={countL("pending_verification")} hint={`${countL("rejected")} sent back to sellers`} tone={countL("pending_verification") ? "honey" : "plain"} href="/admin/verification" />
        <Stat label="Active rentals" value={activeRentals} hint={`${returns} returns in progress`} href="/admin/rentals" />
        <Stat label="Readers" value={users.length} hint={`${newUsers} joined in 30 days`} href="/admin/users" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Panel title="Orders, last 14 days">
          <div className="flex h-40 items-end gap-1.5" role="img" aria-label={`Orders per day: ${days.map((d) => d.n).join(", ")}`}>
            {days.map((d) => (
              <div key={d.key} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="text-[0.65rem] tabular-nums text-mute">{d.n || ""}</span>
                <div className="w-full rounded-t-md bg-honey/80" style={{ height: `${(d.n / maxN) * 100}%`, minHeight: d.n ? 6 : 2, opacity: d.n ? 1 : 0.35 }} />
                <span className="text-[0.6rem] text-mute">{d.label}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Needs attention">
          {attention.length ? (
            <ul className="space-y-2">
              {attention.map((a) => (
                <li key={a.label}>
                  <Link href={a.href} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-butter/50">
                    <span className="grid h-8 min-w-8 place-items-center rounded-full bg-rust px-2 text-sm font-semibold text-paper">{a.n}</span>
                    <span className="text-sm">{a.label}</span>
                    <span className="ml-auto text-mute">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft">All clear. Nothing waiting on the team. 🐝</p>
          )}
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Panel title="Latest orders" action={<Link href="/admin/orders" className="text-xs underline underline-offset-4">All orders</Link>}>
          {orders.length ? (
            <ul className="divide-y divide-line">
              {orders.slice(0, 6).map((o) => (
                <li key={o.id}>
                  <Link href={`/admin/orders?focus=${o.id}`} className="flex items-center gap-3 py-2.5 text-sm hover:text-honey-deep">
                    <span className="font-mono text-xs">{o.code}</span>
                    <span className="truncate text-ink-soft">{one(o.customer)?.display_name ?? "Reader"}</span>
                    <span className="ml-auto tabular-nums">{inr(o.total)}</span>
                    <Badge status={o.status}>{ORDER_LABEL[o.status]}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No orders yet. They&rsquo;ll appear here the moment someone checks out.</Empty>
          )}
        </Panel>

        <Panel title="Recent activity" action={<Link href="/admin/activity" className="text-xs underline underline-offset-4">Full log</Link>}>
          {activityQ.data?.length ? (
            <ul className="space-y-3 text-sm">
              {activityQ.data.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-honey" />
                  <span className="flex-1">
                    <span className="font-medium capitalize">{a.action.replaceAll("_", " ")}</span> {a.entity.replaceAll("_", " ")}
                    {a.detail && typeof a.detail === "object" && "decision" in a.detail ? ` · ${String((a.detail as { decision: string }).decision)}` : ""}
                    {a.detail && typeof a.detail === "object" && "to" in a.detail ? ` → ${String((a.detail as { to: string }).to).replaceAll("_", " ")}` : ""}
                  </span>
                  <span className="text-xs text-mute">{fmtDate(a.created_at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No activity yet.</Empty>
          )}
        </Panel>
      </div>
    </>
  );
}

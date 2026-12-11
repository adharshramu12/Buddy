import { AdminHeader, Badge, Empty, Panel, Stat, Table, td } from "@/components/admin/ui";
import { MarkPaid } from "@/components/admin/PayoutRow";
import { requireStaff } from "@/lib/admin";
import { fmtDate, inr } from "@/lib/pricing";

export const metadata = { title: "Payouts" };

interface Item {
  id: string;
  title: string;
  kind: string;
  price: number | null;
  rental_fee: number | null;
  commission_amount: number | null;
  seller_payout: number | null;
  payout_status: string;
  payout_ref: string | null;
  paid_at: string | null;
  created_at: string;
  seller_id: string;
  seller: { display_name: string | null; phone: string | null; payout_upi: string | null } | null;
}

export default async function Payouts() {
  const { supabase } = await requireStaff();
  const cols = "id, title, kind, price, rental_fee, commission_amount, seller_payout, payout_status, payout_ref, paid_at, created_at, seller_id, seller:profiles!order_items_seller_id_fkey(display_name, phone, payout_upi)";
  const [due, paid, all] = await Promise.all([
    supabase.from("order_items").select(cols).eq("payout_status", "payable").order("created_at"),
    supabase.from("order_items").select(cols).eq("payout_status", "paid").order("paid_at", { ascending: false }).limit(50),
    supabase.from("order_items").select("commission_amount, seller_payout, payout_status").neq("payout_status", "cancelled"),
  ]);

  if (due.error) {
    return (
      <>
        <AdminHeader title="Payouts" />
        <Empty>Run the marketplace migration (20261211000500) in Supabase to switch on the commission ledger.</Empty>
      </>
    );
  }

  const dueItems = (due.data ?? []) as unknown as Item[];
  const bySeller = new Map<string, Item[]>();
  for (const it of dueItems) bySeller.set(it.seller_id, [...(bySeller.get(it.seller_id) ?? []), it]);
  const totals = (all.data ?? []).reduce(
    (t, r) => ({ commission: t.commission + Number(r.commission_amount ?? 0), payouts: t.payouts + Number(r.seller_payout ?? 0) }),
    { commission: 0, payouts: 0 },
  );
  const dueTotal = dueItems.reduce((t, i) => t + Number(i.seller_payout ?? 0), 0);

  return (
    <>
      <AdminHeader title="Payouts" sub="Sellers are paid after the reader has the book. Book Bee keeps the commission recorded at checkout." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Due to sellers" value={inr(dueTotal)} hint={`${bySeller.size} seller${bySeller.size === 1 ? "" : "s"}`} tone={dueTotal ? "honey" : "plain"} />
        <Stat label="Book Bee commission" value={inr(totals.commission)} hint="Recorded on all live orders" tone="mint" />
        <Stat label="Seller earnings" value={inr(totals.payouts)} hint="Paid + due + in transit" />
        <Stat label="Paid out (last 50)" value={inr(((paid.data ?? []) as unknown as Item[]).reduce((t, i) => t + Number(i.seller_payout ?? 0), 0))} />
      </div>

      <h2 className="mb-4 mt-10 text-sm font-semibold">Due now</h2>
      {bySeller.size === 0 ? (
        <Empty>No payouts due. They appear here once an order is marked delivered.</Empty>
      ) : (
        <div className="space-y-4">
          {[...bySeller.entries()].map(([sellerId, items]) => {
            const s = items[0].seller;
            const total = items.reduce((t, i) => t + Number(i.seller_payout ?? 0), 0);
            return (
              <Panel
                key={sellerId}
                title={`${s?.display_name ?? "Seller"} · ${inr(total)} for ${items.length} book${items.length === 1 ? "" : "s"}`}
                action={
                  s?.payout_upi ? (
                    <span className="font-mono text-xs">{s.payout_upi}</span>
                  ) : (
                    <span className="text-xs text-rust">No UPI ID yet{ s?.phone ? ` · call ${s.phone}` : ""}</span>
                  )
                }
              >
                <ul className="mb-4 space-y-1.5 text-sm">
                  {items.map((i) => (
                    <li key={i.id} className="flex flex-wrap justify-between gap-2">
                      <span>
                        {i.title} <span className="text-mute">· {i.kind === "buy" ? "sale" : "rental"} · {fmtDate(i.created_at)}</span>
                      </span>
                      <span className="tabular-nums text-ink-soft">
                        {inr((i.kind === "buy" ? i.price : i.rental_fee) ?? 0)} − {inr(i.commission_amount)} = <span className="font-semibold text-ink">{inr(i.seller_payout)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <MarkPaid itemIds={items.map((i) => i.id)} total={total} seller={s?.display_name ?? "seller"} />
              </Panel>
            );
          })}
        </div>
      )}

      <h2 className="mb-4 mt-10 text-sm font-semibold">Recently paid</h2>
      {(paid.data ?? []).length === 0 ? (
        <Empty>Nothing paid yet.</Empty>
      ) : (
        <Table head={["Paid", "Seller", "Book", "Payout", "Reference"]}>
          {((paid.data ?? []) as unknown as Item[]).map((i) => (
            <tr key={i.id}>
              <td className={`${td} text-xs text-mute`}>{fmtDate(i.paid_at)}</td>
              <td className={td}>{i.seller?.display_name ?? "Seller"}</td>
              <td className={td}>{i.title}</td>
              <td className={`${td} tabular-nums`}>{inr(i.seller_payout)}</td>
              <td className={`${td} font-mono text-xs`}>
                <Badge status="refunded">{i.payout_ref}</Badge>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

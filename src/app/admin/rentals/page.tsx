import Link from "next/link";
import { AdminHeader, Badge, Empty, Tabs } from "@/components/admin/ui";
import { RentalActions } from "@/components/admin/RentalActions";
import { RENTAL_LABEL, one, requireStaff } from "@/lib/admin";
import { fmtDate, inr } from "@/lib/pricing";

export const metadata = { title: "Rentals & returns" };

const FILTERS: Record<string, { label: string; statuses: string[] | null }> = {
  returns: { label: "Returns", statuses: ["return_requested", "return_in_transit", "inspecting"] },
  overdue: { label: "Overdue", statuses: ["overdue"] },
  active: { label: "With readers", statuses: ["active"] },
  awaiting_delivery: { label: "Awaiting delivery", statuses: ["awaiting_delivery"] },
  completed: { label: "Completed", statuses: ["completed"] },
  all: { label: "All", statuses: null },
};

interface Row {
  id: string;
  status: string;
  rental_fee: number;
  deposit: number;
  rental_days: number;
  starts_at: string | null;
  due_at: string | null;
  deposit_status: string;
  condition_at_start: number | null;
  reader: { display_name: string | null; phone: string | null } | null;
  item: { title: string; order: { id: string; code: string } | null } | null;
  rental_returns: { pickup_slot: string | null; deduction: number; refund_amount: number | null; condition_on_return: number | null } | { pickup_slot: string | null; deduction: number; refund_amount: number | null; condition_on_return: number | null }[] | null;
}

/** Days until due (negative = late). Kept outside render for purity. */
function daysLeft(iso: string) {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);
}

export default async function AdminRentals({ searchParams }: PageProps<"/admin/rentals">) {
  const sp = await searchParams;
  const key = typeof sp.status === "string" && sp.status in FILTERS ? sp.status : "returns";
  const { supabase } = await requireStaff();

  const { data: all } = await supabase.from("rentals").select("status");
  const counts = Object.fromEntries(Object.entries(FILTERS).map(([k, f]) => [k, (all ?? []).filter((r) => !f.statuses || f.statuses.includes(r.status)).length]));

  let query = supabase
    .from("rentals")
    .select(
      `id, status, rental_fee, deposit, rental_days, starts_at, due_at, deposit_status, condition_at_start,
       reader:profiles!rentals_user_id_fkey(display_name, phone),
       item:order_items!rentals_order_item_id_fkey(title, order:orders(id, code)),
       rental_returns(pickup_slot, deduction, refund_amount, condition_on_return)`,
    )
    .order("due_at", { ascending: true, nullsFirst: false })
    .limit(150);
  if (FILTERS[key].statuses) query = query.in("status", FILTERS[key].statuses!);
  const { data } = await query;
  const rentals = (data ?? []) as unknown as Row[];

  return (
    <>
      <AdminHeader title="Rentals & returns" sub="Collect, inspect, refund. Deposits are refunded from here, with any deduction shown to the reader." />
      <Tabs current={key} items={Object.entries(FILTERS).map(([k, f]) => ({ value: k, label: f.label, count: counts[k], href: `/admin/rentals?status=${k}` }))} />

      {rentals.length === 0 ? (
        <Empty>Nothing in this list.</Empty>
      ) : (
        <div className="space-y-3">
          {rentals.map((r) => {
            const ret = one(r.rental_returns);
            const left = r.due_at ? daysLeft(r.due_at) : null;
            return (
              <article key={r.id} className="rounded-2xl border border-line bg-[#fffef9] p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold">{r.item?.title ?? "Book"}</span>
                  <Badge status={r.status}>{RENTAL_LABEL[r.status]}</Badge>
                  <Badge status={r.deposit_status}>deposit {r.deposit_status.replaceAll("_", " ")}</Badge>
                  {r.item?.order && (
                    <Link href={`/admin/orders?focus=${r.item.order.id}`} className="font-mono text-xs text-mute hover:underline">
                      {r.item.order.code}
                    </Link>
                  )}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                  <div>
                    <dt className="text-xs text-mute">Reader</dt>
                    <dd className="font-medium">{r.reader?.display_name ?? "Reader"}</dd>
                    {r.reader?.phone && (
                      <a className="text-xs underline" href={`tel:${r.reader.phone}`}>
                        {r.reader.phone}
                      </a>
                    )}
                  </div>
                  <div>
                    <dt className="text-xs text-mute">Fee / deposit</dt>
                    <dd>
                      {inr(r.rental_fee)} / {inr(r.deposit)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-mute">Started</dt>
                    <dd>{r.starts_at ? fmtDate(r.starts_at) : "On delivery"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-mute">Due</dt>
                    <dd className={left !== null && left < 0 && r.status !== "completed" ? "font-medium text-rust" : ""}>
                      {r.due_at ? fmtDate(r.due_at) : `${r.rental_days} days`}
                      {left !== null && r.status !== "completed" && <span className="block text-xs">{left >= 0 ? `${left} days left` : `${-left} days late`}</span>}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-mute">{r.status === "completed" ? "Refunded" : "Pickup"}</dt>
                    <dd>
                      {r.status === "completed"
                        ? `${inr(ret?.refund_amount ?? 0)}${Number(ret?.deduction) ? ` (−${inr(ret!.deduction)})` : ""}`
                        : ret?.pickup_slot ?? "—"}
                    </dd>
                  </div>
                </dl>
                <div className="mt-4 border-t border-dashed border-line pt-4">
                  <RentalActions rentalId={r.id} status={r.status} deposit={Number(r.deposit)} startCondition={r.condition_at_start} />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import clsx from "clsx";
import { PayoutUpiForm } from "@/components/sell/PayoutUpiForm";
import { ButtonLink, PageHeader, SupabaseNotice } from "@/components/ui";
import { getSessionUser } from "@/lib/supabase/server";
import { fmtDate, inr } from "@/lib/pricing";

export const metadata: Metadata = { title: "Earnings" };

interface Row {
  id: string;
  title: string;
  kind: "buy" | "rent";
  price: number | null;
  rental_fee: number | null;
  rental_days: number | null;
  commission_rate: number | null;
  commission_amount: number | null;
  seller_payout: number | null;
  payout_status: "pending" | "payable" | "paid" | "cancelled";
  payout_ref: string | null;
  paid_at: string | null;
  created_at: string;
}

const STATUS: Record<Row["payout_status"], [string, string]> = {
  pending: ["On its way to the reader", "bg-butter text-ink"],
  payable: ["Payout due", "bg-honey text-ink"],
  paid: ["Paid", "bg-mint text-moss"],
  cancelled: ["Order cancelled", "bg-line text-mute"],
};

export default async function Earnings() {
  const { supabase, user } = await getSessionUser();
  if (!supabase)
    return (
      <div className="shell pt-40">
        <SupabaseNotice what="Earnings" />
      </div>
    );
  if (!user) redirect("/login?next=/sell/earnings");

  const [{ data, error }, { data: me }] = await Promise.all([
    supabase
      .from("order_items")
      .select("id, title, kind, price, rental_fee, rental_days, commission_rate, commission_amount, seller_payout, payout_status, payout_ref, paid_at, created_at")
      .eq("seller_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("profiles").select("payout_upi").eq("id", user.id).maybeSingle(),
  ]);
  const rows = (data ?? []) as Row[];
  const sum = (s: Row["payout_status"]) => rows.filter((r) => r.payout_status === s).reduce((t, r) => t + Number(r.seller_payout ?? 0), 0);

  return (
    <>
      <PageHeader eyebrow="Selling" title="Your earnings.">
        Book Bee handles the reader, delivery and payment. You get the sale price minus our service commission, paid to your UPI once the reader has the
        book.
      </PageHeader>
      <div className="shell space-y-12">
        {error ? (
          <p className="rounded-2xl bg-butter/50 p-5 text-sm text-ink-soft">Earnings tracking is being switched on. Check back shortly.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["On its way", sum("pending"), "Paid out after delivery", "bg-butter/60"],
              ["Due to you", sum("payable"), "Book Bee pays these by UPI", "bg-honey/80"],
              ["Paid so far", sum("paid"), "All time", "bg-mint"],
            ].map(([label, amount, hint, tone]) => (
              <div key={label as string} className={clsx("rounded-2xl border border-dashed border-honey/70 p-5", tone as string)}>
                <p className="text-xs font-medium tracking-wide text-ink-soft uppercase">{label as string}</p>
                <p className="mt-2 font-serif text-4xl tabular-nums">{inr(amount as number)}</p>
                <p className="mt-1 text-xs text-ink-soft">{hint as string}</p>
              </div>
            ))}
          </div>
        )}

        <section className="card p-6">
          <h2 className="text-lg font-medium">Payout details</h2>
          <p className="mb-5 mt-1 text-sm text-ink-soft">Buyers never see this. Book Bee sends your earnings here.</p>
          <PayoutUpiForm current={(me as { payout_upi?: string | null } | null)?.payout_upi ?? null} />
        </section>

        <section>
          <div className="mb-6 flex items-end justify-between">
            <h2 className="display text-4xl">Sales & rentals</h2>
            <Link href="/sell/listings" className="text-sm underline underline-offset-4">
              My listings
            </Link>
          </div>
          {rows.length === 0 ? (
            <div className="dashed rounded-3xl py-16 text-center">
              <p className="display text-2xl">No sales yet.</p>
              <p className="mt-2 text-ink-soft">When a reader buys or rents one of your books, it shows up here with your payout.</p>
              <ButtonLink href="/sell/new" className="mt-6">
                List a book
              </ButtonLink>
            </div>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {rows.map((r) => {
                const gross = Number((r.kind === "buy" ? r.price : r.rental_fee) ?? 0);
                const [label, tone] = STATUS[r.payout_status];
                return (
                  <li key={r.id} className="grid gap-3 py-5 text-sm sm:grid-cols-[1fr_auto] sm:items-center">
                    <div>
                      <p className="font-medium">{r.title}</p>
                      <p className="text-mute">
                        {r.kind === "buy" ? "Sold" : `Rented for ${r.rental_days} days`} · {fmtDate(r.created_at)}
                      </p>
                      <p className="mt-1 text-ink-soft">
                        {inr(gross)} − Book Bee {Math.round(Number(r.commission_rate ?? 0) * 100)}% ({inr(r.commission_amount)}) ={" "}
                        <span className="font-semibold text-ink">{inr(r.seller_payout)}</span>
                      </p>
                    </div>
                    <div className="sm:text-right">
                      <span className={clsx("inline-flex h-6 items-center rounded-full px-2.5 text-[0.72rem] font-medium", tone)}>{label}</span>
                      {r.payout_status === "paid" && (
                        <p className="mt-1 text-xs text-mute">
                          {fmtDate(r.paid_at)} · ref {r.payout_ref}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import clsx from "clsx";
import { Cover } from "@/components/Cover";
import { Timeline } from "@/components/Timeline";
import { ReturnButton, ReviewButton } from "@/components/library/LibraryActions";
import { ButtonLink, PageHeader, Pill, SupabaseNotice } from "@/components/ui";
import { getSessionUser } from "@/lib/supabase/server";
import { fmtDate, inr } from "@/lib/pricing";

export const metadata: Metadata = { title: "Library" };

/** Whole days from now until the given ISO date (negative once overdue). Rendered per request. */
function daysUntil(iso: string) {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);
}

/** PostgREST embeds one-to-one relations as objects and one-to-many as arrays. */
const one = <T,>(x: T | T[] | null | undefined): T | undefined => (Array.isArray(x) ? x[0] : (x ?? undefined));

interface Item {
  id: string;
  listing_id: string;
  title: string;
  author: string;
  kind: "buy" | "rent";
  price: number | null;
  seller_id: string;
  seller: { display_name: string } | null;
  order: { id: string; code: string; status: string; created_at: string };
  review: { id: string }[] | { id: string } | null;
  rental:
    | Rental
    | Rental[]
    | null;
}

interface Rental {
        id: string;
        status: string;
        rental_fee: number;
        deposit: number;
        rental_days: number;
        starts_at: string | null;
        due_at: string | null;
        returned_at: string | null;
        deposit_status: string;
        condition_at_start: number | null;
        rental_returns: RentalReturn | RentalReturn[] | null;
        deposit_transactions: { kind: string; amount: number; note: string | null; created_at: string }[];
}

interface RentalReturn {
  pickup_slot: string | null;
  condition_on_return: number | null;
  deduction: number;
  refund_amount: number | null;
  damage_notes: string | null;
  inspected_at: string | null;
}

const RENTAL_LABEL: Record<string, string> = {
  awaiting_delivery: "On its way",
  active: "Reading",
  overdue: "Overdue",
  return_requested: "Pickup scheduled",
  return_in_transit: "Coming back to us",
  inspecting: "Being inspected",
  completed: "Returned",
};

const DEPOSIT_LABEL: Record<string, string> = {
  held: "Held safely",
  refunded: "Refunded in full",
  partially_refunded: "Partly refunded",
  forfeited: "Kept for damage",
};

export default async function Library() {
  const { supabase, user } = await getSessionUser();
  if (!supabase)
    return (
      <div className="shell pt-40">
        <SupabaseNotice what="Your library" />
      </div>
    );
  if (!user) redirect("/login?next=/library");

  const { data } = await supabase
    .from("order_items")
    .select(
      `id, listing_id, title, author, kind, price, seller_id,
       seller:profiles!order_items_seller_id_fkey(display_name),
       review:reviews(id),
       order:orders!inner(id, code, status, created_at, user_id),
       rental:rentals(id, status, rental_fee, deposit, rental_days, starts_at, due_at, returned_at, deposit_status, condition_at_start,
         rental_returns(pickup_slot, condition_on_return, deduction, refund_amount, damage_notes, inspected_at),
         deposit_transactions(kind, amount, note, created_at))`,
    )
    .eq("order.user_id", user.id)
    .order("id", { ascending: false });

  const items = (data ?? []) as unknown as Item[];
  // Cancelled orders never reached the reader, so they belong in neither "On rent" nor history.
  const rentals = items.filter((i) => i.kind === "rent" && one(i.rental) && i.order.status !== "cancelled");
  const current = rentals.filter((i) => one(i.rental)!.status !== "completed");
  const past = rentals.filter((i) => one(i.rental)!.status === "completed");
  const owned = items.filter((i) => i.kind === "buy" && i.order.status !== "cancelled");

  return (
    <>
      <PageHeader eyebrow="Library" title="Your books.">
        {items.length ? `${owned.length} owned · ${current.length} on rent` : "Everything you buy or rent shows up here."}
      </PageHeader>

      <div className="shell space-y-24">
        {items.length === 0 && (
          <div className="dashed rounded-3xl py-24 text-center">
            <p className="display text-3xl">An empty shelf, for now.</p>
            <ButtonLink href="/explore" className="mt-8">
              Find a book
            </ButtonLink>
          </div>
        )}

        {current.length > 0 && (
          <section>
            <h2 className="display mb-8 text-4xl">On rent</h2>
            <div className="grid gap-6 lg:grid-cols-2">
              {current.map((i) => {
                const r = one(i.rental)!;
                const ret = one(r.rental_returns);
                const daysLeft = r.due_at ? daysUntil(r.due_at) : null;
                const elapsed = r.due_at ? Math.min(1, Math.max(0, 1 - (daysLeft ?? 0) / r.rental_days)) : 0;
                return (
                  <article key={i.id} className="card p-6">
                    <div className="flex gap-5">
                      <Link href={`/books/${i.listing_id}`} className="w-20 shrink-0">
                        <Cover id={i.listing_id} title={i.title} author={i.author} size="sm" />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-medium">{i.title}</p>
                            <p className="text-sm text-mute">{i.author}</p>
                          </div>
                          <Pill className={r.status === "overdue" ? "bg-rust text-paper" : "bg-butter"}>{RENTAL_LABEL[r.status]}</Pill>
                        </div>
                        {r.due_at ? (
                          <div className="mt-4">
                            <div className="flex justify-between text-xs text-ink-soft">
                              <span>Due {fmtDate(r.due_at)}</span>
                              <span className={clsx(daysLeft !== null && daysLeft <= 2 && "font-medium text-rust")}>
                                {daysLeft !== null && daysLeft >= 0 ? `${daysLeft} days left` : "Past due"}
                              </span>
                            </div>
                            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                              <div className={clsx("h-full rounded-full", (daysLeft ?? 0) <= 2 ? "bg-rust" : "bg-moss")} style={{ width: `${elapsed * 100}%` }} />
                            </div>
                          </div>
                        ) : (
                          <p className="mt-4 text-xs text-mute">The {r.rental_days}-day period starts when it&rsquo;s delivered.</p>
                        )}
                      </div>
                    </div>

                    <dl className="mt-6 grid grid-cols-2 gap-3 rounded-2xl bg-cream/70 p-4 text-sm">
                      <div>
                        <dt className="text-xs text-mute">Rental fee</dt>
                        <dd className="font-medium">{inr(r.rental_fee)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-mute">Deposit</dt>
                        <dd className="font-medium">
                          {inr(r.deposit)} <span className="font-normal text-moss">· {DEPOSIT_LABEL[r.deposit_status]}</span>
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-5">
                      {r.status === "active" || r.status === "overdue" ? (
                        <ReturnButton rentalId={r.id} />
                      ) : r.status === "return_requested" ? (
                        <p className="text-sm text-ink-soft">Pickup: {ret?.pickup_slot ?? "we'll call to confirm"}. Keep the book ready.</p>
                      ) : (
                        <Link href={`/orders/${i.order.id}`} className="text-sm font-medium underline underline-offset-4">
                          Track delivery
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {owned.length > 0 && (
          <section>
            <h2 className="display mb-8 text-4xl">Yours to keep</h2>
            <div className="grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
              {owned.map((i) => (
                <div key={i.id}>
                  <Link href={`/books/${i.listing_id}`} className="block rounded-[1.2rem] bg-cream/70 p-[14%]">
                    <Cover id={i.listing_id} title={i.title} author={i.author} />
                  </Link>
                  <p className="mt-3 truncate text-sm font-medium">{i.title}</p>
                  <p className="text-xs text-mute">
                    {i.order.status === "delivered" ? `Delivered · ${inr(i.price)}` : <Link href={`/orders/${i.order.id}`} className="underline">Track order</Link>}
                  </p>
                  {i.order.status === "delivered" && !one(i.review) && (
                    <div className="mt-2">
                      <ReviewButton orderItemId={i.id} sellerId={i.seller_id} sellerName={i.seller?.display_name ?? "the seller"} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {past.length > 0 && (
          <section>
            <h2 className="display mb-8 text-4xl">Rental history</h2>
            <div className="grid gap-6 lg:grid-cols-2">
              {past.map((i) => {
                const r = one(i.rental)!;
                const ret = one(r.rental_returns);
                return (
                  <article key={i.id} className="card p-6">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-medium">{i.title}</p>
                        <p className="text-sm text-mute">Returned {fmtDate(r.returned_at)}</p>
                      </div>
                      <Pill className="bg-sage/30 text-moss">{DEPOSIT_LABEL[r.deposit_status]}</Pill>
                    </div>
                    <div className="mt-6">
                      <Timeline
                        steps={[
                          { label: `Deposit collected · ${inr(r.deposit)}`, done: true },
                          { label: `Inspected · ${ret?.condition_on_return ?? "—"}/10 (left at ${r.condition_at_start ?? "—"}/10)`, note: ret?.damage_notes ?? undefined, at: ret?.inspected_at, done: true },
                          ...(Number(ret?.deduction) > 0 ? [{ label: `Damage deduction · ${inr(ret!.deduction)}`, done: true }] : []),
                          { label: `Refunded · ${inr(ret?.refund_amount ?? 0)}`, done: true },
                        ]}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </>
  );
}

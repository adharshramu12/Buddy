import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Cover } from "@/components/Cover";
import { CancelOrderButton } from "@/components/CancelOrderButton";
import { Timeline } from "@/components/Timeline";
import { SupabaseNotice, PageHeader, ButtonLink, Pill } from "@/components/ui";
import { getSessionUser } from "@/lib/supabase/server";
import { fmtDate, inr } from "@/lib/pricing";

export const metadata: Metadata = { title: "Order" };

const ORDER_FLOW = ["confirmed", "packed", "out_for_delivery", "delivered"] as const;
const LABEL: Record<string, string> = {
  pending_payment: "Waiting for payment",
  confirmed: "Confirmed",
  packed: "Packed by Book Bee",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export default async function OrderPage({ params, searchParams }: PageProps<"/orders/[id]">) {
  const { id } = await params;
  const placed = (await searchParams).placed === "1";
  const { supabase, user } = await getSessionUser();
  if (!supabase) return <div className="shell pt-40"><SupabaseNotice what="Order tracking" /></div>;
  if (!user) redirect(`/login?next=/orders/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data: order } = await supabase
    .from("orders")
    .select("*, order_items(*), payments(status, method), deliveries(id, status, eta, tracking_note, delivery_events(status, note, created_at))")
    .eq("id", id)
    .maybeSingle();
  if (!order) notFound();

  const reached = ORDER_FLOW.indexOf(order.status as (typeof ORDER_FLOW)[number]);
  const delivery = order.deliveries?.[0];
  const events = (delivery?.delivery_events ?? []) as { status: string; note: string; created_at: string }[];
  const payment = order.payments?.[0];
  const addr = order.address_snapshot as { recipient: string; line1: string; line2?: string; city: string; pincode: string; phone: string };

  return (
    <>
      <PageHeader eyebrow={`Order ${order.code}`} title={placed ? "Thank you. It’s on its way to us." : LABEL[order.status]}>
        {placed
          ? "Book Bee is pulling your books from the shelf. You’ll get an update at every step, and you can follow it right here."
          : `Placed ${fmtDate(order.created_at)}.`}
      </PageHeader>

      <div className="shell grid gap-12 lg:grid-cols-[1fr_380px]">
        <div className="space-y-12">
          <section className="card p-6 md:p-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium">Tracking</h2>
              {delivery?.eta && order.status !== "delivered" && <span className="text-sm text-mute">Expected by {fmtDate(delivery.eta)}</span>}
            </div>
            <div className="mt-6">
              {order.status === "cancelled" ? (
                <p className="text-sm text-rust">This order was cancelled. Any books have been put back on the shelf.</p>
              ) : (
                <Timeline
                  steps={[
                    { label: "Order placed", at: order.created_at, done: true },
                    ...ORDER_FLOW.map((s, i) => ({
                      label: LABEL[s],
                      done: reached >= i,
                      at: events.find((e) => e.status === (s === "packed" ? "picked_up" : s))?.created_at ?? null,
                      note: s === "confirmed" && order.status === "pending_payment" ? "After payment is confirmed" : undefined,
                    })),
                  ]}
                />
              )}
            </div>
          </section>

          <section>
            <p className="eyebrow mb-4">In this order</p>
            <ul className="divide-y divide-line border-y border-line">
              {order.order_items.map(
                (it: { id: string; listing_id: string; title: string; author: string; kind: string; price: number; rental_fee: number; rental_days: number; deposit: number }) => (
                  <li key={it.id} className="flex gap-5 py-5">
                    <Link href={`/books/${it.listing_id}`} className="w-16 shrink-0">
                      <Cover id={it.listing_id} title={it.title} author={it.author} size="sm" />
                    </Link>
                    <div className="flex flex-1 justify-between gap-4 text-sm">
                      <div>
                        <p className="font-medium">{it.title}</p>
                        <p className="text-mute">{it.author}</p>
                        <Pill className={it.kind === "rent" ? "mt-2 bg-moss text-paper" : "mt-2 bg-cream"}>
                          {it.kind === "rent" ? `Rental · ${it.rental_days} days` : "Purchase"}
                        </Pill>
                      </div>
                      <div className="text-right">
                        {it.kind === "buy" ? (
                          <p className="font-medium">{inr(it.price)}</p>
                        ) : (
                          <>
                            <p className="font-medium">{inr(it.rental_fee)}</p>
                            <p className="text-xs text-moss">+ {inr(it.deposit)} deposit</p>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                ),
              )}
            </ul>
          </section>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <div className="card p-6 text-sm">
            <dl className="space-y-3">
              {Number(order.purchase_subtotal) > 0 && <Row k="Purchases" v={inr(order.purchase_subtotal)} />}
              {Number(order.rental_subtotal) > 0 && <Row k="Rental fees" v={inr(order.rental_subtotal)} />}
              <Row k="Delivery" v={Number(order.delivery_fee) ? inr(order.delivery_fee) : "Free"} />
              {Number(order.platform_fee) > 0 && <Row k="Platform fee" v={inr(order.platform_fee)} />}
              {Number(order.deposit_total) > 0 && <Row k="Refundable deposits" v={inr(order.deposit_total)} />}
            </dl>
            <div className="mt-4 flex justify-between border-t border-line pt-4 font-medium">
              <span>Total</span>
              <span>{inr(order.total)}</span>
            </div>
            <p className="mt-4 text-mute">
              {payment?.method === "cod" ? "Pay on delivery" : payment?.method?.toUpperCase()} · payment {payment?.status}
            </p>
          </div>
          <div className="card p-6 text-sm leading-relaxed">
            <p className="eyebrow mb-3">Delivering to</p>
            <p className="font-medium">{addr.recipient}</p>
            <p className="text-ink-soft">
              {addr.line1}
              {addr.line2 ? `, ${addr.line2}` : ""}, {addr.city} {addr.pincode}
            </p>
            <p className="text-mute">{addr.phone}</p>
          </div>
          <ButtonLink href="/library" variant="secondary" className="w-full">
            Go to your library
          </ButtonLink>
          {(order.status === "confirmed" || order.status === "pending_payment") && <CancelOrderButton orderId={order.id} />}
          <Link
            href={`/support?order=${order.id}${order.status === "delivered" ? "&category=not_as_described" : ""}`}
            className="block rounded-2xl border border-dashed border-honey-deep/60 bg-butter/40 px-5 py-4 text-sm hover:bg-butter"
          >
            <span className="font-medium">Problem with this order?</span>
            <span className="block text-ink-soft">
              {order.status === "delivered" ? "Wrong or damaged book? Tell us within 48 hours of delivery." : "Get help from the Book Bee team →"}
            </span>
          </Link>
        </aside>
      </div>
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-ink-soft">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

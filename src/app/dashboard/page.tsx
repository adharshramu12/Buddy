import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import clsx from "clsx";
import { OpenBeeButton } from "@/components/assistant/OpenBeeButton";
import { ButtonLink, SupabaseNotice } from "@/components/ui";
import { getSessionUser } from "@/lib/supabase/server";
import { fmtDate, inr } from "@/lib/pricing";
import { STATUS_LABEL, type TicketStatus } from "@/lib/support";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

const ORDER_LABEL: Record<string, string> = {
  pending_payment: "Waiting for payment",
  confirmed: "Confirmed",
  packed: "Packed",
  out_for_delivery: "Out for delivery",
};
const DAY = 86_400_000;
const daysUntil = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / DAY);

function Card({ title, href, cta, children, className }: { title: string; href?: string; cta?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={clsx("card flex flex-col p-6", className)}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-medium">{title}</h2>
        {href && (
          <Link href={href} className="shrink-0 text-sm text-ink-soft underline underline-offset-4 hover:text-ink">
            {cta ?? "See all"}
          </Link>
        )}
      </div>
      <div className="flex-1">{children}</div>
    </section>
  );
}

function Figure({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: "honey" | "mint" | "alert" }) {
  return (
    <div
      className={clsx(
        "rounded-2xl border p-4",
        tone === "honey" ? "border-honey/60 bg-butter/60" : tone === "mint" ? "border-sage/40 bg-mint" : tone === "alert" ? "border-rust/40 bg-rust/10" : "border-line bg-[#fffef9]",
      )}
    >
      <p className="text-xs text-ink-soft">{label}</p>
      <p className="mt-1 font-serif text-2xl tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-mute">{hint}</p>}
    </div>
  );
}

/** One page per person: what they're reading, buying, selling and waiting on — plus staff shortcuts. */
export default async function Dashboard() {
  const { supabase, user } = await getSessionUser();
  if (!supabase) return <div className="shell pt-40"><SupabaseNotice what="Your dashboard" /></div>;
  if (!user) redirect("/login?next=/dashboard");

  const [profileQ, ordersQ, rentalsQ, listingsQ, salesQ, ticketsQ, unreadQ] = await Promise.all([
    supabase.from("profiles").select("display_name, role, created_at").eq("id", user.id).maybeSingle(),
    supabase
      .from("orders")
      .select("id, code, status, total, created_at, order_items(title)")
      .in("status", ["pending_payment", "confirmed", "packed", "out_for_delivery"])
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("rentals")
      .select("id, status, due_at, deposit, deposit_status, order_items(title, listing_id)")
      .in("status", ["awaiting_delivery", "active", "overdue", "return_requested", "return_in_transit", "inspecting"])
      .order("due_at", { ascending: true, nullsFirst: false }),
    supabase.from("listings").select("id, status").eq("seller_id", user.id),
    supabase.from("order_items").select("title, seller_payout, payout_status, created_at").eq("seller_id", user.id).order("created_at", { ascending: false }).limit(200),
    supabase.from("support_tickets").select("code, subject, status, updated_at").not("status", "in", "(closed)").order("updated_at", { ascending: false }).limit(5),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null),
  ]);

  const profile = profileQ.data;
  const first = profile?.display_name?.split(" ")[0] ?? "there";
  const isStaff = profile?.role === "admin" || profile?.role === "verifier";
  const orders = ordersQ.data ?? [];
  const rentals = (rentalsQ.data ?? []) as unknown as {
    id: string;
    status: string;
    due_at: string | null;
    deposit: number;
    deposit_status: string;
    order_items: { title: string; listing_id: string } | null;
  }[];
  const listings = listingsQ.data ?? [];
  const sales = salesQ.data ?? [];
  const tickets = ticketsQ.error ? [] : (ticketsQ.data ?? []);
  const isSeller = listings.length > 0;

  const dueSoon = rentals.filter((r) => r.status === "active" && r.due_at && daysUntil(r.due_at) <= 3);
  const overdue = rentals.filter((r) => r.status === "overdue" || (r.status === "active" && r.due_at && daysUntil(r.due_at) < 0));
  const depositsHeld = rentals.filter((r) => r.deposit_status === "held").reduce((s, r) => s + Number(r.deposit), 0);
  const waitingOnMe = tickets.filter((t) => t.status === "waiting_customer");

  const count = (s: string) => listings.filter((l) => l.status === s).length;
  const payout = (s: string) => sales.filter((r) => r.payout_status === s).reduce((t, r) => t + Number(r.seller_payout ?? 0), 0);

  let staffCounts: { tickets: number; verification: number; toPack: number } | null = null;
  if (isStaff) {
    const [t, v, p] = await Promise.all([
      supabase.from("support_tickets").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress"]),
      supabase.from("listings").select("id", { count: "exact", head: true }).eq("status", "pending_verification"),
      supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "confirmed"),
    ]);
    staffCounts = { tickets: t.count ?? 0, verification: v.count ?? 0, toPack: p.count ?? 0 };
  }

  const todo = [
    ...overdue.map((r) => ({ text: `“${r.order_items?.title}” is overdue. Request a pickup to protect your deposit.`, href: "/library", tone: "alert" as const })),
    ...dueSoon.filter((r) => !overdue.includes(r)).map((r) => ({ text: `“${r.order_items?.title}” is due ${daysUntil(r.due_at!) <= 0 ? "today" : `in ${daysUntil(r.due_at!)} day${daysUntil(r.due_at!) === 1 ? "" : "s"}`}.`, href: "/library", tone: "honey" as const })),
    ...waitingOnMe.map((t) => ({ text: `Book Bee is waiting for your reply on ${t.code}.`, href: `/support/${t.code}`, tone: "honey" as const })),
    ...(count("rejected") ? [{ text: `${count("rejected")} listing${count("rejected") > 1 ? "s need" : " needs"} changes before going live.`, href: "/sell/listings", tone: "honey" as const }] : []),
    ...(unreadQ.count ? [{ text: `${unreadQ.count} unread update${unreadQ.count > 1 ? "s" : ""}.`, href: "/profile#updates", tone: undefined }] : []),
  ];

  return (
    <div className="shell pb-24 pt-28 md:pt-36">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-3">Your dashboard</p>
          <h1 className="display text-[clamp(2.4rem,5vw,4rem)]">Hello, {first}.</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/profile" variant="secondary">
            Account &amp; addresses
          </ButtonLink>
          <ButtonLink href="/explore" variant="secondary">
            Find a book
          </ButtonLink>
          <ButtonLink href="/sell/new">List a book</ButtonLink>
        </div>
      </div>

      {todo.length > 0 && (
        <ul className="mb-8 space-y-2">
          {todo.map((t) => (
            <li key={t.text}>
              <Link
                href={t.href}
                className={clsx(
                  "flex items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 text-sm",
                  t.tone === "alert" ? "border-rust/40 bg-rust/10" : t.tone === "honey" ? "border-dashed border-honey-deep/60 bg-butter/50" : "border-line bg-[#fffef9]",
                )}
              >
                {t.text} <span aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Figure label="Orders on the way" value={orders.length} />
        <Figure label="Books on rent" value={rentals.length} hint={depositsHeld ? `${inr(depositsHeld)} deposits held` : undefined} tone={overdue.length ? "alert" : undefined} />
        <Link href="/profile#updates"><Figure label="Unread updates" value={unreadQ.count ?? 0} /></Link>
        <Figure label="Open help requests" value={tickets.length} tone={waitingOnMe.length ? "honey" : undefined} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Orders in progress" href="/profile#orders" cta="All orders">
          {orders.length ? (
            <ul className="divide-y divide-line text-sm">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link href={`/orders/${o.id}`} className="flex items-center gap-3 py-3 hover:text-honey-deep">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{((o.order_items as { title: string }[]) ?? []).map((i) => i.title).join(", ")}</span>
                      <span className="text-xs text-mute">
                        {o.code} · {fmtDate(o.created_at)} · {inr(o.total)}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-butter px-2.5 py-0.5 text-xs">{ORDER_LABEL[o.status] ?? o.status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-mute">Nothing on the way right now.</p>
          )}
        </Card>

        <Card title="Rentals" href="/library" cta="Library">
          {rentals.length ? (
            <ul className="divide-y divide-line text-sm">
              {rentals.slice(0, 6).map((r) => {
                const left = r.due_at ? daysUntil(r.due_at) : null;
                return (
                  <li key={r.id} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.order_items?.title}</span>
                      <span className="text-xs text-mute">
                        {r.due_at ? `Due ${fmtDate(r.due_at)}` : "Starts on delivery"} · {inr(r.deposit)} deposit {r.deposit_status === "held" ? "held" : r.deposit_status.replaceAll("_", " ")}
                      </span>
                    </span>
                    <span
                      className={clsx(
                        "shrink-0 rounded-full px-2.5 py-0.5 text-xs",
                        r.status === "overdue" || (left !== null && left < 0) ? "bg-rust text-paper" : left !== null && left <= 3 ? "bg-honey" : "bg-mint text-moss",
                      )}
                    >
                      {r.status === "active" && left !== null ? (left < 0 ? "Overdue" : `${left} d left`) : r.status.replaceAll("_", " ")}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-mute">
              No rentals. <Link href="/explore?mode=rent" className="underline underline-offset-4">Borrow a book</Link> for a fortnight.
            </p>
          )}
        </Card>

        <Card title="Selling" href={isSeller ? "/sell/listings" : "/sell"} cta={isSeller ? "My listings" : "How selling works"}>
          {isSeller ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Figure label="Live" value={count("available")} />
                <Figure label="In review" value={count("pending_verification")} />
                <Figure label="Sold / rented" value={count("sold") + count("rented")} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Figure label="Ready to pay you" value={inr(payout("payable"))} tone="honey" hint={payout("pending") ? `${inr(payout("pending"))} after delivery` : undefined} />
                <Figure label="Paid to you" value={inr(payout("paid"))} tone="mint" />
              </div>
              <Link href="/sell/earnings" className="mt-4 inline-block text-sm underline underline-offset-4">
                Earnings &amp; payout details →
              </Link>
            </>
          ) : (
            <div className="space-y-3 text-sm text-ink-soft">
              <p>Got books you&rsquo;ve finished? Book Bee collects, checks and delivers them. You keep most of the price.</p>
              <ButtonLink href="/sell/new" variant="secondary">
                List your first book
              </ButtonLink>
            </div>
          )}
        </Card>

        <Card title="Help" href="/support" cta="All requests">
          {tickets.length ? (
            <ul className="mb-4 divide-y divide-line text-sm">
              {tickets.map((t) => (
                <li key={t.code}>
                  <Link href={`/support/${t.code}`} className="flex items-center gap-3 py-3 hover:text-honey-deep">
                    <span className="min-w-0 flex-1 truncate">{t.subject}</span>
                    <span className="shrink-0 text-xs text-ink-soft">{STATUS_LABEL[t.status as TicketStatus]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-4 text-sm text-mute">No open requests. Problems with a book or delivery? We&rsquo;re here.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <OpenBeeButton label="Ask Bee" />
            <ButtonLink href="/support" variant="secondary">
              Contact the team
            </ButtonLink>
          </div>
        </Card>

        {staffCounts && (
          <Card title="Book Bee operations" href="/admin" cta="Open admin" className="border-ink/20 bg-butter/40 lg:col-span-2">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Link href="/admin/support">
                <Figure label="Support requests open" value={staffCounts.tickets} tone={staffCounts.tickets ? "honey" : undefined} />
              </Link>
              <Link href="/admin/verification">
                <Figure label="Listings to verify" value={staffCounts.verification} />
              </Link>
              <Link href="/admin/orders?status=confirmed">
                <Figure label="Orders to pack" value={staffCounts.toPack} />
              </Link>
              <Link href="/admin/analytics">
                <Figure label="Analytics" value="→" hint="Revenue, users, returns" />
              </Link>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

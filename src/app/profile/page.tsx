import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import clsx from "clsx";
import { AddAddress, DeleteAddress, MarkRead, PrivacyControls, ProfileForm } from "@/components/account/ProfileParts";
import { PageHeader, Pill, SupabaseNotice } from "@/components/ui";
import { signOut } from "@/app/actions";
import { getSessionUser } from "@/lib/supabase/server";
import { fmtDate, inr } from "@/lib/pricing";

export const metadata: Metadata = { title: "Your account" };

const ORDER_STATUS: Record<string, string> = {
  pending_payment: "Awaiting payment",
  confirmed: "Confirmed",
  packed: "Packed",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export default async function Profile() {
  const { supabase, user } = await getSessionUser();
  if (!supabase)
    return (
      <div className="shell pt-40">
        <SupabaseNotice what="Your account" />
      </div>
    );
  if (!user) redirect("/login?next=/profile");

  const [{ data: profile }, { data: addresses }, { data: orders }, { data: notes }, { count: listingCount }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("addresses").select("*").eq("user_id", user.id).order("created_at"),
    supabase.from("orders").select("id, code, status, total, created_at, order_items(count)").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
    supabase.from("notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(12),
    supabase.from("listings").select("id", { count: "exact", head: true }).eq("seller_id", user.id),
  ]);

  const unread = (notes ?? []).filter((n) => !n.read_at).length;

  return (
    <>
      <PageHeader eyebrow="Account" title={`Hello, ${profile?.display_name?.split(" ")[0] ?? "reader"}.`} />

      <div className="shell grid gap-16 lg:grid-cols-[220px_1fr]">
        <nav className="hidden lg:block">
          <ul className="sticky top-24 space-y-1 text-sm">
            {[
              ["#updates", `Updates${unread ? ` (${unread})` : ""}`],
              ["#orders", "Orders"],
              ["#details", "Details"],
              ["#addresses", "Addresses"],
              ["#privacy", "Privacy & data"],
              ["/library", "Library"],
              ["/saved", "Saved books"],
              ["/sell/listings", `Selling (${listingCount ?? 0})`],
              ["/sell/earnings", "Earnings"],
            ].map(([href, label]) => (
              <li key={href}>
                <Link href={href} className="block rounded-full px-4 py-2 text-ink-soft hover:bg-white hover:text-ink">
                  {label}
                </Link>
              </li>
            ))}
            <li className="pt-4">
              <form action={signOut}>
                <button className="px-4 py-2 text-ink-soft hover:text-rust">Sign out</button>
              </form>
            </li>
          </ul>
        </nav>

        <div className="space-y-20">
          <section id="updates" className="scroll-mt-24">
            <div className="mb-6 flex items-baseline justify-between">
              <h2 className="display text-3xl">Updates</h2>
              {unread > 0 && <MarkRead />}
            </div>
            {notes?.length ? (
              <ul className="divide-y divide-line border-y border-line">
                {notes.map((n) => (
                  <li key={n.id}>
                    <Link href={n.href ?? "#"} className="flex items-start gap-4 py-4 hover:bg-white/50">
                      <span className={clsx("mt-2 h-2 w-2 shrink-0 rounded-full", n.read_at ? "bg-line" : "bg-honey")} />
                      <div className="flex-1">
                        <p className="text-sm font-medium">{n.title}</p>
                        {n.body && <p className="text-sm text-ink-soft">{n.body}</p>}
                      </div>
                      <span className="text-xs text-mute">{fmtDate(n.created_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-mute">No updates yet. Order and listing news will appear here.</p>
            )}
          </section>

          <section id="orders" className="scroll-mt-24">
            <h2 className="display mb-6 text-3xl">Orders</h2>
            {orders?.length ? (
              <ul className="divide-y divide-line border-y border-line">
                {orders.map((o) => (
                  <li key={o.id}>
                    <Link href={`/orders/${o.id}`} className="flex items-center justify-between gap-4 py-4 text-sm hover:bg-white/50">
                      <div>
                        <p className="font-medium">{o.code}</p>
                        <p className="text-mute">
                          {fmtDate(o.created_at)} · {(o.order_items as unknown as { count: number }[])[0]?.count ?? 0} books
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        <Pill className={o.status === "delivered" ? "bg-sage/30 text-moss" : o.status === "cancelled" ? "bg-line" : "bg-butter"}>{ORDER_STATUS[o.status]}</Pill>
                        <span className="w-16 text-right font-medium">{inr(o.total)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-mute">No orders yet.</p>
            )}
          </section>

          <section id="details" className="scroll-mt-24">
            <h2 className="display mb-6 text-3xl">Details</h2>
            <ProfileForm name={profile?.display_name ?? ""} phone={profile?.phone ?? ""} city={profile?.city ?? ""} email={user.email ?? user.phone ?? ""} />
          </section>

          <section id="addresses" className="scroll-mt-24">
            <h2 className="display mb-6 text-3xl">Addresses</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {(addresses ?? []).map((a) => (
                <div key={a.id} className="card p-5 text-sm">
                  <div className="flex items-start justify-between">
                    <p className="font-medium">
                      {a.label} {a.is_default && <span className="ml-1 text-xs text-moss">Default</span>}
                    </p>
                    <DeleteAddress id={a.id} />
                  </div>
                  <p className="mt-2 leading-relaxed text-ink-soft">
                    {a.recipient}
                    <br />
                    {a.line1}
                    {a.line2 ? `, ${a.line2}` : ""}
                    <br />
                    {a.city} {a.pincode} · {a.phone}
                  </p>
                </div>
              ))}
              <AddAddress />
            </div>
          </section>

          <section id="privacy" className="scroll-mt-24">
            <h2 className="display mb-6 text-3xl">Privacy &amp; your data</h2>
            <PrivacyControls />
          </section>

          <form action={signOut} className="lg:hidden">
            <button className="text-sm text-ink-soft underline underline-offset-4">Sign out</button>
          </form>
        </div>
      </div>
    </>
  );
}

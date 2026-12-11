import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NewTicketForm } from "@/components/support/NewTicketForm";
import { OpenBeeButton } from "@/components/assistant/OpenBeeButton";
import { PageHeader, SupabaseNotice } from "@/components/ui";
import { getSessionUser } from "@/lib/supabase/server";
import { fmtDate } from "@/lib/pricing";
import { CATEGORY_LABEL, STATUS_LABEL, TICKET_CATEGORIES, type TicketCategory, type TicketStatus } from "@/lib/support";

export const metadata: Metadata = { title: "Help & requests", robots: { index: false } };

const TONE: Record<string, string> = {
  open: "bg-butter",
  in_progress: "bg-honey",
  waiting_customer: "bg-rust text-paper",
  resolved: "bg-mint text-moss",
  closed: "bg-line text-ink-soft",
};

export default async function SupportPage({ searchParams }: PageProps<"/support">) {
  const sp = await searchParams;
  const { supabase, user } = await getSessionUser();
  if (!supabase) return <div className="shell pt-40"><SupabaseNotice what="Help requests" /></div>;
  if (!user) redirect("/login?next=/support");

  const [ticketsQ, ordersQ, profileQ] = await Promise.all([
    supabase.from("support_tickets").select("id, code, category, status, subject, created_at, updated_at").order("updated_at", { ascending: false }).limit(50),
    supabase.from("orders").select("id, code, created_at, order_items(title)").order("created_at", { ascending: false }).limit(20),
    supabase.from("profiles").select("phone").eq("id", user.id).maybeSingle(),
  ]);
  const notReady = !!ticketsQ.error;
  const tickets = ticketsQ.data ?? [];
  const orders = (ordersQ.data ?? []).map((o) => ({
    id: o.id as string,
    code: o.code as string,
    label: `${fmtDate(o.created_at)} · ${((o.order_items as { title: string }[] | null) ?? []).map((i) => i.title).join(", ").slice(0, 60) || "Order"}`,
  }));
  const orderParam = typeof sp.order === "string" && orders.some((o) => o.id === sp.order) ? sp.order : null;
  const cat = typeof sp.category === "string" && (TICKET_CATEGORIES as readonly string[]).includes(sp.category) ? (sp.category as TicketCategory) : null;

  return (
    <>
      <PageHeader eyebrow="Help" title="How can we help?">
        Ask Bee for a quick answer, or send a request to the Book Bee team. We reply within a few working hours, 9am–7pm.
      </PageHeader>

      <div className="shell grid gap-12 pb-24 lg:grid-cols-[1fr_380px]">
        <section aria-labelledby="new-request">
          <h2 id="new-request" className="mb-5 text-xl font-medium">
            New request
          </h2>
          {notReady ? (
            <p className="card p-6 text-sm text-ink-soft">
              Help requests are being switched on. Meanwhile, reach us from the <Link href="/contact" className="underline underline-offset-4">Contact page</Link>.
            </p>
          ) : (
            <NewTicketForm orders={orders} defaultOrderId={orderParam} defaultCategory={cat} hasPhone={!!profileQ.data?.phone} />
          )}
        </section>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <div className="card space-y-3 p-6">
            <p className="font-medium">Need an answer now?</p>
            <p className="text-sm text-ink-soft">Bee can check your orders and rentals, find books and explain our policies any time.</p>
            <OpenBeeButton />
          </div>

          <div>
            <h2 className="mb-3 text-lg font-medium">Your requests</h2>
            {tickets.length ? (
              <ul className="divide-y divide-line rounded-2xl border border-line bg-[#fffef9]">
                {tickets.map((t) => (
                  <li key={t.id}>
                    <Link href={`/support/${t.code}`} className="flex items-start gap-3 px-4 py-3.5 hover:bg-butter/40">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{t.subject}</span>
                        <span className="text-xs text-mute">
                          {t.code} · {CATEGORY_LABEL[t.category as TicketCategory]} · {fmtDate(t.updated_at)}
                        </span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[0.7rem] font-medium ${TONE[t.status] ?? "bg-line"}`}>
                        {STATUS_LABEL[t.status as TicketStatus]}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-mute">No requests yet.</p>
            )}
          </div>
          <p className="text-xs text-mute">
            Policies: <Link href="/legal/refunds" className="underline">refunds, cancellations &amp; rentals</Link>.
          </p>
        </aside>
      </div>
    </>
  );
}

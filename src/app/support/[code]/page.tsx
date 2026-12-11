import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { replyToTicket } from "@/app/actions";
import { TicketReplyBox } from "@/components/support/TicketReplyBox";
import { TicketThread, type ThreadMessage } from "@/components/support/TicketThread";
import { PageHeader, SupabaseNotice } from "@/components/ui";
import { getSessionUser } from "@/lib/supabase/server";
import { fmtDate } from "@/lib/pricing";
import { CATEGORY_LABEL, STATUS_LABEL, TICKET_CODE, type TicketCategory, type TicketStatus } from "@/lib/support";

export const metadata: Metadata = { title: "Help request", robots: { index: false } };

export default async function TicketPage({ params }: PageProps<"/support/[code]">) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).toUpperCase();
  const { supabase, user } = await getSessionUser();
  if (!supabase) return <div className="shell pt-40"><SupabaseNotice what="Help requests" /></div>;
  if (!user) redirect(`/login?next=/support/${encodeURIComponent(code)}`);
  if (!TICKET_CODE.test(code)) notFound();

  // RLS: only the reader's own tickets (or staff) come back; internal notes are filtered out for readers.
  const { data: t } = await supabase
    .from("support_tickets")
    .select("id, code, category, status, subject, created_at, resolution, order:orders(id, code), ticket_messages(id, body, is_staff, internal, created_at)")
    .eq("code", code)
    .maybeSingle();
  if (!t) notFound();
  const messages = ((t.ticket_messages ?? []) as ThreadMessage[]).filter((m) => !m.internal).sort((a, b) => a.id - b.id);
  const order = (Array.isArray(t.order) ? t.order[0] : t.order) as { id: string; code: string } | null;

  return (
    <>
      <PageHeader eyebrow={`Request ${t.code}`} title={t.subject}>
        {CATEGORY_LABEL[t.category as TicketCategory]} · opened {fmtDate(t.created_at)} · <strong className="font-medium text-ink">{STATUS_LABEL[t.status as TicketStatus]}</strong>
      </PageHeader>
      <div className="shell grid gap-10 pb-24 lg:grid-cols-[1fr_320px]">
        <div className="space-y-8">
          <TicketThread messages={messages} viewer="reader" />
          <TicketReplyBox ticketId={t.id} send={replyToTicket} closed={t.status === "closed"} />
        </div>
        <aside className="space-y-4 text-sm">
          {t.resolution && (
            <div className="card p-5">
              <p className="eyebrow mb-2">Resolution</p>
              <p className="whitespace-pre-wrap">{t.resolution}</p>
            </div>
          )}
          {order && (
            <Link href={`/orders/${order.id}`} className="card block p-5 hover:bg-butter/40">
              <p className="eyebrow mb-1">About order</p>
              <p className="font-mono">{order.code} →</p>
            </Link>
          )}
          <Link href="/support" className="inline-block underline underline-offset-4">
            ← All requests
          </Link>
        </aside>
      </div>
    </>
  );
}

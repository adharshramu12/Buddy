import Link from "next/link";
import { notFound } from "next/navigation";
import { staffReplyTicket } from "@/app/admin/actions";
import { AdminHeader, Panel } from "@/components/admin/ui";
import { TicketControls } from "@/components/admin/TicketControls";
import { TicketReplyBox } from "@/components/support/TicketReplyBox";
import { TicketThread, type ThreadMessage } from "@/components/support/TicketThread";
import { ORDER_LABEL, one, requireStaff } from "@/lib/admin";
import { fmtDate, inr } from "@/lib/pricing";
import { CATEGORY_LABEL, STATUS_LABEL, TICKET_CODE, type TicketCategory, type TicketStatus } from "@/lib/support";

export const metadata = { title: "Support request" };

export default async function AdminTicket({ params }: PageProps<"/admin/support/[code]">) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).toUpperCase();
  if (!TICKET_CODE.test(code)) notFound();
  const { supabase, user } = await requireStaff();

  const { data: t } = await supabase
    .from("support_tickets")
    .select(
      `id, code, category, priority, status, source, subject, contact_name, contact_phone, resolution, created_at, first_response_at, resolved_at,
       assigned_to, user_id, conversation_id,
       customer:profiles!support_tickets_user_id_fkey(id, display_name, phone, city, created_at),
       assignee:profiles!support_tickets_assigned_to_fkey(display_name),
       order:orders(id, code, status, total, created_at),
       ticket_messages(id, body, is_staff, internal, created_at)`,
    )
    .eq("code", code)
    .maybeSingle();
  if (!t) notFound();

  const customer = one(t.customer) as { id: string; display_name: string | null; phone: string | null; city: string | null; created_at: string } | undefined;
  const order = one(t.order) as { id: string; code: string; status: string; total: number; created_at: string } | undefined;
  const messages = ((t.ticket_messages ?? []) as ThreadMessage[]).sort((a, b) => a.id - b.id);

  const [chat, history] = await Promise.all([
    t.conversation_id
      ? supabase.from("assistant_messages").select("id, role, content, created_at").eq("conversation_id", t.conversation_id).order("id").limit(80)
      : Promise.resolve({ data: null }),
    t.user_id
      ? supabase.from("support_tickets").select("code, subject, status, created_at").eq("user_id", t.user_id).neq("id", t.id).order("created_at", { ascending: false }).limit(5)
      : Promise.resolve({ data: null }),
  ]);
  const phone = t.contact_phone ?? customer?.phone ?? null;

  return (
    <>
      <AdminHeader
        title={t.subject}
        sub={
          <>
            <span className="font-mono">{t.code}</span> · {CATEGORY_LABEL[t.category as TicketCategory]} · {STATUS_LABEL[t.status as TicketStatus]} · opened {fmtDate(t.created_at)}
            {t.source === "assistant" ? " · 🐝 handed over by Bee" : ""}
          </>
        }
      >
        <Link href="/admin/support" className="text-sm underline underline-offset-4">
          ← All requests
        </Link>
      </AdminHeader>

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Panel title="Conversation">
            <TicketThread messages={messages} viewer="staff" />
            <div className="mt-6 border-t border-dashed border-line pt-5">
              <TicketReplyBox ticketId={t.id} send={staffReplyTicket} staff />
            </div>
          </Panel>

          {chat.data && chat.data.length > 0 && (
            <Panel title={`Chat with Bee before hand-over (${chat.data.length} messages)`}>
              <details>
                <summary className="cursor-pointer text-sm text-ink-soft">Show the chat</summary>
                <ol className="mt-4 space-y-2 text-sm">
                  {(chat.data as { id: number; role: string; content: string; created_at: string }[]).map((m) => (
                    <li key={m.id} className={m.role === "user" ? "rounded-xl bg-cream/70 px-3 py-2" : "rounded-xl bg-mint/50 px-3 py-2"}>
                      <span className="mr-2 text-[0.7rem] font-medium uppercase text-ink-soft">{m.role === "user" ? "Customer" : "Bee"}</span>
                      <span className="whitespace-pre-wrap">{m.content}</span>
                    </li>
                  ))}
                </ol>
              </details>
            </Panel>
          )}
        </div>

        <aside className="space-y-6">
          <Panel title="Contact">
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-mute">Name</dt>
                <dd className="font-medium">{customer?.display_name ?? t.contact_name ?? "Guest (not signed in)"}</dd>
              </div>
              <div>
                <dt className="text-xs text-mute">Phone</dt>
                <dd>
                  {phone ? (
                    <a href={`tel:+91${phone}`} className="font-medium underline underline-offset-2">
                      +91 {phone}
                    </a>
                  ) : (
                    <span className="text-mute">Not given</span>
                  )}
                </dd>
              </div>
              {customer?.city && (
                <div>
                  <dt className="text-xs text-mute">City</dt>
                  <dd>{customer.city}</dd>
                </div>
              )}
              {customer && (
                <div>
                  <dt className="text-xs text-mute">Customer since</dt>
                  <dd>{fmtDate(customer.created_at)}</dd>
                </div>
              )}
            </dl>
            {customer && (
              <Link href={`/admin/users?q=${encodeURIComponent(customer.display_name ?? "")}`} className="mt-3 inline-block text-xs underline underline-offset-4">
                View in Users
              </Link>
            )}
          </Panel>

          <Panel title="Handle">
            <TicketControls
              ticketId={t.id}
              status={t.status}
              priority={t.priority}
              assigned={!!t.assigned_to}
              assignedToMe={t.assigned_to === user.id}
              resolution={t.resolution}
            />
            <p className="mt-3 text-xs text-mute">
              Owner: {one(t.assignee)?.display_name ?? "nobody yet"}
              {t.first_response_at ? ` · first reply ${fmtDate(t.first_response_at)}` : ""}
            </p>
          </Panel>

          {order && (
            <Panel title="Order">
              <Link href={`/admin/orders?focus=${order.id}`} className="block text-sm hover:text-honey-deep">
                <span className="font-mono">{order.code}</span> · {ORDER_LABEL[order.status] ?? order.status}
                <span className="block text-mute">
                  {inr(order.total)} · placed {fmtDate(order.created_at)}
                </span>
              </Link>
            </Panel>
          )}

          {history.data && history.data.length > 0 && (
            <Panel title="Earlier requests">
              <ul className="space-y-2 text-sm">
                {(history.data as { code: string; subject: string; status: TicketStatus; created_at: string }[]).map((h) => (
                  <li key={h.code}>
                    <Link href={`/admin/support/${h.code}`} className="hover:text-honey-deep">
                      <span className="font-mono text-xs">{h.code}</span> {h.subject}
                      <span className="block text-xs text-mute">
                        {STATUS_LABEL[h.status]} · {fmtDate(h.created_at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </aside>
      </div>
    </>
  );
}

import Link from "next/link";
import clsx from "clsx";
import { AdminHeader, Empty, Stat, Tabs, Table, td } from "@/components/admin/ui";
import { one, requireStaff } from "@/lib/admin";
import { fmtDate } from "@/lib/pricing";
import { CATEGORY_LABEL, PROBLEM_CATEGORIES, STATUS_LABEL, TICKET_CATEGORIES, type TicketCategory, type TicketStatus } from "@/lib/support";

export const metadata = { title: "Support" };

const VIEWS: Record<string, { label: string; statuses: string[] | null; mine?: boolean }> = {
  active: { label: "Needs action", statuses: ["open", "in_progress"] },
  mine: { label: "Mine", statuses: ["open", "in_progress", "waiting_customer"], mine: true },
  waiting: { label: "Waiting on customer", statuses: ["waiting_customer"] },
  resolved: { label: "Resolved", statuses: ["resolved", "closed"] },
  all: { label: "All", statuses: null },
};

const PRIORITY_TONE: Record<string, string> = {
  urgent: "bg-rust text-paper",
  high: "bg-rust/20 text-rust",
  normal: "bg-butter",
  low: "bg-line text-ink-soft",
};

interface Row {
  id: string;
  code: string;
  category: TicketCategory;
  priority: string;
  status: TicketStatus;
  source: string;
  subject: string;
  contact_name: string | null;
  contact_phone: string | null;
  created_at: string;
  updated_at: string;
  first_response_at: string | null;
  assigned_to: string | null;
  customer: { display_name: string | null } | { display_name: string | null }[] | null;
  assignee: { display_name: string | null } | { display_name: string | null }[] | null;
  order: { code: string } | { code: string }[] | null;
}

const hoursSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 3_600_000;
const daysAgoIso = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

export default async function AdminSupport({ searchParams }: PageProps<"/admin/support">) {
  const sp = await searchParams;
  const view = typeof sp.view === "string" && sp.view in VIEWS ? sp.view : "active";
  const category = typeof sp.category === "string" && (TICKET_CATEGORIES as readonly string[]).includes(sp.category) ? sp.category : null;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const { supabase, user } = await requireStaff();

  const { data: allRows, error: allErr } = await supabase.from("support_tickets").select("status, category, priority, assigned_to, created_at");
  if (allErr) {
    return (
      <>
        <AdminHeader title="Support" />
        <Empty>
          The support desk needs the database update <code>20261211000800_support_and_assistant.sql</code>. Run it in the Supabase SQL editor, then reload.
        </Empty>
      </>
    );
  }
  const all = allRows ?? [];
  const counts = Object.fromEntries(
    Object.entries(VIEWS).map(([k, v]) => [
      k,
      all.filter((t) => (!v.statuses || v.statuses.includes(t.status)) && (!v.mine || t.assigned_to === user.id)).length,
    ]),
  );
  const open = all.filter((t) => ["open", "in_progress"].includes(t.status));
  const weekAgo = daysAgoIso(7);

  let query = supabase
    .from("support_tickets")
    .select(
      `id, code, category, priority, status, source, subject, contact_name, contact_phone, created_at, updated_at, first_response_at, assigned_to,
       customer:profiles!support_tickets_user_id_fkey(display_name),
       assignee:profiles!support_tickets_assigned_to_fkey(display_name),
       order:orders(code)`,
    )
    .order("created_at", { ascending: false })
    .limit(200);
  const v = VIEWS[view];
  if (v.statuses) query = query.in("status", v.statuses);
  if (v.mine) query = query.eq("assigned_to", user.id);
  if (category) query = query.eq("category", category);
  if (q) query = /^BBT-/i.test(q) ? query.eq("code", q.toUpperCase()) : query.or(`subject.ilike.%${q.replace(/[%,()]/g, "")}%,contact_phone.ilike.%${q.replace(/\D/g, "") || "~"}%`);
  const { data } = await query;
  const rows = (data ?? []) as unknown as Row[];

  // Urgent first, then oldest waiting.
  const rank = { urgent: 0, high: 1, normal: 2, low: 3 } as Record<string, number>;
  if (view === "active" || view === "mine") rows.sort((a, b) => rank[a.priority] - rank[b.priority] || a.created_at.localeCompare(b.created_at));

  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = { view, category, q: q || null, ...patch };
    for (const [k, val] of Object.entries(merged)) if (val) p.set(k, val);
    return `/admin/support?${p}`;
  };

  return (
    <>
      <AdminHeader title="Support" sub="Complaints, returns, refunds and questions from readers and sellers, including hand-overs from the Bee assistant." />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Needs action" value={open.length} hint={`${open.filter((t) => !t.assigned_to).length} unassigned`} tone={open.length ? "honey" : "plain"} />
        <Stat
          label="Urgent / high"
          value={open.filter((t) => t.priority === "urgent" || t.priority === "high").length}
          tone={open.some((t) => t.priority === "urgent") ? "alert" : "plain"}
        />
        <Stat label="Complaints, 7 days" value={all.filter((t) => t.created_at >= weekAgo && PROBLEM_CATEGORIES.includes(t.category as TicketCategory)).length} hint="Returns, refunds, damage, delivery, payment" />
        <Stat label="New, 7 days" value={all.filter((t) => t.created_at >= weekAgo).length} hint={`${all.length} all time`} />
      </div>

      <Tabs current={view} items={Object.entries(VIEWS).map(([k, val]) => ({ value: k, label: val.label, count: counts[k], href: href({ view: k }) }))} />

      <form className="mb-4 flex flex-wrap gap-2" action="/admin/support">
        <input type="hidden" name="view" value={view} />
        <input name="q" defaultValue={q} placeholder="Code, subject or phone" className="field h-10 w-full max-w-xs" />
        <select name="category" defaultValue={category ?? ""} className="field h-10">
          <option value="">All topics</option>
          {TICKET_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
        <button className="h-10 rounded-full bg-ink px-5 text-sm text-paper">Filter</button>
      </form>

      {rows.length ? (
        <Table head={["Request", "Customer", "Topic", "Priority", "Status", "Owner", "Age"]}>
          {rows.map((t) => {
            const age = hoursSince(t.created_at);
            const late = ["open", "in_progress"].includes(t.status) && !t.first_response_at && age > 4;
            return (
              <tr key={t.id} className="hover:bg-butter/30">
                <td className={td}>
                  <Link href={`/admin/support/${t.code}`} className="block">
                    <span className="font-mono text-xs text-ink-soft">{t.code}</span>
                    <span className="block max-w-[22rem] truncate font-medium">{t.subject}</span>
                    <span className="text-xs text-mute">
                      {t.source === "assistant" ? "🐝 via Bee" : t.source === "order" ? "From order page" : "Help form"}
                      {one(t.order)?.code ? ` · ${one(t.order)!.code}` : ""}
                    </span>
                  </Link>
                </td>
                <td className={td}>
                  <span className="block">{one(t.customer)?.display_name ?? t.contact_name ?? "Guest"}</span>
                  {t.contact_phone && (
                    <a href={`tel:+91${t.contact_phone}`} className="text-xs text-ink-soft underline underline-offset-2">
                      +91 {t.contact_phone}
                    </a>
                  )}
                </td>
                <td className={td}>{CATEGORY_LABEL[t.category]}</td>
                <td className={td}>
                  <span className={clsx("rounded-full px-2.5 py-0.5 text-[0.7rem] font-medium capitalize", PRIORITY_TONE[t.priority])}>{t.priority}</span>
                </td>
                <td className={td}>{STATUS_LABEL[t.status]}</td>
                <td className={td}>{one(t.assignee)?.display_name ?? <span className="text-mute">—</span>}</td>
                <td className={clsx(td, late && "font-medium text-rust")} title={late ? "No reply yet after 4 hours" : undefined}>
                  {age < 24 ? `${Math.max(1, Math.round(age))} h` : fmtDate(t.created_at)}
                </td>
              </tr>
            );
          })}
        </Table>
      ) : (
        <Empty>Nothing here. 🐝</Empty>
      )}
    </>
  );
}

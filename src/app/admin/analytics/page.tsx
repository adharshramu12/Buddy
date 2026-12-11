import Link from "next/link";
import clsx from "clsx";
import { AdminHeader, Empty, Panel, Stat, Tabs } from "@/components/admin/ui";
import { ORDER_LABEL, requireStaff } from "@/lib/admin";
import { inr } from "@/lib/pricing";
import { CATEGORY_LABEL, type TicketCategory } from "@/lib/support";

export const metadata = { title: "Analytics" };

const PERIODS: Record<string, { label: string; days: number }> = {
  "7d": { label: "7 days", days: 7 },
  "30d": { label: "30 days", days: 30 },
  "90d": { label: "90 days", days: 90 },
  "12m": { label: "12 months", days: 365 },
};

interface Dashboard {
  window: { days: number; since: string; bucket: "day" | "week" };
  users: { total: number; new: number; new_prev: number; sellers: number; buyers: number; staff: number };
  orders: {
    count: number;
    count_prev: number;
    gmv: number;
    gmv_prev: number;
    fees: number;
    commission: number;
    collected: number;
    deposits_taken: number;
    by_status: Record<string, number>;
    by_method: Record<string, number>;
  };
  cancellations: { count: number; value: number; count_prev: number; reasons: { reason: string; n: number }[] };
  returns: { rental_requested: number; rental_in_progress: number; rental_completed: number; deductions: number; overdue: number; purchase_claims: number };
  rentals: { active: number; deposits_held: number };
  support: {
    open: number;
    unassigned: number;
    urgent: number;
    new: number;
    complaints: number;
    by_category: Record<string, number>;
    from_assistant: number;
    first_response_hours: number | null;
    resolution_hours: number | null;
  };
  assistant: { conversations: number; messages: number };
  listings: { live: number; pending: number; rejected: number; sold: number; house: number; reports_open: number };
  top_categories: { name: string; n: number }[];
  series: { t: string; orders: number; gmv: number; cancelled: number; signups: number; tickets: number }[];
}

function delta(now: number, prev: number) {
  if (!prev) return now ? "new this period" : "no change";
  const d = Math.round(((now - prev) / prev) * 100);
  return `${d >= 0 ? "▲" : "▼"} ${Math.abs(d)}% vs previous`;
}
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "0%");
const num = (n: unknown) => Number(n ?? 0);

function Bars({ data, value, label, tone = "bg-honey/80", fmt = String }: { data: Dashboard["series"]; value: (d: Dashboard["series"][number]) => number; label: (d: Dashboard["series"][number]) => string; tone?: string; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...data.map(value));
  const every = Math.ceil(data.length / 14);
  return (
    <div className="flex h-44 items-end gap-[3px]" role="img" aria-label={data.map((d) => `${label(d)}: ${fmt(value(d))}`).join(", ")}>
      {data.map((d, i) => {
        const v = value(d);
        return (
          <div key={d.t} className="group relative flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className="pointer-events-none absolute -top-6 hidden whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-[0.65rem] text-paper group-hover:block">
              {label(d)}: {fmt(v)}
            </span>
            <div className={clsx("w-full rounded-t", tone)} style={{ height: `${(v / max) * 100}%`, minHeight: v ? 4 : 2, opacity: v ? 1 : 0.3 }} />
            <span className="h-3 text-[0.55rem] text-mute">{i % every === 0 ? label(d) : ""}</span>
          </div>
        );
      })}
    </div>
  );
}

function Breakdown({ items, total }: { items: { label: string; n: number; href?: string }[]; total?: number }) {
  const sum = total ?? items.reduce((s, i) => s + i.n, 0);
  if (!items.length) return <p className="text-sm text-mute">Nothing in this period.</p>;
  return (
    <ul className="space-y-2.5 text-sm">
      {items.map((i) => {
        const row = (
          <>
            <div className="flex justify-between gap-3">
              <span className="truncate">{i.label}</span>
              <span className="tabular-nums text-ink-soft">
                {i.n} <span className="text-mute">· {pct(i.n, sum)}</span>
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-cream">
              <div className="h-full rounded-full bg-honey" style={{ width: pct(i.n, sum) }} />
            </div>
          </>
        );
        return <li key={i.label}>{i.href ? <Link href={i.href} className="block hover:text-honey-deep">{row}</Link> : row}</li>;
      })}
    </ul>
  );
}

export default async function Analytics({ searchParams }: PageProps<"/admin/analytics">) {
  const sp = await searchParams;
  const key = typeof sp.period === "string" && sp.period in PERIODS ? sp.period : "30d";
  const { supabase } = await requireStaff();
  const { data, error } = await supabase.rpc("admin_dashboard", { p_days: PERIODS[key].days });

  const header = (
    <AdminHeader title="Analytics" sub="Orders, revenue, people, cancellations, returns and complaints. Cancelled orders are excluded from sales figures.">
      <a href={`/api/admin/export?period=${key}`} className="text-sm underline underline-offset-4">
        Download CSV
      </a>
    </AdminHeader>
  );
  const tabs = <Tabs current={key} items={Object.entries(PERIODS).map(([k, p]) => ({ value: k, label: p.label, href: `/admin/analytics?period=${k}` }))} />;

  if (error || !data) {
    return (
      <>
        {header}
        <Empty>
          Analytics needs the database update <code>20261211000800_support_and_assistant.sql</code>. Run it in the Supabase SQL editor, then reload.
        </Empty>
      </>
    );
  }
  const d = data as Dashboard;
  const o = d.orders;
  const revenue = num(o.commission) + num(o.fees);
  const placed = o.count + d.cancellations.count;
  const dayFmt = (t: string) =>
    new Date(t).toLocaleDateString("en-IN", d.window.bucket === "week" ? { day: "numeric", month: "short" } : { day: "numeric", month: d.window.days > 31 ? "short" : undefined });

  return (
    <>
      {header}
      {tabs}

      <h2 className="mb-3 text-xs font-semibold tracking-wide text-ink-soft uppercase">Money</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Gross sales" value={inr(o.gmv)} hint={delta(num(o.gmv), num(o.gmv_prev))} tone="honey" />
        <Stat label="Book Bee revenue" value={inr(revenue)} hint={`${inr(o.commission)} commission + ${inr(o.fees)} delivery & fees`} />
        <Stat label="Avg. order" value={inr(o.count ? num(o.gmv) / o.count : 0)} hint={`${inr(o.collected)} collected incl. deposits`} />
        <Stat label="Deposits held now" value={inr(d.rentals.deposits_held)} hint="Readers' money, not revenue" tone="mint" />
      </div>

      <h2 className="mt-8 mb-3 text-xs font-semibold tracking-wide text-ink-soft uppercase">Orders &amp; people</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Orders" value={o.count} hint={delta(o.count, o.count_prev)} href="/admin/orders?status=all" />
        <Stat
          label="Cancelled"
          value={d.cancellations.count}
          hint={`${pct(d.cancellations.count, placed)} of orders · ${inr(d.cancellations.value)}`}
          tone={placed && d.cancellations.count / placed > 0.15 ? "alert" : "plain"}
          href="/admin/orders?status=cancelled"
        />
        <Stat label="Users" value={d.users.total} hint={`+${d.users.new} new · ${delta(d.users.new, d.users.new_prev)}`} href="/admin/users" />
        <Stat label="Buyers · sellers" value={`${d.users.buyers} · ${d.users.sellers}`} hint={`${d.users.staff} staff accounts`} />
      </div>

      <h2 className="mt-8 mb-3 text-xs font-semibold tracking-wide text-ink-soft uppercase">Problems</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Open support requests"
          value={d.support.open}
          hint={`${d.support.unassigned} unassigned · ${d.support.urgent} high priority`}
          tone={d.support.urgent ? "alert" : d.support.open ? "honey" : "plain"}
          href="/admin/support"
        />
        <Stat label="Complaints" value={d.support.complaints} hint={`${d.support.new} requests in total · ${d.support.from_assistant} via Bee`} href="/admin/support?view=all&category=complaint" />
        <Stat
          label="Returns"
          value={d.returns.rental_requested + d.returns.purchase_claims}
          hint={`${d.returns.rental_requested} rental returns · ${d.returns.purchase_claims} purchase claims`}
          href="/admin/rentals?status=returns"
        />
        <Stat label="Overdue rentals" value={d.returns.overdue} hint={`${inr(d.returns.deductions)} deducted for damage`} tone={d.returns.overdue ? "alert" : "plain"} href="/admin/rentals?status=overdue" />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <Panel title={`Gross sales per ${d.window.bucket}`}>
          <Bars data={d.series} value={(s) => num(s.gmv)} label={(s) => dayFmt(s.t)} fmt={(n) => inr(n)} />
        </Panel>
        <Panel title={`Orders per ${d.window.bucket}`}>
          <Bars data={d.series} value={(s) => s.orders} label={(s) => dayFmt(s.t)} tone="bg-moss/70" />
        </Panel>
        <Panel title={`New users per ${d.window.bucket}`}>
          <Bars data={d.series} value={(s) => s.signups} label={(s) => dayFmt(s.t)} tone="bg-sage" />
        </Panel>
        <Panel title={`Cancellations and support requests per ${d.window.bucket}`}>
          <Bars data={d.series} value={(s) => s.cancelled + s.tickets} label={(s) => dayFmt(s.t)} tone="bg-rust/60" />
          <p className="mt-2 text-xs text-mute">
            {d.series.reduce((a, s) => a + s.cancelled, 0)} cancellations · {d.series.reduce((a, s) => a + s.tickets, 0)} requests
          </p>
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Panel title="Orders by status">
          <Breakdown
            items={Object.entries(o.by_status)
              .sort((a, b) => b[1] - a[1])
              .map(([s, n]) => ({ label: ORDER_LABEL[s] ?? s, n, href: `/admin/orders?status=${s === "cancelled" ? "cancelled" : s === "delivered" ? "delivered" : "open"}` }))}
          />
        </Panel>
        <Panel title="Why orders were cancelled">
          <Breakdown items={d.cancellations.reasons.map((r) => ({ label: r.reason, n: r.n }))} />
        </Panel>
        <Panel title="Support requests by topic">
          <Breakdown
            items={Object.entries(d.support.by_category)
              .sort((a, b) => b[1] - a[1])
              .map(([c, n]) => ({ label: CATEGORY_LABEL[c as TicketCategory] ?? c, n, href: `/admin/support?view=all&category=${c}` }))}
          />
          <p className="mt-4 text-xs text-mute">
            First reply in {d.support.first_response_hours ?? "–"} h on average · resolved in {d.support.resolution_hours ?? "–"} h
          </p>
        </Panel>
        <Panel title="Best-selling categories">
          <Breakdown items={d.top_categories.map((c) => ({ label: c.name, n: c.n }))} />
        </Panel>
        <Panel title="Payment methods">
          <Breakdown items={Object.entries(o.by_method).map(([m, n]) => ({ label: m === "cod" ? "Pay on delivery" : m.toUpperCase(), n }))} />
        </Panel>
        <Panel title="Shelf">
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {[
              ["Live books", d.listings.live, "/admin/listings"],
              ["Waiting verification", d.listings.pending, "/admin/verification"],
              ["Book Bee's own stock", d.listings.house, "/admin/stock"],
              ["Sold (all time)", d.listings.sold, "/admin/listings"],
              ["Sent back to sellers", d.listings.rejected, "/admin/listings"],
              ["Open listing reports", d.listings.reports_open, "/admin/reports"],
              ["Active rentals", d.rentals.active, "/admin/rentals"],
              ["Bee chats", `${d.assistant.conversations} · ${d.assistant.messages} msgs`, null],
            ].map(([label, value, href]) => (
              <div key={String(label)}>
                <dt className="text-xs text-mute">{label}</dt>
                <dd className="font-serif text-xl tabular-nums">{href ? <Link href={String(href)} className="hover:text-honey-deep">{value}</Link> : value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </>
  );
}

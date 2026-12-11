import Link from "next/link";
import { AdminHeader, Badge, Empty, Panel, Table, td } from "@/components/admin/ui";
import { ReportActions } from "@/components/admin/ReportActions";
import { requireStaff } from "@/lib/admin";
import { fmtDate } from "@/lib/pricing";
import { REPORT_REASONS } from "@/lib/validation";

export const metadata = { title: "Reports" };

interface Report {
  id: string;
  reason: keyof typeof REPORT_REASONS;
  note: string | null;
  status: string;
  created_at: string;
  resolved_at: string | null;
  listing: { id: string; status: string; books: { title: string; author: string } | null } | null;
}

const COLS = "id, reason, note, status, created_at, resolved_at, listing:listings(id, status, books(title, author))";

export default async function Reports() {
  const { supabase } = await requireStaff();
  const [open, closed] = await Promise.all([
    supabase.from("listing_reports").select(COLS).eq("status", "open").order("created_at"),
    supabase.from("listing_reports").select(COLS).neq("status", "open").order("resolved_at", { ascending: false }).limit(30),
  ]);

  if (open.error) {
    return (
      <>
        <AdminHeader title="Reports" />
        <Empty>Run the trust &amp; privacy migration (20261211000600) in Supabase to switch on listing reports.</Empty>
      </>
    );
  }

  const openRows = (open.data ?? []) as unknown as Report[];
  const closedRows = (closed.data ?? []) as unknown as Report[];
  // Several readers flagging the same copy is the strongest signal: show it.
  const perListing = new Map<string, number>();
  for (const r of openRows) if (r.listing) perListing.set(r.listing.id, (perListing.get(r.listing.id) ?? 0) + 1);

  const row = (r: Report, actions: boolean) => (
    <tr key={r.id}>
      <td className={td}>
        {r.listing ? (
          <Link href={`/books/${r.listing.id}`} target="_blank" className="font-medium hover:underline">
            {r.listing.books?.title ?? "Listing"}
          </Link>
        ) : (
          <span className="text-mute">Deleted listing</span>
        )}
        <p className="text-xs text-mute">{r.listing?.books?.author}</p>
        {r.listing && (perListing.get(r.listing.id) ?? 0) > 1 && <p className="mt-1 text-xs font-medium text-rust">{perListing.get(r.listing.id)} open reports</p>}
      </td>
      <td className={td}>
        <p>{REPORT_REASONS[r.reason] ?? r.reason}</p>
        {r.note && <p className="mt-1 max-w-sm text-xs text-ink-soft">&ldquo;{r.note}&rdquo;</p>}
      </td>
      <td className={td}>{r.listing && <Badge status={r.listing.status} />}</td>
      <td className={`${td} whitespace-nowrap text-mute`}>{fmtDate(actions ? r.created_at : (r.resolved_at ?? r.created_at))}</td>
      <td className={td}>{actions ? <ReportActions id={r.id} /> : <Badge status={r.status} />}</td>
    </tr>
  );

  return (
    <>
      <AdminHeader title="Reports" sub="Listings flagged by readers. Reporters stay anonymous to sellers." />
      <Panel title={`Open (${openRows.length})`}>
        {openRows.length ? <Table head={["Listing", "Reason", "Listing status", "Reported", ""]}>{openRows.map((r) => row(r, true))}</Table> : <Empty>No open reports. Nice and quiet.</Empty>}
      </Panel>
      {closedRows.length > 0 && (
        <Panel title="Recently closed" className="mt-8">
          <Table head={["Listing", "Reason", "Listing status", "Closed", "Outcome"]}>{closedRows.map((r) => row(r, false))}</Table>
        </Panel>
      )}
    </>
  );
}

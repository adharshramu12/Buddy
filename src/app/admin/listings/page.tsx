import Link from "next/link";
import { AdminHeader, Badge, Empty, Table, Tabs, td } from "@/components/admin/ui";
import { StatusPill } from "@/components/ui";
import { requireStaff } from "@/lib/admin";
import { rowToListing } from "@/lib/data";
import { fmtDate, inr } from "@/lib/pricing";

export const metadata = { title: "Listings" };

const FILTERS: Record<string, { label: string; statuses: string[] | null }> = {
  all: { label: "All", statuses: null },
  available: { label: "Live", statuses: ["available"] },
  pending_verification: { label: "Verifying", statuses: ["pending_verification"] },
  rejected: { label: "Sent back", statuses: ["rejected"] },
  out: { label: "Reserved / rented", statuses: ["reserved", "rented"] },
  sold: { label: "Sold", statuses: ["sold"] },
};

export default async function AdminListings({ searchParams }: PageProps<"/admin/listings">) {
  const sp = await searchParams;
  const key = typeof sp.status === "string" && sp.status in FILTERS ? sp.status : "all";
  const q = typeof sp.q === "string" ? sp.q.replace(/[,()%*\\]/g, " ").trim().slice(0, 60) : "";
  const { supabase } = await requireStaff();

  const { data: all } = await supabase.from("listings").select("status");
  const counts = Object.fromEntries(Object.entries(FILTERS).map(([k, f]) => [k, (all ?? []).filter((r) => !f.statuses || f.statuses.includes(r.status)).length]));

  let query = supabase.from("listing_cards").select("*").order("created_at", { ascending: false }).limit(200);
  if (FILTERS[key].statuses) query = query.in("status", FILTERS[key].statuses!);
  if (q) query = query.or(`title.ilike.%${q}%,author.ilike.%${q}%,isbn.ilike.%${q}%,seller_name.ilike.%${q}%`);
  const { data } = await query;
  const listings = (data ?? []).map(rowToListing);

  return (
    <>
      <AdminHeader title="Listings" sub="Every copy on Book Bee, whatever its state.">
        <form className="flex gap-2">
          <input type="hidden" name="status" value={key} />
          <input name="q" defaultValue={q} placeholder="Title, author, ISBN, seller" className="field h-10 w-64 py-0 text-sm" />
        </form>
      </AdminHeader>
      <Tabs current={key} items={Object.entries(FILTERS).map(([k, f]) => ({ value: k, label: f.label, count: counts[k], href: `/admin/listings?status=${k}` }))} />
      {listings.length === 0 ? (
        <Empty>No listings match.</Empty>
      ) : (
        <Table head={["Book", "Seller", "Mode", "Price / rent", "Condition", "Status", "Listed"]}>
          {listings.map((l) => (
            <tr key={l.id} className="hover:bg-butter/30">
              <td className={td}>
                <Link href={l.status === "pending_verification" ? "/admin/verification" : `/books/${l.id}`} className="font-medium hover:underline">
                  {l.title}
                </Link>
                <p className="text-xs text-mute">{l.author}</p>
              </td>
              <td className={td}>
                <Link href={`/admin/users?q=${encodeURIComponent(l.seller.name)}`} className="hover:underline">
                  {l.seller.name}
                </Link>
              </td>
              <td className={td}>
                <Badge status={l.mode === "rent" ? "active" : l.mode === "buy" ? "confirmed" : "inspecting"}>{l.mode}</Badge>
              </td>
              <td className={`${td} tabular-nums`}>
                {l.price !== null && <span className="block">{inr(l.price)}</span>}
                {l.rentalFee !== null && (
                  <span className="block text-xs text-ink-soft">
                    {inr(l.rentalFee)}/{l.rentalDays}d + {inr(l.deposit)}
                  </span>
                )}
              </td>
              <td className={td}>
                {l.verifiedCondition ? `${l.verifiedCondition}/10` : "—"}
                <span className="block text-xs text-mute">seller {l.sellerCondition}/10</span>
              </td>
              <td className={td}>
                <StatusPill status={l.status} />
              </td>
              <td className={`${td} text-xs text-mute`}>{fmtDate(l.createdAt)}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

import Link from "next/link";
import { AdminHeader, Badge, Empty, Table, td } from "@/components/admin/ui";
import { RoleSelect } from "@/components/admin/RoleSelect";
import { requireStaff } from "@/lib/admin";
import { fmtDate } from "@/lib/pricing";

export const metadata = { title: "Users" };

interface Row {
  id: string;
  display_name: string | null;
  phone: string | null;
  city: string | null;
  area: string | null;
  role: string;
  created_at: string;
  onboarded_at?: string | null;
  orders: { count: number }[];
  listings: { count: number }[];
}

export default async function AdminUsers({ searchParams }: PageProps<"/admin/users">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.replace(/[,()%*\\]/g, " ").trim().slice(0, 60) : "";
  const { supabase, profile } = await requireStaff();

  let query = supabase
    .from("profiles")
    .select("id, display_name, phone, city, role, created_at, orders:orders!orders_user_id_fkey(count), listings:listings!listings_seller_id_fkey(count)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (q) query = query.or(`display_name.ilike.%${q}%,phone.ilike.%${q}%,city.ilike.%${q}%`);
  const { data, error } = await query;
  const users = (data ?? []) as unknown as Row[];

  return (
    <>
      <AdminHeader title="Users" sub={`${users.length} accounts${q ? ` matching “${q}”` : ""}. One account can buy, rent and sell.`}>
        <form>
          <input name="q" defaultValue={q} placeholder="Name, phone or area" className="field h-10 w-60 py-0 text-sm" />
        </form>
      </AdminHeader>
      {error && <p className="mb-4 text-sm text-rust">{error.message}</p>}
      {users.length === 0 ? (
        <Empty>No users found.</Empty>
      ) : (
        <Table head={["Name", "Contact", "Joined", "Orders", "Listings", "Role"]}>
          {users.map((u) => (
            <tr key={u.id} className="hover:bg-butter/30">
              <td className={td}>
                <Link href={`/sellers/${u.id}`} className="font-medium hover:underline">
                  {u.display_name ?? "Unnamed reader"}
                </Link>
                {u.id === profile.id && <span className="ml-2 text-xs text-mute">(you)</span>}
              </td>
              <td className={`${td} text-ink-soft`}>
                {u.phone ? <a href={`tel:${u.phone}`}>{u.phone}</a> : <span className="text-mute">No phone</span>}
                <span className="block text-xs text-mute">{u.city ?? ""}</span>
              </td>
              <td className={`${td} text-xs text-mute`}>{fmtDate(u.created_at)}</td>
              <td className={`${td} tabular-nums`}>{u.orders?.[0]?.count ?? 0}</td>
              <td className={`${td} tabular-nums`}>
                <Link href={`/admin/listings?q=${encodeURIComponent(u.display_name ?? "")}`} className="hover:underline">
                  {u.listings?.[0]?.count ?? 0}
                </Link>
              </td>
              <td className={td}>
                {profile.role === "admin" ? <RoleSelect userId={u.id} role={u.role} disabled={u.id === profile.id} /> : <Badge status={u.role === "customer" ? "completed" : "active"}>{u.role}</Badge>}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

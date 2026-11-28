import { AdminHeader, Empty } from "@/components/admin/ui";
import { VerifyCard } from "@/components/admin/VerifyCard";
import { requireStaff } from "@/lib/admin";
import { getSettings, rowToListing } from "@/lib/data";

export const metadata = { title: "Verification" };

export default async function Verification() {
  const { supabase } = await requireStaff();
  const [{ data }, settings] = await Promise.all([
    supabase.from("listing_cards").select("*").eq("status", "pending_verification").order("created_at", { ascending: true }),
    getSettings(),
  ]);
  const queue = (data ?? []).map(rowToListing);

  return (
    <>
      <AdminHeader
        title="Verification"
        sub={queue.length ? `${queue.length} waiting, oldest first. Nothing goes public until it's approved here.` : "Every submitted listing lands here first."}
      />
      {queue.length ? (
        <div className="space-y-4">
          {queue.map((l) => (
            <VerifyCard key={l.id} l={l} commission={settings.sellerCommissionRate} />
          ))}
        </div>
      ) : (
        <Empty>The queue is empty. New seller submissions will appear here.</Empty>
      )}
    </>
  );
}

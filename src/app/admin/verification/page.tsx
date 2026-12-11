import { AdminHeader, Empty } from "@/components/admin/ui";
import { VerifyCard, type Evidence } from "@/components/admin/VerifyCard";
import { requireStaff } from "@/lib/admin";
import { getSettings, rowToListing } from "@/lib/data";
import { NO_SIGNALS, parseSignals, type PriceSignals } from "@/lib/price-guide";

export const metadata = { title: "Verification" };

export default async function Verification() {
  const { supabase } = await requireStaff();
  const [{ data }, settings] = await Promise.all([
    supabase.from("listing_cards").select("*").eq("status", "pending_verification").order("created_at", { ascending: true }),
    getSettings(),
  ]);
  const queue = (data ?? []).map(rowToListing);
  const ids = queue.map((l) => l.id);
  const [{ data: photos }, { data: reports }] = ids.length
    ? await Promise.all([
        supabase.from("listing_photos").select("listing_id, slot, url, position").in("listing_id", ids).order("position"),
        supabase.from("listings").select("id, condition_report").in("id", ids),
      ])
    : [{ data: [] }, { data: [] }];
  // Live demand for each book, so the price check reflects today's market. Missing migration → no signals.
  const signals = new Map<string, PriceSignals>(
    await Promise.all(
      queue.map(async (l) => {
        const { data: s, error } = await supabase.rpc("price_signals", { p_isbn: l.isbn, p_title: l.title, p_author: l.author, p_category: l.categorySlug, p_exclude: l.id });
        return [l.id, error ? NO_SIGNALS : parseSignals(s)] as const;
      }),
    ),
  );
  const evidence = (id: string): Evidence => ({
    photos: (photos ?? []).filter((p) => p.listing_id === id).map((p) => ({ slot: p.slot as string | null, src: p.url as string })),
    report: ((reports ?? []).find((r) => r.id === id)?.condition_report ?? {}) as Evidence["report"],
  });

  return (
    <>
      <AdminHeader
        title="Verification"
        sub={queue.length ? `${queue.length} waiting, oldest first. Compare every photo with the declaration, then the physical copy at pickup. Nothing goes public until it's approved here.` : "Every submitted listing lands here first."}
      />
      {queue.length ? (
        <div className="space-y-4">
          {queue.map((l) => (
            <VerifyCard key={l.id} l={l} evidence={evidence(l.id)} commission={settings.sellerCommissionRate} signals={signals.get(l.id) ?? NO_SIGNALS} />
          ))}
        </div>
      ) : (
        <Empty>The queue is empty. New seller submissions will appear here.</Empty>
      )}
    </>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SellWizard } from "@/components/sell/SellWizard";
import { PageHeader, SupabaseNotice } from "@/components/ui";
import { getCategories, getSettings } from "@/lib/data";
import { getSessionUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "New listing" };

export default async function NewListing() {
  const { supabase, user } = await getSessionUser();
  if (supabase && !user) redirect("/login?next=/sell/new");
  const [categories, settings] = await Promise.all([getCategories(), getSettings()]);
  return (
    <>
      <PageHeader eyebrow="Sell" title="List a book." />
      <div className="shell">{supabase ? <SellWizard categories={categories} commission={settings.sellerCommissionRate} rentalCommission={settings.rentalCommissionRate ?? settings.sellerCommissionRate} /> : <SupabaseNotice what="Selling" />}</div>
    </>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckoutForm, type AddressRow } from "@/components/cart/CheckoutForm";
import { PageHeader, SupabaseNotice } from "@/components/ui";
import { getSettings } from "@/lib/data";
import { getSessionUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const { supabase, user } = await getSessionUser();
  if (supabase && !user) redirect("/login?next=/checkout");

  const settings = await getSettings();
  const addresses: AddressRow[] = [];
  if (supabase && user) {
    const { data } = await supabase.from("addresses").select("*").eq("user_id", user.id).order("is_default", { ascending: false }).order("created_at");
    addresses.push(...((data ?? []) as AddressRow[]));
  }

  return (
    <>
      <PageHeader eyebrow="Checkout" title="Almost yours." />
      <div className="shell">{supabase ? <CheckoutForm addresses={addresses} settings={settings} /> : <SupabaseNotice what="Checkout" />}</div>
    </>
  );
}

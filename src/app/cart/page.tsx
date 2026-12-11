import type { Metadata } from "next";
import { CartView } from "@/components/cart/CartView";
import { PageHeader } from "@/components/ui";
import { getSettings } from "@/lib/data";
import { getSessionUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your bag" };

export default async function CartPage() {
  const [settings, { user, supabase }] = await Promise.all([getSettings(), getSessionUser()]);
  return (
    <>
      <PageHeader eyebrow="Bag" title="Your bag." />
      <div className="shell">
        <CartView settings={settings} signedIn={!supabase || !!user} />
      </div>
    </>
  );
}

import type { Metadata } from "next";
import { CartView } from "@/components/cart/CartView";
import { PageHeader } from "@/components/ui";
import { getSettings } from "@/lib/data";

export const metadata: Metadata = { title: "Your bag" };

export default async function CartPage() {
  const settings = await getSettings();
  return (
    <>
      <PageHeader eyebrow="Bag" title="Your bag." />
      <div className="shell">
        <CartView settings={settings} />
      </div>
    </>
  );
}

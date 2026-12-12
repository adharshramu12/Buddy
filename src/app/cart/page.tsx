import type { Metadata } from "next";
import { CartView } from "@/components/cart/CartView";
import { PageHeader } from "@/components/ui";
import { getListings, getSettings } from "@/lib/data";
import type { CartLine } from "@/lib/cart";
import { getSessionUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your bag" };

export default async function CartPage() {
  const [settings, { user, supabase }, cheap] = await Promise.all([getSettings(), getSessionUser(), getListings({ sort: "price-asc" }, 40)]);
  // Books to suggest when the bag is a little short of free delivery.
  const suggestions: CartLine[] = cheap.map((l) => ({
    listingId: l.id,
    kind: l.mode === "rent" ? "rent" : "buy",
    mode: l.mode,
    title: l.title,
    author: l.author,
    price: l.price,
    rentalFee: l.rentalFee,
    rentalDays: l.rentalDays,
    deposit: l.deposit,
    condition: l.verifiedCondition,
    photo: l.photos[0] ?? null,
    isbn: l.isbn,
  }));
  return (
    <>
      <PageHeader eyebrow="Bag" title="Your bag." />
      <div className="shell">
        <CartView settings={settings} signedIn={!supabase || !!user} suggestions={suggestions} />
      </div>
    </>
  );
}

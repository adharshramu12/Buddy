import { AdminHeader } from "@/components/admin/ui";
import { HouseStockForm } from "@/components/admin/HouseStockForm";
import { requireStaff } from "@/lib/admin";
import { getCategories } from "@/lib/data";

export const metadata = { title: "Add stock" };

export default async function AddStock() {
  await requireStaff();
  const categories = await getCategories();
  return (
    <>
      <AdminHeader title="Add Book Bee stock" sub="Books we bought offline. They're checked in hand, so they go live as soon as you publish, sold by Book Bee." />
      <HouseStockForm categories={categories} />
    </>
  );
}

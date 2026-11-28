import { AdminHeader } from "@/components/admin/ui";
import { SettingsForm, type SettingsValues } from "@/components/admin/SettingsForm";
import { requireStaff } from "@/lib/admin";

export const metadata = { title: "Settings" };

export default async function AdminSettings() {
  const { supabase, profile } = await requireStaff();
  const { data } = await supabase
    .from("platform_settings")
    .select("seller_commission_rate, rental_commission_rate, platform_fee_rate, delivery_fee, free_delivery_over, late_fee_per_day")
    .eq("id", 1)
    .single();

  return (
    <>
      <AdminHeader title="Settings" sub="Business numbers that aren't final yet live here, not in code. Changes apply to new orders and are logged." />
      {data && <SettingsForm s={data as SettingsValues} canEdit={profile.role === "admin"} />}
    </>
  );
}

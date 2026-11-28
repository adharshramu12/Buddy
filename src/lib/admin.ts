import "server-only";
import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/supabase/server";

export type StaffRole = "verifier" | "admin";

/**
 * Gate for every /admin page and action. Customers get a 404 (we don't advertise
 * that the dashboard exists); signed-out visitors go to sign-in.
 */
export async function requireStaff() {
  const { supabase, user } = await getSessionUser();
  if (!supabase) notFound();
  if (!user) redirect("/login?next=/admin");
  const { data: profile } = await supabase.from("profiles").select("id, display_name, role").eq("id", user.id).single();
  if (!profile || (profile.role !== "admin" && profile.role !== "verifier")) notFound();
  return { supabase, user, profile: profile as { id: string; display_name: string | null; role: StaffRole } };
}

export const ORDER_STEPS = ["pending_payment", "confirmed", "packed", "out_for_delivery", "delivered"] as const;
export const ORDER_LABEL: Record<string, string> = {
  pending_payment: "Awaiting payment",
  confirmed: "Confirmed",
  packed: "Packed",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
export const NEXT_ORDER_STEP: Record<string, string | undefined> = {
  confirmed: "packed",
  packed: "out_for_delivery",
  out_for_delivery: "delivered",
};
export const RENTAL_LABEL: Record<string, string> = {
  awaiting_delivery: "Awaiting delivery",
  active: "With reader",
  overdue: "Overdue",
  return_requested: "Pickup requested",
  return_in_transit: "Coming back",
  inspecting: "Inspecting",
  completed: "Completed",
};

export const one = <T,>(x: T | T[] | null | undefined): T | undefined => (Array.isArray(x) ? x[0] : (x ?? undefined));

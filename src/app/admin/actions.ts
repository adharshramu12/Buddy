"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/admin";
import { bustCatalog } from "@/lib/upstash";
import { houseStockSchema, type HouseStockInput } from "@/lib/validation";

type Result = { ok: true } | { ok: false; error: string };

const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

async function done(error: { message: string } | null): Promise<Result> {
  if (!error) await bustCatalog();
  revalidatePath("/admin", "layout");
  revalidatePath("/explore");
  revalidatePath("/library");
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function verifyListing(input: {
  listingId: string;
  decision: "approved" | "rejected";
  condition: number | null;
  photosMatch: boolean;
  priceFair: boolean;
  notes: string;
}): Promise<Result> {
  const { supabase } = await requireStaff();
  if (!isUuid(input.listingId)) return { ok: false, error: "Unknown listing." };
  if (input.decision === "approved" && !(input.condition && input.condition >= 1 && input.condition <= 10)) {
    return { ok: false, error: "Set the verified condition (1–10) before approving." };
  }
  if (input.decision === "rejected" && !input.notes.trim()) {
    return { ok: false, error: "Tell the seller what to change." };
  }
  const { error } = await supabase.rpc("verify_listing", {
    p_listing: input.listingId,
    p_decision: input.decision,
    p_condition: input.condition,
    p_photos_match: input.photosMatch,
    p_price_fair: input.priceFair,
    p_notes: input.notes.trim() || null,
  });
  return done(error);
}

export async function advanceOrder(orderId: string, status: "packed" | "out_for_delivery" | "delivered", note?: string): Promise<Result> {
  const { supabase } = await requireStaff();
  if (!isUuid(orderId)) return { ok: false, error: "Unknown order." };
  const { error } = await supabase.rpc("advance_order", { p_order: orderId, p_status: status, p_note: note?.slice(0, 200) || null });
  return done(error);
}

export async function cancelOrderAdmin(orderId: string, reason: string): Promise<Result> {
  const { supabase } = await requireStaff();
  if (!isUuid(orderId)) return { ok: false, error: "Unknown order." };
  const { error } = await supabase.rpc("cancel_order", { p_order: orderId, p_reason: reason.slice(0, 200) || "Cancelled by Book Bee" });
  return done(error);
}

export async function receiveReturn(rentalId: string): Promise<Result> {
  const { supabase } = await requireStaff();
  if (!isUuid(rentalId)) return { ok: false, error: "Unknown rental." };
  const { error } = await supabase.rpc("receive_return", { p_rental: rentalId });
  return done(error);
}

export async function completeInspection(input: { rentalId: string; condition: number; deduction: number; notes: string }): Promise<Result> {
  const { supabase } = await requireStaff();
  if (!isUuid(input.rentalId)) return { ok: false, error: "Unknown rental." };
  if (!(input.condition >= 1 && input.condition <= 10)) return { ok: false, error: "Set the returned condition (1–10)." };
  if (!(input.deduction >= 0)) return { ok: false, error: "Deduction can't be negative." };
  if (input.deduction > 0 && !input.notes.trim()) return { ok: false, error: "Describe the damage so the reader knows why." };
  const { error } = await supabase.rpc("complete_inspection", {
    p_rental: input.rentalId,
    p_condition: input.condition,
    p_deduction: input.deduction,
    p_notes: input.notes.trim() || null,
  });
  return done(error);
}

export async function markPayoutsPaid(itemIds: string[], reference: string): Promise<Result> {
  const { supabase } = await requireStaff();
  const ids = itemIds.filter(isUuid).slice(0, 500);
  if (!ids.length) return { ok: false, error: "Nothing to pay." };
  if (!reference.trim()) return { ok: false, error: "Add the UPI / bank reference." };
  const { error } = await supabase.rpc("mark_payouts_paid", { p_items: ids, p_ref: reference.trim().slice(0, 80) });
  return done(error);
}

export async function resolveReport(reportId: string, action: "dismiss" | "unlist", note?: string): Promise<Result> {
  const { supabase } = await requireStaff();
  if (!isUuid(reportId) || !["dismiss", "unlist"].includes(action)) return { ok: false, error: "Unknown report." };
  const { error } = await supabase.rpc("resolve_report", { p_report: reportId, p_action: action, p_note: note?.trim().slice(0, 500) || null });
  return done(error);
}

export async function setUserRole(userId: string, role: "customer" | "verifier" | "admin"): Promise<Result> {
  const { supabase } = await requireStaff();
  if (!isUuid(userId)) return { ok: false, error: "Unknown user." };
  const { error } = await supabase.rpc("set_user_role", { p_user: userId, p_role: role });
  return done(error);
}

export async function updateSettings(_: unknown, form: FormData): Promise<Result> {
  const { supabase, profile } = await requireStaff();
  if (profile.role !== "admin") return { ok: false, error: "Only admins can change settings." };
  const pct = (k: string) => Number(form.get(k)) / 100;
  const amt = (k: string) => Number(form.get(k));
  const row = {
    seller_commission_rate: pct("seller_commission"),
    rental_commission_rate: pct("rental_commission"),
    platform_fee_rate: pct("platform_fee"),
    delivery_fee: amt("delivery_fee"),
    free_delivery_over: amt("free_delivery_over"),
    late_fee_per_day: amt("late_fee"),
  };
  for (const [k, v] of Object.entries(row)) {
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `Check ${k.replaceAll("_", " ")}.` };
    if (k.endsWith("rate") && v > 0.9) return { ok: false, error: "Percentages must be under 90%." };
  }
  const { error } = await supabase.from("platform_settings").update(row).eq("id", 1);
  return done(error);
}

/** Books Book Bee bought offline: checked in hand, so they go straight onto the shelf. */
export async function addHouseStock(input: HouseStockInput): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const { supabase, user } = await requireStaff();
  const parsed = houseStockSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const i = parsed.data;
  if (!i.photos.every((p) => p.path.startsWith(`${user.id}/`))) return { ok: false, error: "Please upload the photos again." };
  const args = {
    p_title: i.title,
    p_author: i.author,
    p_isbn: i.isbn,
    p_category: i.category,
    p_description: i.description,
    p_mode: i.mode,
    p_price: i.mode === "rent" ? null : i.price,
    p_rental_fee: i.mode === "buy" ? null : i.rentalFee,
    p_rental_days: i.mode === "buy" ? null : i.rentalDays,
    p_deposit: i.mode === "buy" ? null : i.deposit,
    p_condition: i.condition,
    p_condition_notes: i.conditionNotes,
    p_condition_report: i.conditionReport,
    p_photos: i.photos,
    p_cost: i.cost,
    p_acquired_from: i.acquiredFrom,
    p_notes: i.notes,
  };
  let { data, error } = await supabase.rpc("add_house_stock_v2", { ...args, p_original_price: i.originalPrice });
  if (error?.code === "PGRST202") ({ data, error } = await supabase.rpc("add_house_stock", args));
  const r = await done(error);
  return r.ok ? { ok: true, id: data as string } : r;
}
/* ------------------------------------------------------------------ support desk */

export async function staffReplyTicket(input: { ticketId: string; body: string; internal?: boolean }): Promise<Result> {
  const { supabase } = await requireStaff();
  if (!isUuid(input.ticketId)) return { ok: false, error: "Unknown request." };
  const body = input.body?.trim().slice(0, 4000);
  if (!body) return { ok: false, error: "Write a message first." };
  const { error } = await supabase.rpc("reply_to_ticket", { p_ticket: input.ticketId, p_body: body, p_internal: !!input.internal });
  revalidatePath("/admin/support", "layout");
  return error ? { ok: false, error: error.message } : { ok: true };
}

const TICKET_STATUS = ["open", "in_progress", "waiting_customer", "resolved", "closed"];
const TICKET_PRIORITY = ["low", "normal", "high", "urgent"];

export async function updateTicket(input: {
  ticketId: string;
  status?: string;
  priority?: string;
  assign?: "me" | "none";
  resolution?: string;
}): Promise<Result> {
  const { supabase, user } = await requireStaff();
  if (!isUuid(input.ticketId)) return { ok: false, error: "Unknown request." };
  if (input.status && !TICKET_STATUS.includes(input.status)) return { ok: false, error: "Unknown status." };
  if (input.priority && !TICKET_PRIORITY.includes(input.priority)) return { ok: false, error: "Unknown priority." };
  if (input.status && ["resolved", "closed"].includes(input.status) && !input.resolution?.trim()) {
    return { ok: false, error: "Add a short resolution note before resolving." };
  }
  const { error } = await supabase.rpc("update_ticket", {
    p_ticket: input.ticketId,
    p_status: input.status ?? null,
    p_priority: input.priority ?? null,
    p_assign: input.assign === "me" ? user.id : null,
    p_resolution: input.resolution?.trim().slice(0, 2000) || null,
    p_unassign: input.assign === "none",
  });
  revalidatePath("/admin", "layout");
  return error ? { ok: false, error: error.message } : { ok: true };
}
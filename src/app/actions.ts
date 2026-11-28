"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { CartKind, ListingMode } from "@/lib/types";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const NOT_CONNECTED = "Book Bee's database isn't connected yet. Add your Supabase keys to .env.local.";

async function authed() {
  const supabase = await createClient();
  if (!supabase) return { supabase: null, user: null, error: NOT_CONNECTED } as const;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { supabase, user: null, error: "Please sign in first." } as const;
  return { supabase, user: data.user, error: null } as const;
}

const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

/* -------------------------------------------------------------- checkout */

export async function quoteOrder(lines: { listingId: string; kind: CartKind }[]) {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data } = await supabase.rpc("quote_order", {
    p_lines: lines.filter((l) => isUuid(l.listingId)).map((l) => ({ listing_id: l.listingId, kind: l.kind })),
  });
  return data?.[0] ?? null;
}

export async function placeOrder(input: {
  lines: { listingId: string; kind: CartKind }[];
  addressId: string;
  method: "upi" | "card" | "netbanking" | "cod";
}): Promise<Result<string>> {
  const { supabase, error } = await authed();
  if (!supabase || error) return { ok: false, error: error! };
  if (!isUuid(input.addressId)) return { ok: false, error: "Choose a delivery address." };
  if (!["upi", "card", "netbanking", "cod"].includes(input.method)) return { ok: false, error: "Choose a payment method." };
  const lines = input.lines.filter((l) => isUuid(l.listingId) && (l.kind === "buy" || l.kind === "rent"));
  if (!lines.length) return { ok: false, error: "Your bag is empty." };

  const { data, error: rpcError } = await supabase.rpc("place_order", {
    p_lines: lines.map((l) => ({ listing_id: l.listingId, kind: l.kind })),
    p_address: input.addressId,
    p_method: input.method,
  });
  if (rpcError) return { ok: false, error: rpcError.message };
  revalidatePath("/library");
  revalidatePath("/explore");
  return { ok: true, data: data as string };
}

export async function addAddress(_: unknown, form: FormData): Promise<Result<string>> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const get = (k: string) => form.get(k)?.toString().trim() ?? "";
  const row = {
    user_id: user.id,
    label: get("label") || "Home",
    recipient: get("recipient"),
    phone: get("phone"),
    line1: get("line1"),
    line2: get("line2") || null,
    landmark: get("landmark") || null,
    city: get("city") || "Vijayawada",
    pincode: get("pincode"),
    is_default: form.get("is_default") === "on",
  };
  if (!row.recipient || !row.line1) return { ok: false, error: "Name and address line are required." };
  if (!/^[6-9]\d{9}$/.test(row.phone.replace(/\D/g, "").slice(-10))) return { ok: false, error: "Enter a 10-digit Indian mobile number." };
  if (!/^[1-9]\d{5}$/.test(row.pincode)) return { ok: false, error: "Enter a valid 6-digit PIN code." };
  const { data, error: e } = await supabase.from("addresses").insert(row).select("id").single();
  if (e) return { ok: false, error: e.message };
  revalidatePath("/checkout");
  revalidatePath("/profile");
  return { ok: true, data: data.id };
}

export async function deleteAddress(id: string) {
  const { supabase } = await authed();
  if (!supabase || !isUuid(id)) return;
  await supabase.from("addresses").delete().eq("id", id);
  revalidatePath("/profile");
}

/* -------------------------------------------------------------- selling */

export interface ListingInput {
  title: string;
  author: string;
  isbn: string;
  category: string;
  description: string;
  mode: ListingMode;
  price: number | null;
  rentalFee: number | null;
  rentalDays: number | null;
  deposit: number | null;
  condition: number;
  conditionNotes: string;
  photos: string[];
}

function validateListing(i: ListingInput): string | null {
  if (!i.title.trim() || i.title.length > 300) return "Add the book's title.";
  if (!i.author.trim() || i.author.length > 200) return "Add the author.";
  if (i.isbn && !/^[0-9Xx-]{10,17}$/.test(i.isbn.trim())) return "That ISBN doesn't look right. Use 10 or 13 digits.";
  if (!i.category) return "Choose a category.";
  if (!(i.condition >= 1 && i.condition <= 10)) return "Rate the condition from 1 to 10.";
  if (i.mode !== "rent" && !(Number(i.price) > 0)) return "Set a selling price.";
  if (i.mode !== "buy") {
    if (!(Number(i.rentalFee) > 0)) return "Set a rental fee.";
    if (!(Number(i.rentalDays) >= 3)) return "Rental duration should be at least 3 days.";
    if (!(Number(i.deposit) >= 0) || i.deposit === null) return "Set a refundable deposit.";
  }
  if (!i.photos.length) return "Add at least one photo.";
  return null;
}

export async function submitListing(input: ListingInput): Promise<Result<string>> {
  const { supabase, error } = await authed();
  if (!supabase || error) return { ok: false, error: error! };
  const invalid = validateListing(input);
  if (invalid) return { ok: false, error: invalid };
  const { data, error: e } = await supabase.rpc("submit_listing", {
    p_title: input.title,
    p_author: input.author,
    p_isbn: input.isbn,
    p_category: input.category,
    p_description: input.description,
    p_mode: input.mode,
    p_price: input.price,
    p_rental_fee: input.rentalFee,
    p_rental_days: input.rentalDays,
    p_deposit: input.deposit,
    p_condition: input.condition,
    p_condition_notes: input.conditionNotes,
    p_photos: input.photos,
  });
  if (e) return { ok: false, error: e.message };
  revalidatePath("/sell/listings");
  return { ok: true, data: data as string };
}

/** Edit a rejected listing's terms and send it back to the verification queue. */
export async function resubmitListing(id: string, input: Pick<ListingInput, "mode" | "price" | "rentalFee" | "rentalDays" | "deposit" | "condition" | "conditionNotes">): Promise<Result> {
  const { supabase, error } = await authed();
  if (!supabase || error) return { ok: false, error: error! };
  if (!isUuid(id)) return { ok: false, error: "Unknown listing." };
  const { error: e1 } = await supabase
    .from("listings")
    .update({
      mode: input.mode,
      price: input.mode === "rent" ? null : input.price,
      rental_fee: input.mode === "buy" ? null : input.rentalFee,
      rental_days: input.mode === "buy" ? null : input.rentalDays,
      deposit: input.mode === "buy" ? null : input.deposit,
      seller_condition: input.condition,
      condition_notes: input.conditionNotes,
    })
    .eq("id", id);
  if (e1) return { ok: false, error: e1.message };
  const { error: e2 } = await supabase.rpc("resubmit_listing", { p_listing: id });
  if (e2) return { ok: false, error: e2.message };
  revalidatePath("/sell/listings");
  return { ok: true };
}

/** Customer cancels their own order. The database only allows it before the order is packed. */
export async function cancelOrder(orderId: string): Promise<Result> {
  const { supabase, error } = await authed();
  if (!supabase || error) return { ok: false, error: error! };
  if (!isUuid(orderId)) return { ok: false, error: "Unknown order." };
  const { error: e } = await supabase.rpc("cancel_order", { p_order: orderId, p_reason: "Cancelled by you" });
  if (e) return { ok: false, error: e.message };
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/library");
  revalidatePath("/explore");
  return { ok: true };
}

/* -------------------------------------------------------------- rentals & reviews */

export async function requestReturn(rentalId: string, slot: string): Promise<Result> {
  const { supabase, error } = await authed();
  if (!supabase || error) return { ok: false, error: error! };
  const { error: e } = await supabase.rpc("request_return", { p_rental: rentalId, p_slot: slot.slice(0, 80) });
  if (e) return { ok: false, error: e.message };
  revalidatePath("/library");
  return { ok: true };
}

export async function addReview(input: { orderItemId: string; sellerId: string; rating: number; body: string }): Promise<Result> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  if (!(input.rating >= 1 && input.rating <= 10)) return { ok: false, error: "Pick a rating from 1 to 10." };
  const { error: e } = await supabase.from("reviews").insert({
    order_item_id: input.orderItemId,
    seller_id: input.sellerId,
    reviewer_id: user.id,
    rating: Math.round(input.rating),
    body: input.body.slice(0, 1500),
  });
  if (e) return { ok: false, error: e.code === "23505" ? "You've already reviewed this one." : "Reviews open once the order is delivered." };
  revalidatePath("/library");
  return { ok: true };
}

/* -------------------------------------------------------------- account */

export async function updateProfile(_: unknown, form: FormData): Promise<Result> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const { error: e } = await supabase
    .from("profiles")
    .update({
      display_name: form.get("display_name")?.toString().trim().slice(0, 80) || null,
      phone: form.get("phone")?.toString().trim().slice(0, 20) || null,
      city: form.get("city")?.toString().trim().slice(0, 80) || null,
    })
    .eq("id", user.id);
  if (e) return { ok: false, error: e.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Saves the welcome-screen answers and marks the account as onboarded (or just skips). */
export async function completeOnboarding(input: { name: string; phone: string; area: string; interests: string[]; skip?: boolean }): Promise<Result> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const phone = input.phone.replace(/\D/g, "").slice(-10);
  if (!input.skip) {
    if (!input.name.trim()) return { ok: false, error: "What should we call you?" };
    if (phone && !/^[6-9]\d{9}$/.test(phone)) return { ok: false, error: "Enter a 10-digit mobile number, or leave it blank." };
  }
  const patch: Record<string, unknown> = { onboarded_at: new Date().toISOString() };
  if (!input.skip) {
    patch.display_name = input.name.trim().slice(0, 80);
    patch.phone = phone || null;
    patch.area = input.area.slice(0, 80) || null;
    patch.city = input.area ? `${input.area}, Vijayawada` : "Vijayawada";
    patch.interests = input.interests.slice(0, 20).map((s) => s.slice(0, 40));
  }
  const { error: e } = await supabase.from("profiles").update(patch).eq("id", user.id);
  if (e) return { ok: false, error: e.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function markNotificationsRead() {
  const { supabase, user } = await authed();
  if (!supabase || !user) return;
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null).eq("user_id", user.id);
  revalidatePath("/profile");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase?.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

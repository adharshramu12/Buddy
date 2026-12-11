"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { bustCatalog, cached, clientIp, rateLimit } from "@/lib/upstash";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { log } from "@/lib/log";
import { ticketAlert } from "@/lib/telegram";
import { SERVICE_AREA, isServiceablePin } from "@/lib/site";
import { getListings } from "@/lib/data";
import type { Listing } from "@/lib/types";
import {
  addressSchema,
  cartLinesSchema,
  firstError,
  listingSchema,
  onboardingSchema,
  placeOrderSchema,
  profileSchema,
  resubmitSchema,
  returnSchema,
  reportSchema,
  reviewSchema,
  ticketReplySchema,
  ticketSchema,
  uuid,
  type ListingInput,
} from "@/lib/validation";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const NOT_CONNECTED = "Book Bee's database isn't connected yet. Add your Supabase keys to .env.local.";

async function authed() {
  const { supabase, user } = await getSessionUser();
  if (!supabase) return { supabase: null, user: null, error: NOT_CONNECTED } as const;
  if (!user) return { supabase, user: null, error: "Please sign in first." } as const;
  return { supabase, user, error: null } as const;
}

/**
 * Turn a database error into something safe to show. Business-rule errors raised by our
 * own functions (P0001 / P0429) carry readable messages; anything else is logged and
 * replaced with a generic message so internals never leak to the browser.
 */
function dbError(action: string, e: { code?: string; message: string }): { ok: false; error: string } {
  if (e.code === "P0001" || e.code === "P0429") return { ok: false, error: e.message };
  if (e.code === "23505") return { ok: false, error: "That already exists." };
  log.error("db_error", { action, code: e.code, message: e.message });
  return { ok: false, error: "Something went wrong on our side. Please try again." };
}

/** Per IP + user throttle for writes (Upstash). The database enforces its own per-user limits too. */
async function throttle(userId: string): Promise<{ ok: false; error: string } | null> {
  const ip = clientIp(await headers());
  const r = await rateLimit("write", `${ip}:${userId}`);
  return r.ok ? null : { ok: false, error: "You're doing that too often. Please wait a few minutes and try again." };
}

/* -------------------------------------------------------------- checkout */

export async function quoteOrder(lines: unknown) {
  const supabase = await createClient();
  const parsed = cartLinesSchema.safeParse(lines);
  if (!supabase || !parsed.success) return null;
  const { data } = await supabase.rpc("quote_order", { p_lines: parsed.data.map((l) => ({ listing_id: l.listingId, kind: l.kind })) });
  return data?.[0] ?? null;
}

export async function placeOrder(input: unknown): Promise<Result<string>> {
  const { supabase, user, error } = await authed();
  if (!supabase || error) return { ok: false, error: error! };
  const parsed = placeOrderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { lines, addressId, method } = parsed.data;
  const slow = await throttle(user!.id);
  if (slow) return slow;

  // Saved addresses may predate the delivery-area rule: check before taking the order.
  const { data: address } = await supabase.from("addresses").select("pincode").eq("id", addressId).eq("user_id", user!.id).maybeSingle();
  if (!address) return { ok: false, error: "Choose a delivery address." };
  if (!isServiceablePin(address.pincode)) return { ok: false, error: `We don't deliver to PIN ${address.pincode} yet. Book Bee currently delivers in ${SERVICE_AREA}.` };

  const { data, error: e } = await supabase.rpc("place_order", {
    p_lines: lines.map((l) => ({ listing_id: l.listingId, kind: l.kind })),
    p_address: addressId,
    p_method: method,
  });
  if (e) return dbError("place_order", e);
  log.info("order_placed", { order: data, user: user!.id, items: lines.length, method });
  await bustCatalog();
  revalidatePath("/library");
  revalidatePath("/explore");
  return { ok: true, data: data as string };
}

export async function addAddress(_: unknown, form: FormData): Promise<Result<string>> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const parsed = addressSchema.safeParse({
    label: form.get("label")?.toString() ?? "",
    recipient: form.get("recipient")?.toString() ?? "",
    phone: form.get("phone")?.toString() ?? "",
    line1: form.get("line1")?.toString() ?? "",
    line2: form.get("line2")?.toString() ?? "",
    landmark: form.get("landmark")?.toString() ?? "",
    city: form.get("city")?.toString() ?? "",
    pincode: form.get("pincode")?.toString() ?? "",
    is_default: form.get("is_default") === "on",
  });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const slow = await throttle(user.id);
  if (slow) return slow;
  const { data, error: e } = await supabase
    .from("addresses")
    .insert({ ...parsed.data, user_id: user.id })
    .select("id")
    .single();
  if (e) return dbError("add_address", e);
  revalidatePath("/checkout");
  revalidatePath("/profile");
  return { ok: true, data: data.id };
}

export async function deleteAddress(id: string) {
  const { supabase } = await authed();
  if (!supabase || !uuid.safeParse(id).success) return;
  await supabase.from("addresses").delete().eq("id", id);
  revalidatePath("/profile");
}

/* -------------------------------------------------------------- selling */

export type { ListingInput };

export async function submitListing(input: ListingInput): Promise<Result<string>> {
  const { supabase, user, error } = await authed();
  if (!supabase || error) return { ok: false, error: error! };
  const parsed = listingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const i = parsed.data;
  const slow = await throttle(user!.id);
  if (slow) return slow;
  // Photos must live in this seller's own folder of the private bucket. The database re-checks
  // that every file exists, belongs to this seller and isn't reused from another listing.
  if (!i.photos.every((p) => p.path.startsWith(`${user!.id}/`))) return { ok: false, error: "Please upload the photos again." };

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
  };
  // v3 also stores the cover price. Until migration 1000 is run, fall back to v2.
  let { data, error: e } = await supabase.rpc("submit_listing_v3", { ...args, p_original_price: i.originalPrice });
  if (e?.code === "PGRST202") ({ data, error: e } = await supabase.rpc("submit_listing_v2", args));
  if (e) return dbError("submit_listing", e);
  log.info("listing_submitted", { listing: data, user: user!.id });
  revalidatePath("/sell/listings");
  return { ok: true, data: data as string };
}

/** Edit a rejected listing's terms and send it back to the verification queue. */
export async function resubmitListing(id: string, input: unknown): Promise<Result> {
  const { supabase, error } = await authed();
  if (!supabase || error) return { ok: false, error: error! };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Unknown listing." };
  const parsed = resubmitSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const i = parsed.data;
  // Clients can't write the listings table directly: the database function checks ownership and status.
  const args = {
    p_listing: id,
    p_mode: i.mode,
    p_price: i.mode === "rent" ? null : i.price,
    p_rental_fee: i.mode === "buy" ? null : i.rentalFee,
    p_rental_days: i.mode === "buy" ? null : i.rentalDays,
    p_deposit: i.mode === "buy" ? null : i.deposit,
    p_condition: i.condition,
    p_condition_notes: i.conditionNotes,
    p_condition_report: i.conditionReport ?? null,
  };
  let { error: e2 } = await supabase.rpc("resubmit_listing_v3", { ...args, p_original_price: i.originalPrice });
  if (e2?.code === "PGRST202") ({ error: e2 } = await supabase.rpc("resubmit_listing_v2", args));
  if (e2) return dbError("resubmit_listing", e2);
  revalidatePath("/sell/listings");
  return { ok: true };
}

/** Customer cancels their own order. The database only allows it before the order is packed. */
export async function cancelOrder(orderId: string): Promise<Result> {
  const { supabase, error } = await authed();
  if (!supabase || error) return { ok: false, error: error! };
  if (!uuid.safeParse(orderId).success) return { ok: false, error: "Unknown order." };
  const { error: e } = await supabase.rpc("cancel_order", { p_order: orderId, p_reason: "Cancelled by you" });
  if (e) return dbError("cancel_order", e);
  await bustCatalog();
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/library");
  revalidatePath("/explore");
  return { ok: true };
}

/* -------------------------------------------------------------- rentals & reviews */

export async function requestReturn(rentalId: string, slot: string): Promise<Result> {
  const { supabase, error } = await authed();
  if (!supabase || error) return { ok: false, error: error! };
  const parsed = returnSchema.safeParse({ rentalId, slot });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error: e } = await supabase.rpc("request_return", { p_rental: parsed.data.rentalId, p_slot: parsed.data.slot });
  if (e) return dbError("request_return", e);
  revalidatePath("/library");
  return { ok: true };
}

export async function addReview(input: unknown): Promise<Result> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const r = parsed.data;
  const slow = await throttle(user.id);
  if (slow) return slow;
  const { error: e } = await supabase.from("reviews").insert({
    order_item_id: r.orderItemId,
    seller_id: r.sellerId,
    reviewer_id: user.id,
    rating: r.rating,
    body: r.body,
  });
  if (e?.code === "23505") return { ok: false, error: "You've already reviewed this one." };
  if (e?.code === "42501") return { ok: false, error: "Reviews open once the order is delivered." };
  if (e) return dbError("add_review", e);
  revalidatePath("/library");
  return { ok: true };
}

/* -------------------------------------------------------------- ISBN look-up */

export interface IsbnInfo {
  title: string;
  author: string;
  publishYear: string | null;
  pages: number | null;
  cover: string | null;
}

/** Fill title/author from Open Library when a seller enters an ISBN. Cached; rate-limited per user. */
export async function lookupIsbn(raw: string): Promise<Result<IsbnInfo>> {
  const { user, error } = await authed();
  if (!user) return { ok: false, error: error! };
  const isbn = raw.replace(/[^0-9Xx]/g, "").toUpperCase();
  if (isbn.length !== 10 && isbn.length !== 13) return { ok: false, error: "Enter a 10 or 13 digit ISBN." };
  const limited = await rateLimit("lookup", user.id);
  if (!limited.ok) return { ok: false, error: "Too many look-ups. Please wait a few minutes." };

  const info = await cached<IsbnInfo | null>(
    `isbn:${isbn}`,
    60 * 60 * 24 * 30,
    async () => {
      try {
        const res = await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`, {
          headers: { "User-Agent": "BookBee/1.0 (book marketplace)" },
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return null;
        const json = (await res.json()) as Record<string, { title?: string; authors?: { name: string }[]; publish_date?: string; number_of_pages?: number; cover?: { large?: string; medium?: string } }>;
        const b = json[`ISBN:${isbn}`];
        if (!b?.title) return null;
        return {
          title: b.title.slice(0, 300),
          author: (b.authors ?? []).map((a) => a.name).join(", ").slice(0, 200),
          publishYear: b.publish_date?.match(/\d{4}/)?.[0] ?? null,
          pages: b.number_of_pages ?? null,
          cover: b.cover?.large ?? b.cover?.medium ?? null,
        };
      } catch (e) {
        log.warn("isbn_lookup_failed", { isbn, message: e instanceof Error ? e.message : String(e) });
        return null;
      }
    },
    (v) => v !== null,
  );
  return info ? { ok: true, data: info } : { ok: false, error: "We couldn't find that ISBN. You can type the details in." };
}

/* -------------------------------------------------------------- account */

export async function updateProfile(_: unknown, form: FormData): Promise<Result> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const parsed = profileSchema.safeParse({
    display_name: form.get("display_name")?.toString(),
    phone: form.get("phone")?.toString(),
    city: form.get("city")?.toString(),
  });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error: e } = await supabase.from("profiles").update(parsed.data).eq("id", user.id);
  if (e) return dbError("update_profile", e);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Saves the welcome-screen answers and marks the account as onboarded (or just skips). */
export async function completeOnboarding(input: unknown): Promise<Result> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const i = parsed.data;
  if (!i.skip) {
    if (!i.name) return { ok: false, error: "What should we call you?" };
    if (i.phone && !/^[6-9]\d{9}$/.test(i.phone)) return { ok: false, error: "Enter a 10-digit mobile number, or leave it blank." };
  }
  const patch: Record<string, unknown> = { onboarded_at: new Date().toISOString() };
  if (!i.skip) {
    patch.display_name = i.name;
    patch.phone = i.phone || null;
    patch.area = i.area || null;
    patch.city = i.area ? `${i.area}, Vijayawada` : "Vijayawada";
    patch.interests = i.interests;
  }
  const { error: e } = await supabase.from("profiles").update(patch).eq("id", user.id);
  if (e) return dbError("onboarding", e);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Where Book Bee sends a seller's payouts. Visible only to the seller and Book Bee staff. */
export async function savePayoutUpi(_: unknown, form: FormData): Promise<Result> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const upi = (form.get("upi")?.toString() ?? "").trim();
  if (upi && !/^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/.test(upi)) return { ok: false, error: "That doesn't look like a UPI ID (e.g. name@okaxis)." };
  const { error: e } = await supabase.from("profiles").update({ payout_upi: upi || null }).eq("id", user.id);
  if (e) return dbError("save_payout_upi", e);
  revalidatePath("/sell/earnings");
  return { ok: true };
}

/* -------------------------------------------------------------- saved books */

/** Fresh data for the ids a reader saved on their device. Ids no longer on sale are reported back so the page can say so. */
export async function getSavedListings(ids: unknown): Promise<{ listings: Listing[]; gone: string[] }> {
  const parsed = uuid.array().max(60).safeParse(ids);
  if (!parsed.success || !parsed.data.length) return { listings: [], gone: [] };
  const catalogue = await getListings({}, 500);
  const byId = new Map(catalogue.map((l) => [l.id, l]));
  return {
    listings: parsed.data.map((id) => byId.get(id)).filter((l): l is Listing => !!l),
    gone: parsed.data.filter((id) => !byId.has(id)),
  };
}

/* -------------------------------------------------------------- trust & safety */

/** Flag a listing for Book Bee staff. The reporter's identity is never shown to the seller. */
export async function reportListing(input: unknown): Promise<Result> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const slow = await throttle(user.id);
  if (slow) return slow;
  const { listingId, reason, note } = parsed.data;
  const { error: e } = await supabase.from("listing_reports").insert({ listing_id: listingId, reporter_id: user.id, reason, note });
  if (e?.code === "23505") return { ok: true }; // already reported and still open
  if (e?.code === "42P01") return { ok: false, error: "Reporting isn't switched on yet. Please contact support instead." };
  if (e) return dbError("report_listing", e);
  log.info("listing_reported", { listing: listingId, reason });
  return { ok: true };
}

/* -------------------------------------------------------------- data rights (DPDP Act 2023) */

/**
 * Right to erasure. The database anonymises the account (orders are kept for accounting),
 * disables sign-in and refuses while an order, rental or payout is still open.
 */
export async function deleteAccount(confirmation: string): Promise<Result> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  if (confirmation.trim().toUpperCase() !== "DELETE") return { ok: false, error: "Type DELETE to confirm." };
  const slow = await throttle(user.id);
  if (slow) return slow;
  const { error: e } = await supabase.rpc("delete_my_account");
  if (e?.code === "PGRST202" || e?.code === "42883") return { ok: false, error: "Account deletion isn't switched on yet. Please contact support and we'll do it for you." };
  if (e) return dbError("delete_account", e);
  log.info("account_deleted", { user: user.id });
  await supabase.auth.signOut();
  await bustCatalog();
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

/* -------------------------------------------------------------- support desk */

/** A reader opens a help request (complaint, return, refund, delivery problem…). The team gets a Telegram alert. */
export async function createTicket(input: unknown): Promise<Result<string>> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const parsed = ticketSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const slow = await throttle(user.id);
  if (slow) return slow;
  const t = parsed.data;
  const { data, error: e } = await supabase.rpc("create_support_ticket", {
    p_category: t.category,
    p_subject: t.subject,
    p_description: t.description,
    p_order: t.orderId ?? null,
    p_listing: null,
    p_phone: t.phone || null,
    p_priority: ["not_as_described", "payment", "refund"].includes(t.category) ? "high" : "normal",
    p_source: t.orderId ? "order" : "web",
    p_conversation: null,
    p_token: null,
  });
  if (e?.code === "PGRST202" || e?.code === "42883") return { ok: false, error: "Help requests aren't switched on yet. Please use the Contact page." };
  if (e) return dbError("create_ticket", e);
  const created = data as { code: string };

  const [{ data: profile }, order] = await Promise.all([
    supabase.from("profiles").select("display_name, phone").eq("id", user.id).maybeSingle(),
    t.orderId ? supabase.from("orders").select("code").eq("id", t.orderId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  await ticketAlert({
    code: created.code,
    category: t.category,
    priority: ["not_as_described", "payment", "refund"].includes(t.category) ? "high" : "normal",
    source: t.orderId ? "order" : "web",
    subject: t.subject,
    description: t.description,
    name: profile?.display_name ?? null,
    phone: t.phone || profile?.phone || null,
    email: user.email ?? null,
    orderCode: (order.data as { code: string } | null)?.code ?? null,
    signedIn: true,
  });
  log.info("ticket_created", { code: created.code, category: t.category });
  revalidatePath("/support");
  return { ok: true, data: created.code };
}

export async function replyToTicket(input: unknown): Promise<Result> {
  const { supabase, user, error } = await authed();
  if (!supabase || !user) return { ok: false, error: error! };
  const parsed = ticketReplySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error: e } = await supabase.rpc("reply_to_ticket", { p_ticket: parsed.data.ticketId, p_body: parsed.data.body, p_internal: false });
  if (e) return dbError("reply_ticket", e);
  revalidatePath("/support", "layout");
  return { ok: true };
}
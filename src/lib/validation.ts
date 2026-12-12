import { SERVICE_AREA, isServiceablePin } from "./site";
import { z } from "zod";
import { TICKET_CATEGORIES } from "./support";

/*
 * One source of truth for input rules. Server actions parse every payload with
 * these schemas before touching the database; the database re-checks the
 * critical rules (constraints, RPCs) as a second line of defence.
 */

const text = (max: number) => z.string().trim().max(max);
const rupees = z.coerce.number().int("Use whole rupees.").min(1, "Must be at least ₹1.").max(100000, "That's more than we allow.");

export const uuid = z.uuid({ message: "Unknown item." });

/* ------------------------------------------------------------------ listings */

/**
 * The 10 photos every seller takes. Order and keys must match submit_listing_v2() in
 * supabase/migrations/20261211000700_listing_quality.sql.
 */
export const PHOTO_SLOTS = [
  { key: "front", label: "Front cover", hint: "The whole cover, straight on" },
  { key: "back", label: "Back cover", hint: "Barcode and blurb visible" },
  { key: "spine", label: "Spine", hint: "Shows creases and wear" },
  { key: "edges", label: "Page edges", hint: "Closed, from the side: shows stains and yellowing" },
  { key: "first_page", label: "First page", hint: "Inside the front cover" },
  { key: "copyright", label: "Edition page", hint: "The copyright and edition details" },
  { key: "middle", label: "A middle page", hint: "Open it about halfway" },
  { key: "last_page", label: "Last page", hint: "Inside the back cover" },
  { key: "damage", label: "Marks or damage", hint: "Close-up of any tear, writing or stain (any page if none)" },
  { key: "open_flat", label: "Open flat", hint: "Open, from above: shows the binding" },
] as const;
export type PhotoSlot = (typeof PHOTO_SLOTS)[number]["key"];
const slotKeys = PHOTO_SLOTS.map((s) => s.key) as [PhotoSlot, ...PhotoSlot[]];

/** Uploads live at "<user id>/<random id>.<ext>" in the private listing-photos bucket. */
export const PHOTO_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/;
const photoPath = z.string().regex(PHOTO_PATH, "Please upload the photos again.");

/** The seller's declaration. Must match valid_condition_report() in the database. */
export const conditionReportSchema = z.object({
  pages_complete: z.literal(true, { error: "Books with missing pages can't be listed on Book Bee." }),
  torn_pages: z.enum(["none", "few", "many"], { error: "Tell us about torn pages." }),
  writing: z.enum(["none", "some", "heavy"], { error: "Tell us about writing or highlighting." }),
  binding: z.enum(["tight", "loose", "broken"], { error: "Tell us how the binding holds up." }),
  cover: z.enum(["clean", "worn", "damaged"], { error: "Tell us about the cover." }),
  water_damage: z.boolean({ error: "Tell us about water damage." }),
  stains_or_smell: z.boolean({ error: "Tell us about stains or smell." }),
  honesty_confirmed: z.literal(true, { error: "Please confirm the checklist is accurate." }),
});
export type ConditionReport = z.infer<typeof conditionReportSchema>;

const terms = {
  mode: z.enum(["buy", "rent", "both"]),
  price: rupees.nullable(),
  rentalFee: rupees.nullable(),
  rentalDays: z.coerce.number().int().min(3, "Rental duration should be at least 3 days.").max(365, "Keep rentals under a year.").nullable(),
  deposit: z.coerce.number().int().min(0, "Deposit can't be negative.").max(100000).nullable(),
  condition: z.coerce.number().int().min(1, "Rate the condition from 1 to 10.").max(10, "Rate the condition from 1 to 10."),
  conditionNotes: text(400).default(""),
  /** Cover price (MRP) printed on the book: the anchor for the price guide. */
  originalPrice: z.coerce
    .number()
    .int("Use whole rupees.")
    .min(10, "That cover price looks too low.")
    .max(100000, "That's more than we allow.")
    .nullable()
    .default(null),
};

function termsComplete(
  v: { mode: string; price: number | null; rentalFee: number | null; rentalDays: number | null; deposit: number | null; originalPrice?: number | null },
  ctx: z.RefinementCtx,
) {
  const cover = v.originalPrice ?? null;
  if (cover !== null && v.mode !== "rent" && v.price !== null && v.price > cover) {
    ctx.addIssue({ code: "custom", message: `A used copy can't cost more than its cover price (₹${cover}).`, path: ["price"] });
  }
  if (cover !== null && v.mode !== "buy" && v.rentalFee !== null && v.rentalFee > cover) {
    ctx.addIssue({ code: "custom", message: "The rental fee can't be more than the cover price.", path: ["rentalFee"] });
  }
  if (v.mode !== "rent" && v.price === null) ctx.addIssue({ code: "custom", message: "Set a selling price.", path: ["price"] });
  if (v.mode !== "buy") {
    if (v.rentalFee === null) ctx.addIssue({ code: "custom", message: "Set a rental fee.", path: ["rentalFee"] });
    if (v.rentalDays === null) ctx.addIssue({ code: "custom", message: "Set the rental duration.", path: ["rentalDays"] });
    if (v.deposit === null) ctx.addIssue({ code: "custom", message: "Set a refundable deposit.", path: ["deposit"] });
  }
}

const bookDetails = {
  title: text(300).min(1, "Add the book's title."),
  author: text(200).min(1, "Add the author."),
  isbn: text(17)
    .refine((v) => v === "" || /^[0-9Xx-]{10,17}$/.test(v), "That ISBN doesn't look right. Use 10 or 13 digits.")
    .default(""),
  category: text(60).min(1, "Choose a category."),
  description: text(600).default(""),
};

/** A reader selling their copy: all 10 guided photos and a full condition declaration. */
export const listingSchema = z
  .object({
    ...bookDetails,
    ...terms,
    conditionReport: conditionReportSchema,
    photos: z
      .array(z.object({ slot: z.enum(slotKeys), path: photoPath }))
      .length(PHOTO_SLOTS.length, `Add all ${PHOTO_SLOTS.length} photos of the book.`)
      .refine((ps) => new Set(ps.map((p) => p.slot)).size === ps.length, "Each photo spot needs its own photo."),
  })
  .superRefine((v, ctx) => {
    if (v.originalPrice === null) ctx.addIssue({ code: "custom", message: "Enter the cover price (MRP) printed on the book.", path: ["originalPrice"] });
    termsComplete(v, ctx);
  });
export type ListingInput = z.input<typeof listingSchema>;

/** Book Bee's own stock, bought offline and inspected in hand by staff. */
export const houseStockSchema = z
  .object({
    ...bookDetails,
    ...terms,
    conditionReport: conditionReportSchema,
    photos: z
      .array(z.object({ slot: z.enum(slotKeys).optional(), path: photoPath }))
      .min(4, "Add at least 4 photos.")
      .max(10, "Up to 10 photos."),
    cost: z.coerce.number().min(0, "Cost can't be negative.").max(100000).nullable().default(null),
    acquiredFrom: text(120).default(""),
    notes: text(500).default(""),
  })
  .superRefine(termsComplete);
export type HouseStockInput = z.input<typeof houseStockSchema>;

export const resubmitSchema = z.object({ ...terms, conditionReport: conditionReportSchema.optional() }).superRefine(termsComplete);
/** Strips spaces/dashes, then only a real "+91"/"91" country code or a trunk "0" — never arbitrary leading digits. */
export function normaliseMobile(raw: string) {
  let d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}

const indianMobile = z
  .string()
  .transform(normaliseMobile)
  .refine((s) => /^[6-9]\d{9}$/.test(s), "Enter a 10-digit Indian mobile number.");

export const addressSchema = z.object({
  label: text(30).default("Home").transform((s) => s || "Home"),
  recipient: text(80).min(1, "Add the recipient's name."),
  phone: indianMobile,
  line1: text(200).min(3, "Add the house and street."),
  line2: text(200).optional().transform((s) => s || null),
  landmark: text(120).optional().transform((s) => s || null),
  city: text(60).default("Vijayawada").transform((s) => s || "Vijayawada"),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9]\d{5}$/, "Enter a valid 6-digit PIN code.")
    .refine(isServiceablePin, `We only deliver in ${SERVICE_AREA} for now. Enter a PIN code in our area.`),
  is_default: z.boolean().default(false),
});

/** Reasons a reader can flag a listing. Must match listing_reports.reason in the database. */
export const REPORT_REASONS = {
  wrong_details: "Wrong title, author or edition",
  condition: "Condition looks wrong",
  prohibited: "Pirated or not allowed",
  duplicate: "Duplicate listing",
  suspicious: "Looks like a scam",
  other: "Something else",
} as const;

export const reportSchema = z.object({
  listingId: uuid,
  reason: z.enum(Object.keys(REPORT_REASONS) as [keyof typeof REPORT_REASONS, ...(keyof typeof REPORT_REASONS)[]], "Pick a reason."),
  note: z
    .string()
    .trim()
    .max(500, "Keep it under 500 characters.")
    .optional()
    .transform((s) => s || null),
});

export const cartLinesSchema = z
  .array(z.object({ listingId: uuid, kind: z.enum(["buy", "rent"]) }))
  .min(1, "Your bag is empty.")
  .max(20, "That's a lot of books. Split it into two orders.")
  .refine((lines) => new Set(lines.map((l) => l.listingId)).size === lines.length, "The same book is in your bag twice.");

export const placeOrderSchema = z.object({
  lines: cartLinesSchema,
  addressId: uuid,
  method: z.enum(["upi", "card", "netbanking", "cod"]),
});

export const reviewSchema = z.object({
  orderItemId: uuid,
  sellerId: uuid,
  rating: z.coerce.number().int().min(1, "Pick a rating from 1 to 10.").max(10, "Pick a rating from 1 to 10."),
  body: text(1500).default(""),
});

export const profileSchema = z.object({
  display_name: text(80).optional().transform((s) => s || null),
  phone: text(20).optional().transform((s) => s || null),
  city: text(80).optional().transform((s) => s || null),
});

export const onboardingSchema = z.object({
  name: text(80),
  phone: z.string().transform(normaliseMobile),
  area: text(80).default(""),
  interests: z.array(text(40)).max(20).default([]),
  skip: z.boolean().optional(),
});

export const returnSchema = z.object({ rentalId: uuid, slot: text(80).min(1) });

/** First human-readable message from a failed parse. */
export function firstError(e: z.ZodError) {
  return e.issues[0]?.message ?? "Please check the form and try again.";
}

/* ------------------------------------------------------------------ support */

export const ticketSchema = z.object({
  category: z.enum(TICKET_CATEGORIES, "Pick what it's about."),
  subject: z.string().trim().min(3, "Add a short subject.").max(120, "Keep the subject under 120 characters."),
  description: z.string().trim().min(10, "Tell us a little more (at least 10 characters).").max(3000, "Keep it under 3000 characters."),
  orderId: uuid.optional().nullable(),
  phone: z
    .string()
    .trim()
    .transform((s) => s.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, ""))
    .refine((s) => s === "" || /^[6-9]\d{9}$/.test(s), "Enter a 10-digit mobile number, or leave it empty.")
    .optional(),
});
export type TicketInput = z.input<typeof ticketSchema>;

export const ticketReplySchema = z.object({
  ticketId: uuid,
  body: z.string().trim().min(1, "Write a message first.").max(4000, "Keep it under 4000 characters."),
  internal: z.boolean().optional(),
});
import { SERVICE_AREA, isServiceablePin } from "./site";
import { z } from "zod";

/*
 * One source of truth for input rules. Server actions parse every payload with
 * these schemas before touching the database; the database re-checks the
 * critical rules (constraints, RPCs) as a second line of defence.
 */

const text = (max: number) => z.string().trim().max(max);
const rupees = z.coerce.number().int("Use whole rupees.").min(1, "Must be at least ₹1.").max(100000, "That's more than we allow.");

export const uuid = z.uuid({ message: "Unknown item." });

export const listingSchema = z
  .object({
    title: text(300).min(1, "Add the book's title."),
    author: text(200).min(1, "Add the author."),
    isbn: text(17)
      .refine((v) => v === "" || /^[0-9Xx-]{10,17}$/.test(v), "That ISBN doesn't look right. Use 10 or 13 digits.")
      .default(""),
    category: text(60).min(1, "Choose a category."),
    description: text(600).default(""),
    mode: z.enum(["buy", "rent", "both"]),
    price: rupees.nullable(),
    rentalFee: rupees.nullable(),
    rentalDays: z.coerce.number().int().min(3, "Rental duration should be at least 3 days.").max(365, "Keep rentals under a year.").nullable(),
    deposit: z.coerce.number().int().min(0, "Deposit can't be negative.").max(100000).nullable(),
    condition: z.coerce.number().int().min(1, "Rate the condition from 1 to 10.").max(10, "Rate the condition from 1 to 10."),
    conditionNotes: text(400).default(""),
    photos: z.array(z.url().max(1000)).min(1, "Add at least one photo.").max(6, "Up to 6 photos."),
  })
  .superRefine((v, ctx) => {
    if (v.mode !== "rent" && v.price === null) ctx.addIssue({ code: "custom", message: "Set a selling price.", path: ["price"] });
    if (v.mode !== "buy") {
      if (v.rentalFee === null) ctx.addIssue({ code: "custom", message: "Set a rental fee.", path: ["rentalFee"] });
      if (v.rentalDays === null) ctx.addIssue({ code: "custom", message: "Set the rental duration.", path: ["rentalDays"] });
      if (v.deposit === null) ctx.addIssue({ code: "custom", message: "Set a refundable deposit.", path: ["deposit"] });
    }
  });
export type ListingInput = z.input<typeof listingSchema>;

export const resubmitSchema = z.object({
  mode: z.enum(["buy", "rent", "both"]),
  price: rupees.nullable(),
  rentalFee: rupees.nullable(),
  rentalDays: z.coerce.number().int().min(3).max(365).nullable(),
  deposit: z.coerce.number().int().min(0).max(100000).nullable(),
  condition: z.coerce.number().int().min(1).max(10),
  conditionNotes: text(400).default(""),
});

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
  .max(20, "That's a lot of books. Split it into two orders.");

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

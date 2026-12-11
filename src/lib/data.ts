import "server-only";
import seed from "@/data/seed.json";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { cached, trendingIds } from "@/lib/upstash";
import type { Category, Listing, ListingFilters, ListingMode, ListingStatus, PlatformSettings, Review, Seller } from "./types";

/* ----------------------------------------------------------------------------
   Catalogue reads. Supabase is the source of truth; the bundled seed catalogue
   is only used while NEXT_PUBLIC_SUPABASE_URL is unset so the storefront renders.
---------------------------------------------------------------------------- */

const categories = seed.categories as Category[];
const sellers = seed.sellers as Seller[];

const seedListings: Listing[] = seed.listings.map((l) => {
  const cat = categories.find((c) => c.slug === l.category)!;
  return {
    id: l.id,
    bookId: l.id,
    title: l.title,
    author: l.author,
    isbn: l.isbn,
    categorySlug: cat.slug,
    categoryName: cat.name,
    categoryGroup: cat.group,
    description: l.description,
    photos: [],
    mode: l.mode as ListingMode,
    price: l.price,
    rentalFee: l.rentalFee,
    rentalDays: l.rentalDays,
    deposit: l.deposit,
    originalPrice: (l as { originalPrice?: number | null }).originalPrice ?? null,
    sellerCondition: l.sellerCondition,
    verifiedCondition: l.verifiedCondition,
    conditionNotes: l.conditionNotes,
    status: "available",
    rejectionReason: null,
    featured: l.featured,
    createdAt: l.createdAt,
    seller: sellers[l.seller],
  };
});

type Row = Record<string, unknown>;

export function rowToListing(r: Row): Listing {
  return {
    id: r.id as string,
    bookId: r.book_id as string,
    title: r.title as string,
    author: r.author as string,
    isbn: (r.isbn as string) ?? null,
    categorySlug: r.category_slug as string,
    categoryName: r.category_name as string,
    categoryGroup: r.category_group as string,
    description: (r.description as string) ?? "",
    photos: (r.photos as string[]) ?? [],
    mode: r.mode as ListingMode,
    price: num(r.price),
    rentalFee: num(r.rental_fee),
    rentalDays: (r.rental_days as number) ?? null,
    deposit: num(r.deposit),
    originalPrice: num(r.original_price),
    sellerCondition: r.seller_condition as number,
    verifiedCondition: (r.verified_condition as number) ?? null,
    conditionNotes: (r.condition_notes as string) ?? "",
    status: r.status as ListingStatus,
    rejectionReason: (r.rejection_reason as string) ?? null,
    featured: Boolean(r.featured),
    createdAt: r.created_at as string,
    seller: {
      id: r.seller_id as string,
      name: (r.seller_name as string) ?? "Book Bee seller",
      city: (r.seller_city as string) ?? "",
      rating: num(r.seller_rating),
      reviewCount: Number(r.seller_review_count ?? 0),
      joined: (r.seller_joined as string) ?? "",
    },
  };
}

function num(v: unknown): number | null {
  return v === null || v === undefined ? null : Number(v);
}

/** The price a shopper sees first: purchase price if buyable, else the rental fee. */
export function leadPrice(l: Listing) {
  return l.mode === "rent" ? l.rentalFee ?? 0 : l.price ?? 0;
}

async function loadCategories(): Promise<Category[]> {
  const supabase = await createClient();
  if (!supabase) return categories;
  const { data } = await supabase.from("categories").select("slug,name,group_name").order("sort_order");
  return (data ?? []).map((c) => ({ slug: c.slug, name: c.name, group: c.group_name }));
}

async function loadSettings(): Promise<PlatformSettings> {
  const supabase = await createClient();
  if (!supabase) return seed.settings;
  const { data } = await supabase
    .from("platform_settings")
    .select("delivery_fee,free_delivery_over,platform_fee_rate,seller_commission_rate,rental_commission_rate")
    .eq("id", 1)
    .single();
  if (!data) return seed.settings;
  return {
    deliveryFee: Number(data.delivery_fee),
    freeDeliveryOver: Number(data.free_delivery_over),
    platformFeeRate: Number(data.platform_fee_rate),
    sellerCommissionRate: Number(data.seller_commission_rate),
    rentalCommissionRate: Number(data.rental_commission_rate),
  };
}

async function loadListings(f: ListingFilters = {}, limit = 60): Promise<Listing[]> {
  const supabase = await createClient();

  if (!supabase) {
    let out = seedListings.filter((l) => l.status === "available");
    if (f.q) {
      const q = f.q.toLowerCase();
      out = out.filter((l) =>
        [l.title, l.author, l.isbn ?? "", l.categoryName, l.categoryGroup, l.seller.name].some((s) => s.toLowerCase().includes(q)),
      );
    }
    if (f.category) out = out.filter((l) => l.categorySlug === f.category);
    if (f.group) out = out.filter((l) => l.categoryGroup === f.group);
    if (f.seller) out = out.filter((l) => l.seller.id === f.seller);
    if (f.mode) out = out.filter((l) => l.mode === "both" || l.mode === f.mode);
    if (f.minCondition) out = out.filter((l) => (l.verifiedCondition ?? 0) >= f.minCondition!);
    if (f.maxPrice) out = out.filter((l) => leadPrice(l) <= f.maxPrice!);
    return sortListings(out, f.sort).slice(0, limit);
  }

  let query = supabase.from("listing_cards").select("*").eq("status", "available").limit(limit);
  let scores: Map<string, number> | null = null;
  if (f.q) {
    const q = f.q.replace(/[,()%*\\]/g, " ").trim();
    if (q) {
      const like = `%${q}%`;
      // Typo-tolerant matches on title/author/ISBN (pg_trgm), plus exact-ish matches on shelf and seller names.
      const { data: fuzzy, error: fuzzyErr } = await supabase.rpc("search_listings", { p_query: q, p_limit: 300 });
      const ids = fuzzyErr ? [] : ((fuzzy ?? []) as { listing_id: string; score: number }[]);
      if (!fuzzyErr) scores = new Map(ids.map((r) => [r.listing_id, Number(r.score)]));
      const idClause = ids.length ? `,id.in.(${ids.map((r) => r.listing_id).join(",")})` : "";
      query = query.or(
        `title.ilike.${like},author.ilike.${like},isbn.ilike.${like},category_name.ilike.${like},category_group.ilike.${like},seller_name.ilike.${like}${idClause}`,
      );
    }
  }
  if (f.category) query = query.eq("category_slug", f.category);
  if (f.group) query = query.eq("category_group", f.group);
  if (f.seller) query = query.eq("seller_id", f.seller);
  if (f.mode) query = query.in("mode", [f.mode, "both"]);
  if (f.minCondition) query = query.gte("verified_condition", f.minCondition);
  if (f.maxPrice) query = query.lte("lead_price", f.maxPrice);
  switch (f.sort) {
    case "price-asc":
      query = query.order("lead_price", { ascending: true });
      break;
    case "price-desc":
      query = query.order("lead_price", { ascending: false });
      break;
    case "condition":
      query = query.order("verified_condition", { ascending: false });
      break;
    default:
      query = query.order("created_at", { ascending: false });
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const out = (data ?? []).map(rowToListing);
  // For a plain search, best matches first.
  if (scores && (!f.sort || f.sort === "new")) out.sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0));
  return out;
}

function sortListings(list: Listing[], sort: ListingFilters["sort"]) {
  const out = [...list];
  if (sort === "price-asc") out.sort((a, b) => leadPrice(a) - leadPrice(b));
  else if (sort === "price-desc") out.sort((a, b) => leadPrice(b) - leadPrice(a));
  else if (sort === "condition") out.sort((a, b) => (b.verifiedCondition ?? 0) - (a.verifiedCondition ?? 0));
  else out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return out;
}

export async function getFeatured(limit = 8) {
  const all = await getListings({}, 60);
  const featured = all.filter((l) => l.featured);
  return (featured.length ? featured : all).slice(0, limit);
}

/** Public detail read. RLS only returns verified listings (or the caller's own). */
async function loadListing(id: string): Promise<Listing | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  if (!supabase) return seedListings.find((l) => l.id === id) ?? null;
  const { data } = await supabase.from("listing_cards").select("*").eq("id", id).maybeSingle();
  return data ? rowToListing(data) : null;
}

async function loadSeller(id: string): Promise<Seller | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  if (!supabase) return sellers.find((s) => s.id === id) ?? null;
  const { data } = await supabase.from("seller_stats").select("*").eq("id", id).maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    name: data.display_name ?? "Book Bee seller",
    city: data.city ?? "",
    rating: num(data.rating),
    reviewCount: Number(data.review_count ?? 0),
    joined: data.created_at,
  };
}

async function loadSellerReviews(id: string): Promise<Review[]> {
  const supabase = await createClient();
  if (!supabase) {
    const s = sellers.find((x) => x.id === id);
    if (!s) return [];
    return [
      { id: "r1", rating: 10, body: "Book arrived exactly as described. Packed beautifully.", reviewer: "Sai P.", createdAt: "2026-11-02" },
      { id: "r2", rating: 9, body: "Condition matched the verified score. Would rent again.", reviewer: "Divya K.", createdAt: "2026-10-21" },
    ];
  }
  // Masked reviewer names only (public_reviews view); reviewers' profiles are private.
  const { data } = await supabase
    .from("public_reviews")
    .select("id,rating,body,created_at,reviewer_name")
    .eq("seller_id", id)
    .order("created_at", { ascending: false })
    .limit(20);
  return (data ?? []).map((r) => ({
    id: r.id,
    rating: r.rating,
    body: r.body ?? "",
    createdAt: r.created_at,
    reviewer: r.reviewer_name ?? "Reader",
  }));
}

/** Signed-in reader's first name and chosen categories (from the welcome screen). Null if signed out. */
export async function getReaderPrefs(): Promise<{ name: string | null; interests: string[] } | null> {
  const { supabase, user } = await getSessionUser();
  if (!supabase || !user) return null;
  const { data, error } = await supabase.from("profiles").select("display_name, interests").eq("id", user.id).maybeSingle();
  if (error || !data) return null; // interests column arrives with the onboarding migration
  return { name: data.display_name?.split(" ")[0] ?? null, interests: (data.interests as string[]) ?? [] };
}

export async function getGroupCounts() {
  const all = await getListings({}, 500);
  const counts = new Map<string, number>();
  for (const l of all) counts.set(l.categoryGroup, (counts.get(l.categoryGroup) ?? 0) + 1);
  return counts;
}

/* ----------------------------------------------------------------------------
   Cached public reads (Upstash). Only data that is identical for every visitor
   is cached; anything a signed-in user sees differently goes straight to Supabase.
---------------------------------------------------------------------------- */

const PUBLIC_STATES: ListingStatus[] = ["available", "reserved", "rented"];

export const getCategories = () => (isSupabaseConfigured ? cached("categories", 3600, loadCategories) : loadCategories());
export const getSettings = () => (isSupabaseConfigured ? cached("settings", 300, loadSettings) : loadSettings());

export function getListings(f: ListingFilters = {}, limit = 60) {
  if (!isSupabaseConfigured) return loadListings(f, limit);
  return cached(`listings:${JSON.stringify(f)}:${limit}`, 60, () => loadListings(f, limit));
}

/** Detail read. Cached only when the listing is public; a seller's own pending listing is never cached. */
export function getListing(id: string) {
  if (!isSupabaseConfigured) return loadListing(id);
  return cached(`listing:${id}`, 60, () => loadListing(id), (l) => !!l && PUBLIC_STATES.includes(l.status));
}

export const getSeller = (id: string) => (isSupabaseConfigured ? cached(`seller:${id}`, 300, () => loadSeller(id), (s) => !!s) : loadSeller(id));
export const getSellerReviews = (id: string) => (isSupabaseConfigured ? cached(`reviews:${id}`, 300, () => loadSellerReviews(id)) : loadSellerReviews(id));

/** Most-viewed live books this week (needs Upstash). Empty when there isn't enough signal yet. */
export async function getTrending(limit = 8): Promise<Listing[]> {
  const ids = await trendingIds(limit * 2);
  if (ids.length < 3) return [];
  const all = await getListings({}, 500);
  const byId = new Map(all.map((l) => [l.id, l]));
  return ids.map((id) => byId.get(id)).filter((l): l is Listing => !!l).slice(0, limit);
}
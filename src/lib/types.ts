export type ListingMode = "buy" | "rent" | "both";

export type ListingStatus =
  | "draft"
  | "submitted"
  | "pending_verification"
  | "approved"
  | "rejected"
  | "available"
  | "reserved"
  | "sold"
  | "rented"
  | "unavailable";

export type CartKind = "buy" | "rent";

export interface Category {
  slug: string;
  name: string;
  group: string;
}

export interface Seller {
  id: string;
  name: string;
  city: string;
  rating: number | null; // 1–10 scale
  reviewCount: number;
  joined: string;
}

export interface Listing {
  id: string;
  bookId: string;
  title: string;
  author: string;
  isbn: string | null;
  categorySlug: string;
  categoryName: string;
  categoryGroup: string;
  description: string;
  photos: string[];
  mode: ListingMode;
  price: number | null; // purchase price
  rentalFee: number | null; // non-refundable
  rentalDays: number | null;
  deposit: number | null; // refundable, never revenue
  originalPrice: number | null; // cover price (MRP), when the seller gave it
  sellerCondition: number; // 1–10, seller's claim
  verifiedCondition: number | null; // 1–10, Book Bee's assessment
  conditionNotes: string;
  status: ListingStatus;
  rejectionReason: string | null;
  featured: boolean;
  createdAt: string;
  seller: Seller;
}

export interface Review {
  id: string;
  rating: number;
  body: string;
  reviewer: string;
  createdAt: string;
}

export interface ListingFilters {
  q?: string;
  category?: string;
  group?: string;
  mode?: "buy" | "rent";
  minCondition?: number;
  maxPrice?: number;
  sort?: "new" | "price-asc" | "price-desc" | "condition";
  seller?: string;
}

export interface PlatformSettings {
  deliveryFee: number;
  freeDeliveryOver: number;
  platformFeeRate: number; // charged to buyer on purchases, proposed
  sellerCommissionRate: number; // Book Bee's cut of a sale, proposed 30–35%
  rentalCommissionRate?: number; // Book Bee's cut of a rental fee
}

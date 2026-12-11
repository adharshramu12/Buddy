/** Support desk vocabulary, shared by the reader pages, the admin desk and the assistant. */

export const TICKET_CATEGORIES = [
  "order",
  "delivery",
  "rental",
  "return",
  "not_as_described",
  "payment",
  "refund",
  "listing",
  "payout",
  "account",
  "complaint",
  "other",
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<TicketCategory, string> = {
  order: "An order",
  delivery: "Delivery",
  rental: "A rental",
  return: "Returning a book",
  not_as_described: "Book not as described",
  payment: "Payment",
  refund: "Refund or deposit",
  listing: "Selling a book",
  payout: "Seller payout",
  account: "My account",
  complaint: "Complaint",
  other: "Something else",
};

export const TICKET_STATUSES = ["open", "in_progress", "waiting_customer", "resolved", "closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const STATUS_LABEL: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "Being handled",
  waiting_customer: "Waiting for you",
  resolved: "Resolved",
  closed: "Closed",
};

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TicketPriority = (typeof PRIORITIES)[number];

/** Categories counted as complaints / problems on the admin dashboard. */
export const PROBLEM_CATEGORIES: TicketCategory[] = ["complaint", "not_as_described", "return", "refund", "delivery", "payment"];

export const TICKET_CODE = /^BBT-[0-9A-F]{6}$/;

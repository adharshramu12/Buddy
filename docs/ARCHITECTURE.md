# Book Bee — architecture

## Overview

```
Browser (Next.js pages, React 19, Three.js hero, GSAP)
   │  HTTPS
   ▼
Next.js 16 server (Vercel bom1 / Render Singapore)
   ├─ proxy.ts ............ per-IP rate limit (Upstash), refreshes Supabase session, gates account pages
   ├─ Server Components ... read catalogue, orders, rentals (as the signed-in user)
   ├─ Server Actions ...... every write: zod-validated, then Supabase RPC / insert
   ├─ /admin .............. staff-only operations dashboard (role checked server-side)
   └─ /api/health ......... liveness + database reachability for load balancers
   │  supabase-js (publishable key + user JWT)
   ▼
Supabase (PostgreSQL, Auth, Storage)
   ├─ Row-level security on every table (customers see only their own rows)
   ├─ Business rules in SQL functions (place_order, submit_listing, advance_order, …)
   ├─ Triggers: force new listings to pending, guard status changes, rate limits, audit
   ├─ pg_cron: overdue rentals, due-soon reminders, housekeeping
   └─ Storage bucket listing-photos (each seller writes only to their own folder)
```

There is no separate API server: Postgres is the backend. The web app holds no secrets beyond the publishable key, and the database decides what every request may do.

## Marketplace model (mediated, OLX-style)

- **Anyone can browse** every book, seller card and policy without an account.
- **Supabase Auth is required to buy, rent or sell.** Guests keep their bag and sign in at checkout.
- **Book Bee is the middleman.** Buyers and sellers never see each other's contact details. Publicly a seller is a masked name ("Ananya R."), neighbourhood and rating (`seller_stats`, `public_reviews` views); the `profiles` table itself is readable only by its owner and staff.
- **Commission ledger.** Every `order_items` row snapshots `commission_rate`, `commission_amount` and `seller_payout` at checkout (trigger). Payout moves `pending → payable` on delivery, `→ paid` when ops record the UPI reference (`mark_payouts_paid`), or `→ cancelled`. Rental deposits are never income and never part of a payout.

## Upstash Redis (optional)

| Use | Where |
|---|---|
| Per-IP limits on page views and searches | `src/proxy.ts` |
| Per IP+user limits on writes and ISBN look-ups | `src/app/actions.ts` |
| Cached public catalogue reads (versioned, busted on every shop change) | `src/lib/data.ts` → `cached()` |
| View counts → "Trending this week" | `recordView()` on book pages, `getTrending()` on home |

All helpers fail open; the database's own rate limits still apply.

## Domain model

| Concept | Table | Notes |
|---|---|---|
| A work | `books` | Title, author, ISBN, category. Shared across copies. |
| A physical copy for sale/rent | `listings` | One seller, one copy. Status machine below. |
| Purchase or rental | `orders` → `order_items` | Prices snapshotted at checkout. |
| Rental lifecycle | `rentals`, `rental_returns` | Clock starts on delivery. |
| Deposit ledger | `deposit_transactions` | Separate from revenue: collect / deduction / refund. |
| Logistics | `deliveries`, `delivery_events` | Seller pickup, customer delivery, rental collection. |
| Trust | `verification_reviews`, `reviews` | Book Bee's check vs. readers' seller ratings. |
| Ops | `audit_log`, `notifications`, `platform_settings`, `rate_limits` | |

### Listing states
`pending_verification → available → reserved → sold | rented → available` (after return), or `pending_verification → rejected → pending_verification` (resubmit).
Clients can only ever create `pending_verification` listings; triggers reject any other status change unless made by staff or a system function.

### Order states
`pending_payment | confirmed → packed → out_for_delivery → delivered`, or `→ cancelled` (customer before packing; ops any time before delivery). Delivered starts rentals and marks copies sold/rented.

## Where rules live

| Rule | Enforced in |
|---|---|
| Input shape and limits | `src/lib/validation.ts` (zod), at every server action |
| Who can read/write what | RLS policies, `supabase/migrations/*core.sql` |
| Money maths | `quote_order()` in SQL (authoritative); `src/lib/pricing.ts` (display only) |
| Listing publication | `force_pending`, `guard_listing_update` triggers |
| Abuse limits | `enforce_rate_limit()` triggers on orders, listings, addresses, reviews, returns |
| Staff actions | `is_operator()` inside each ops function, plus `requireStaff()` in the app |

Server-side validation is a convenience and the first gate; the database is the source of truth, because the Supabase API can be called directly with a user's own token.

## Code map

```
src/app/                 routes (shop, account, admin, legal, api)
src/app/actions.ts       customer server actions
src/app/admin/actions.ts staff server actions
src/components/          UI (hero/, home/, cart/, sell/, admin/, account/)
src/lib/                 data.ts (reads), validation.ts, pricing.ts, log.ts, admin.ts, supabase/
src/instrumentation.ts   server error capture
supabase/migrations/     schema, in order
e2e/                     Playwright browser tests
docs/                    this file, SECURITY.md, RUNBOOK.md
```

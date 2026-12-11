# Book Bee

A managed marketplace for pre-loved books in Vijayawada. Readers can **buy**, **rent** (rental fee plus a separate refundable deposit) and **sell**. Book Bee verifies every listing and handles all logistics.

**Stack:** Next.js 16 (App Router) · Supabase (Postgres, Auth, Storage, RLS) · Three.js · GSAP + ScrollTrigger · Lenis · Tailwind v4 · Zustand

## Docs

- [Architecture](docs/ARCHITECTURE.md): how the pieces fit, where each rule is enforced
- [Security](docs/SECURITY.md): controls in place and the pre-launch checklist
- [Runbook](docs/RUNBOOK.md): health checks, logs, common fixes, releasing
- [Deploying](DEPLOY.md): Vercel and Render

## Quality

```bash
npm run check       # lint + types + unit tests
npm run test:e2e    # browser tests (desktop + mobile) against a production build
```

CI runs both on every push and pull request.

## Run it

```bash
npm install
cp .env.example .env.local   # add your Supabase URL + publishable key
npm run dev
```

Without Supabase keys the storefront still renders from `src/data/seed.json` (read-only). Checkout, selling, sign-in, library and profile then show a "connect Supabase" notice.

## Database

1. Create a Supabase project.
2. In the SQL editor run `supabase/migrations/20261128000000_bookbee_core.sql`, then `supabase/seed.sql`.
   (Or use the CLI: `supabase link` then `supabase db reset`.)
3. Auth → Providers: enable Email, Phone (needs an SMS provider), Google and Apple. Add `http://localhost:3000/auth/callback` to the redirect URLs.
4. To make yourself staff for verification: `update profiles set role = 'admin' where id = '<your user id>';`

`npm run db:seed:build` regenerates `supabase/seed.sql` from `src/data/seed.json`.

### Business rules enforced in the database, not the UI

| Rule | Where |
|---|---|
| New listings always start in `pending_verification`; sellers cannot publish or change status | `force_pending` / `guard_listing_update` triggers |
| Only verified listings (`available`/`reserved`/`rented`) are public | RLS on `listings`, `security_invoker` views |
| Rental fee and deposit are separate columns and separate ledgers | `orders.deposit_total`, `deposit_transactions` |
| Order totals are computed from listing prices on the server | `quote_order()` / `place_order()` |
| Copies are locked and reserved at checkout | `place_order()` (`for update`) |
| Return inspection → deduction → refund | `complete_inspection()` (staff) |
| Commission, delivery fee and late fee are configurable | `platform_settings` |

### Running operations (until the admin screen exists)

Run these in Supabase → SQL Editor. Each one updates the customer's order page, library and notifications.

```sql
-- Find work to do
select id, code, status, total, created_at from orders where status not in ('delivered','cancelled') order by created_at;
select l.id, b.title, l.seller_condition, l.price from listings l join books b on b.id = l.book_id where l.status = 'pending_verification';
select id, status, due_at from rentals where status in ('return_requested','overdue','inspecting');

-- Listings: approve with Book Bee's condition score, or send back with a reason
select verify_listing('<listing id>', 'approved', 8, true, true, null);
select verify_listing('<listing id>', 'rejected', null, true, false, 'Price is high for this edition. Try ₹199.');

-- Orders: move forward one step at a time (delivered starts the rental clock, marks books sold/rented)
select advance_order('<order id>', 'packed');
select advance_order('<order id>', 'out_for_delivery');
select advance_order('<order id>', 'delivered');
select cancel_order('<order id>', 'Out of stock');      -- puts books back, releases deposits

-- Rentals: book collected → inspected → deposit refunded (deduction in ₹, 0 if no damage)
select receive_return('<rental id>');
select complete_inspection('<rental id>', 8, 0, null);
select complete_inspection('<rental id>', 6, 50, 'Coffee stain on pages 40–48');

-- Daily (scheduled automatically when pg_cron is on)
select mark_overdue_rentals(); select remind_due_rentals();
```

### Not built yet (by design)

- **Admin / operations dashboard.** Out of scope for this phase. Staff actions exist as RPCs: `verify_listing`, `complete_inspection`, `confirm_payment`.
- **Online payments.** The schema and `confirm_payment()` webhook RPC are ready. Connect a provider (e.g. Razorpay), call `confirm_payment` from a webhook route using the service role, then set `NEXT_PUBLIC_ONLINE_PAYMENTS=on`. Until then only pay-on-delivery is enabled.
- **Delivery status updates** are written by operations (`deliveries`, `delivery_events`). Customers see them on the order page.

### Pending business decisions (kept configurable)

- Seller commission: 30% placeholder (`platform_settings.seller_commission_rate`; 30–35% under discussion)
- Delivery fee ₹40, free over ₹599; buyer platform fee 0%; late fee ₹10/day (recorded, not auto-charged)

## Brand

Visuals follow the Book Bee mood board: butter-yellow base, mint and peach panels, dashed honey outlines, line-art bee mark, gingham and honeycomb textures, Playfair Display + Inter. Tokens live in `src/app/globals.css`. The logo in `src/components/Logo.tsx` is redrawn line-art. To use the original file, drop it in `public/brand/` and swap it in there.

## Map

```
src/app            routes: / explore books/[id] cart checkout orders/[id] sell sell/new sell/listings
                   library profile login sellers/[id] how-it-works auth/callback
src/app/actions.ts server actions (checkout, listings, returns, reviews, profile)
src/components     hero/ (Three.js scene + GSAP), home/, cart/, sell/, library/, account/
src/lib            data.ts (reads), pricing.ts, cart.ts (zustand), supabase/
src/proxy.ts       session refresh + signed-out redirects (Next 16 "proxy", formerly middleware)
supabase/          migration + generated seed
```

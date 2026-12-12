-- =============================================================================
-- Book Bee — cover prices (MRP) for the 18 sample books
--
-- Run AFTER 20261211001000_dynamic_pricing.sql (it adds listings.original_price).
-- With a cover price, cards and book pages show "₹599 ₹349 · 42% off".
-- Only fills listings that have no cover price yet, so a price your team set is never
-- overwritten, and it skips any listing whose selling price is above the cover price.
-- Safe to run more than once.
-- =============================================================================

-- Listings are locked against direct edits; this marks the change as Book Bee's own.
do $$
begin
perform set_config('bookbee.system', 'on', true);
update listings l
   set original_price = v.mrp
  from (values
  ('b00c0000-0000-4000-8000-000000000001'::uuid, 499),  -- The Midnight Library
  ('b00c0000-0000-4000-8000-000000000002'::uuid, 799),  -- Atomic Habits
  ('b00c0000-0000-4000-8000-000000000003'::uuid, 899),  -- Project Hail Mary
  ('b00c0000-0000-4000-8000-000000000004'::uuid, 399),  -- The Silent Patient
  ('b00c0000-0000-4000-8000-000000000005'::uuid, 599),  -- Sapiens
  ('b00c0000-0000-4000-8000-000000000006'::uuid, 399),  -- It Ends with Us
  ('b00c0000-0000-4000-8000-000000000007'::uuid, 399),  -- The Psychology of Money
  ('b00c0000-0000-4000-8000-000000000008'::uuid, 1050),  -- Engineering Mathematics
  ('b00c0000-0000-4000-8000-000000000009'::uuid, 399),  -- The Hobbit
  ('b00c0000-0000-4000-8000-000000000010'::uuid, 599),  -- Thinking, Fast and Slow
  ('b00c0000-0000-4000-8000-000000000011'::uuid, 399),  -- Gone Girl
  ('b00c0000-0000-4000-8000-000000000012'::uuid, 299),  -- Wings of Fire
  ('b00c0000-0000-4000-8000-000000000013'::uuid, 399),  -- The Haunting of Hill House
  ('b00c0000-0000-4000-8000-000000000014'::uuid, 1050),  -- Indian Polity
  ('b00c0000-0000-4000-8000-000000000015'::uuid, 199),  -- Pride and Prejudice
  ('b00c0000-0000-4000-8000-000000000016'::uuid, 799),  -- Clean Code
  ('b00c0000-0000-4000-8000-000000000017'::uuid, 399),  -- The Kite Runner
  ('b00c0000-0000-4000-8000-000000000018'::uuid, 499)  -- The Book Thief
  ) as v(id, mrp)
 where l.id = v.id
   and l.original_price is null
   and coalesce(l.price, 0) <= v.mrp;
end $$;

-- Check: how many sample books now have a cover price (expect 18 if they're all in your database)
select count(*) as with_cover_price from listings where id::text like 'b00c0000-0000-4000-8000-0000000000%' and original_price is not null;

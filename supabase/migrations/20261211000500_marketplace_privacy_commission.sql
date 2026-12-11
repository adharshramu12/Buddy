-- =============================================================================
-- Book Bee — mediated marketplace: privacy + commission ledger + seller payouts
--
-- Book Bee sits between buyers and sellers (like a managed OLX). Buyers and
-- sellers never see each other's contact details; the public only sees a
-- masked name ("Ananya R."), neighbourhood and rating. Every sale or rental
-- records Book Bee's commission and the seller's payout at checkout time.
-- Safe to run more than once.
-- =============================================================================

-- ---------------------------------------------------------------- 1. privacy
-- Before: profiles were readable by anyone (including phone numbers) via the public API.
drop policy if exists "profiles public read" on profiles;
drop policy if exists "profiles self or staff read" on profiles;
create policy "profiles self or staff read" on profiles for select using (id = auth.uid() or is_staff());

-- "Ananya Reddy" → "Ananya R." ; "adharsh" → "Adharsh" ; blank → "Book Bee reader"
create or replace function public_name(p_name text) returns text
language sql immutable set search_path = public as $$
  with parts as (select regexp_split_to_array(trim(coalesce(p_name, '')), '\s+') as w)
  select coalesce(
           nullif(trim(
             initcap(regexp_replace(w[1], '[0-9_.@-]+.*$', ''))
             || case when array_length(w, 1) > 1 then ' ' || upper(left(w[array_length(w, 1)], 1)) || '.' else '' end),
           ''),
           'Book Bee reader')
    from parts;
$$;

-- Public seller card: masked name, neighbourhood only, rating. Runs as owner so it can
-- read the (now private) profiles table, but exposes only these safe columns.
drop view if exists listing_cards;
drop view if exists seller_stats;
create view seller_stats as
select p.id,
       public_name(p.display_name) as display_name,
       nullif(coalesce(nullif(p.area, ''), split_part(coalesce(p.city, ''), ',', 1)), '') as city,
       p.created_at,
       round(avg(r.rating)::numeric, 1) as rating,
       count(r.id) as review_count
  from profiles p
  left join reviews r on r.seller_id = p.id
 where exists (select 1 from listings l where l.seller_id = p.id)
 group by p.id;

create view listing_cards with (security_invoker = true) as
select l.id, l.book_id, b.title, b.author, b.isbn, b.description,
       c.slug as category_slug, c.name as category_name, c.group_name as category_group,
       l.mode, l.price, l.rental_fee, l.rental_days, l.deposit,
       case when l.mode = 'rent' then l.rental_fee else l.price end as lead_price,
       l.seller_condition, l.verified_condition, l.condition_notes,
       l.status, l.rejection_reason, l.featured, l.created_at,
       coalesce((select array_agg(ph.url order by ph.position) from listing_photos ph where ph.listing_id = l.id), '{}') as photos,
       l.seller_id, s.display_name as seller_name, s.city as seller_city, s.created_at as seller_joined,
       s.rating as seller_rating, s.review_count as seller_review_count
from listings l
join books b on b.id = l.book_id
join categories c on c.slug = b.category_slug
left join seller_stats s on s.id = l.seller_id;

-- Reviews with the reviewer's masked name only.
create or replace view public_reviews as
select r.id, r.seller_id, r.rating, r.body, r.created_at, public_name(p.display_name) as reviewer_name
  from reviews r
  left join profiles p on p.id = r.reviewer_id;

grant select on seller_stats, listing_cards, public_reviews to anon, authenticated;
grant execute on function public_name(text) to anon, authenticated;

-- ---------------------------------------------------------------- 2. commission ledger
alter table order_items add column if not exists commission_rate numeric(5,4);
alter table order_items add column if not exists commission_amount numeric(10,2);
alter table order_items add column if not exists seller_payout numeric(10,2);
alter table order_items add column if not exists payout_status text not null default 'pending';
alter table order_items add column if not exists payout_ref text;
alter table order_items add column if not exists paid_at timestamptz;
alter table order_items add column if not exists created_at timestamptz not null default now();
update order_items oi set created_at = o.created_at from orders o where o.id = oi.order_id and oi.created_at > o.created_at;
alter table order_items drop constraint if exists order_items_payout_status_check;
alter table order_items add constraint order_items_payout_status_check check (payout_status in ('pending', 'payable', 'paid', 'cancelled'));
create index if not exists order_items_payout on order_items (payout_status, seller_id);

-- Snapshot the commission at checkout, so later rate changes never rewrite history.
create or replace function order_item_commission() returns trigger
language plpgsql security definer set search_path = public as $$
declare s platform_settings; v_gross numeric;
begin
  select * into s from platform_settings where id = 1;
  new.commission_rate := case when new.kind = 'buy' then s.seller_commission_rate else s.rental_commission_rate end;
  v_gross := coalesce(case when new.kind = 'buy' then new.price else new.rental_fee end, 0);
  new.commission_amount := round(v_gross * new.commission_rate, 2);
  new.seller_payout := v_gross - new.commission_amount;
  new.payout_status := 'pending';
  return new;
end $$;
drop trigger if exists order_items_commission on order_items;
create trigger order_items_commission before insert on order_items for each row execute function order_item_commission();

-- Backfill any orders placed before this migration.
update order_items oi
   set commission_rate = case when oi.kind = 'buy' then s.seller_commission_rate else s.rental_commission_rate end,
       commission_amount = round(coalesce(case when oi.kind = 'buy' then oi.price else oi.rental_fee end, 0)
                                 * case when oi.kind = 'buy' then s.seller_commission_rate else s.rental_commission_rate end, 2)
  from platform_settings s
 where s.id = 1 and oi.commission_rate is null;
update order_items set seller_payout = coalesce(case when kind = 'buy' then price else rental_fee end, 0) - commission_amount
 where seller_payout is null;

-- Payout becomes due when the reader has the book; void if the order is cancelled.
create or replace function sync_payouts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    update order_items set payout_status = 'payable' where order_id = new.id and payout_status = 'pending';
  elsif new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update order_items set payout_status = 'cancelled' where order_id = new.id and payout_status in ('pending', 'payable');
  end if;
  return new;
end $$;
drop trigger if exists orders_sync_payouts on orders;
create trigger orders_sync_payouts after update of status on orders for each row execute function sync_payouts();
update order_items oi set payout_status = 'payable' from orders o where o.id = oi.order_id and o.status = 'delivered' and oi.payout_status = 'pending';
update order_items oi set payout_status = 'cancelled' from orders o where o.id = oi.order_id and o.status = 'cancelled' and oi.payout_status in ('pending', 'payable');

-- ---------------------------------------------------------------- 3. seller payouts
alter table profiles add column if not exists payout_upi text;
alter table profiles drop constraint if exists profiles_payout_upi_format;
alter table profiles add constraint profiles_payout_upi_format check (payout_upi is null or payout_upi ~ '^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$');

-- Ops: record that payable items were paid out (e.g. one UPI transfer per seller).
create or replace function mark_payouts_paid(p_items uuid[], p_ref text) returns int
language plpgsql security definer set search_path = public as $$
declare n int; r record;
begin
  if not is_operator() then raise exception 'Staff only'; end if;
  if coalesce(trim(p_ref), '') = '' then raise exception 'Add the UPI / bank reference'; end if;
  update order_items set payout_status = 'paid', payout_ref = trim(p_ref), paid_at = now()
   where id = any(p_items) and payout_status = 'payable';
  get diagnostics n = row_count;
  for r in select seller_id, sum(seller_payout) as total, count(*) as items
             from order_items where id = any(p_items) and payout_ref = trim(p_ref) group by seller_id loop
    perform notify(r.seller_id, 'payout', 'Payout sent',
      'Rs ' || r.total || ' for ' || r.items || ' book(s) is on its way. Ref ' || trim(p_ref) || '.', '/sell/earnings');
  end loop;
  insert into audit_log (actor, action, entity, detail)
  values (auth.uid(), 'payout', 'order_items', jsonb_build_object('items', n, 'ref', trim(p_ref)));
  return n;
end $$;
revoke execute on function mark_payouts_paid(uuid[], text) from public, anon;
grant execute on function mark_payouts_paid(uuid[], text) to authenticated;   -- still checks is_operator()

-- Check: profiles no longer public, ledger columns present
select
  (select count(*) from pg_policies where tablename = 'profiles' and policyname = 'profiles public read') as public_profile_policies_left,
  (select count(*) from information_schema.columns where table_name = 'order_items' and column_name in ('commission_amount', 'seller_payout', 'payout_status')) as ledger_columns;

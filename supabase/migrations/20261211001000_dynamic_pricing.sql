-- =============================================================================
-- Book Bee — dynamic pricing
--
--   * listings.original_price: the cover price (MRP) printed on the book. Sellers enter it;
--     a used copy can never be priced above it.
--   * price_signals(): live demand for a book from Book Bee's own data (readers' carts,
--     recent sales and rentals, how many copies are already listed, and what books in the
--     same category actually sell for). Aggregate counts only, no personal data.
--   * *_v3 / add_house_stock_v2: the same submissions as before, plus the cover price.
-- The price guide itself (condition × cover price × demand) lives in src/lib/price-guide.ts.
-- =============================================================================

alter table listings add column if not exists original_price numeric(10,2)
  check (original_price is null or original_price between 10 and 100000);

do $$
begin
  alter table listings add constraint price_not_above_cover
    check (original_price is null or ((price is null or price <= original_price) and (rental_fee is null or rental_fee <= original_price)));
exception when duplicate_object then null;
end $$;

create or replace function check_cover_price(p_original numeric, p_price numeric, p_rental_fee numeric, p_required boolean)
returns void language plpgsql immutable as $$
begin
  if p_original is null then
    if p_required then raise exception 'Enter the cover price (MRP) printed on the book.' using errcode = 'P0001'; end if;
    return;
  end if;
  if p_original < 10 or p_original > 100000 then raise exception 'That cover price doesn''t look right.' using errcode = 'P0001'; end if;
  if p_price is not null and p_price > p_original then
    raise exception 'A used copy can''t cost more than its cover price (₹%).', round(p_original) using errcode = 'P0001';
  end if;
  if p_rental_fee is not null and p_rental_fee > p_original then
    raise exception 'The rental fee can''t be more than the cover price.' using errcode = 'P0001';
  end if;
end $$;

-- ---------------------------------------------------------------- submissions with a cover price
create or replace function submit_listing_v3(
  p_title text, p_author text, p_isbn text, p_category text, p_description text,
  p_mode listing_mode, p_price numeric, p_rental_fee numeric, p_rental_days int, p_deposit numeric,
  p_condition int, p_condition_notes text, p_condition_report jsonb, p_photos jsonb, p_original_price numeric
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_listing uuid;
begin
  perform check_cover_price(p_original_price,
    case when p_mode = 'rent' then null else p_price end,
    case when p_mode = 'buy' then null else p_rental_fee end, true);
  v_listing := submit_listing_v2(p_title, p_author, p_isbn, p_category, p_description, p_mode, p_price, p_rental_fee,
                                 p_rental_days, p_deposit, p_condition, p_condition_notes, p_condition_report, p_photos);
  perform set_config('bookbee.system', 'on', true);
  update listings set original_price = p_original_price where id = v_listing;
  return v_listing;
end $$;
revoke execute on function submit_listing_v3(text, text, text, text, text, listing_mode, numeric, numeric, int, numeric, int, text, jsonb, jsonb, numeric) from public, anon;
grant execute on function submit_listing_v3(text, text, text, text, text, listing_mode, numeric, numeric, int, numeric, int, text, jsonb, jsonb, numeric) to authenticated;

create or replace function resubmit_listing_v3(
  p_listing uuid, p_mode listing_mode, p_price numeric, p_rental_fee numeric, p_rental_days int, p_deposit numeric,
  p_condition int, p_condition_notes text, p_condition_report jsonb, p_original_price numeric
) returns void
language plpgsql security definer set search_path = public as $$
declare v_original numeric := coalesce(p_original_price, (select original_price from listings where id = p_listing and seller_id = auth.uid()));
begin
  perform check_cover_price(v_original,
    case when p_mode = 'rent' then null else p_price end,
    case when p_mode = 'buy' then null else p_rental_fee end, false);
  perform resubmit_listing_v2(p_listing, p_mode, p_price, p_rental_fee, p_rental_days, p_deposit, p_condition, p_condition_notes, p_condition_report);
  perform set_config('bookbee.system', 'on', true);
  update listings set original_price = v_original where id = p_listing and seller_id = auth.uid();
end $$;
revoke execute on function resubmit_listing_v3(uuid, listing_mode, numeric, numeric, int, numeric, int, text, jsonb, numeric) from public, anon;
grant execute on function resubmit_listing_v3(uuid, listing_mode, numeric, numeric, int, numeric, int, text, jsonb, numeric) to authenticated;

create or replace function add_house_stock_v2(
  p_title text, p_author text, p_isbn text, p_category text, p_description text,
  p_mode listing_mode, p_price numeric, p_rental_fee numeric, p_rental_days int, p_deposit numeric,
  p_condition int, p_condition_notes text, p_condition_report jsonb, p_photos jsonb,
  p_cost numeric, p_acquired_from text, p_notes text, p_original_price numeric
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_listing uuid;
begin
  perform check_cover_price(p_original_price,
    case when p_mode = 'rent' then null else p_price end,
    case when p_mode = 'buy' then null else p_rental_fee end, false);
  v_listing := add_house_stock(p_title, p_author, p_isbn, p_category, p_description, p_mode, p_price, p_rental_fee, p_rental_days,
                               p_deposit, p_condition, p_condition_notes, p_condition_report, p_photos, p_cost, p_acquired_from, p_notes);
  perform set_config('bookbee.system', 'on', true);
  update listings set original_price = p_original_price where id = v_listing;
  return v_listing;
end $$;
revoke execute on function add_house_stock_v2(text, text, text, text, text, listing_mode, numeric, numeric, int, numeric, int, text, jsonb, jsonb, numeric, text, text, numeric) from public, anon;
grant execute on function add_house_stock_v2(text, text, text, text, text, listing_mode, numeric, numeric, int, numeric, int, text, jsonb, jsonb, numeric, text, text, numeric) to authenticated;

-- ---------------------------------------------------------------- demand signals
-- The same book is matched by ISBN, or by title + author. p_exclude leaves out the listing
-- being priced, so it doesn't count as its own competition.
create or replace function price_signals(p_isbn text, p_title text, p_author text, p_category text, p_exclude uuid default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  with
  norm as (select nullif(regexp_replace(coalesce(p_isbn, ''), '[^0-9Xx]', '', 'g'), '') as isbn),
  b as (
    select bk.id from books bk, norm
     where (norm.isbn is not null and regexp_replace(coalesce(bk.isbn, ''), '[^0-9Xx]', '', 'g') = norm.isbn)
        or (lower(trim(bk.title)) = lower(trim(coalesce(p_title, ''))) and lower(trim(bk.author)) = lower(trim(coalesce(p_author, ''))))
  ),
  l as (select id, status from listings where book_id in (select id from b) and id is distinct from p_exclude),
  cat_l as (
    select l.id, l.status, l.original_price from listings l join books bk on bk.id = l.book_id
     where bk.category_slug = p_category and l.id is distinct from p_exclude
  ),
  sold as (
    select oi.listing_id, oi.price, oi.kind, o.created_at
      from order_items oi join orders o on o.id = oi.order_id
     where o.status <> 'cancelled' and o.created_at > now() - interval '180 days'
  )
  select jsonb_build_object(
    'active_copies', (select count(*) from l where status in ('available', 'reserved')),
    'in_carts', (select count(*) from cart_items c where c.listing_id in (select id from l)),
    'sold_90d', (select count(*) from sold s where s.listing_id in (select id from l) and s.created_at > now() - interval '90 days'),
    'category_sold_90d', (select count(*) from sold s where s.listing_id in (select id from cat_l) and s.created_at > now() - interval '90 days'),
    'category_active', (select count(*) from cat_l where status = 'available'),
    'category_ratio', (
      select case when count(*) >= 5 then round((percentile_cont(0.5) within group (order by s.price / cl.original_price))::numeric, 3) end
        from sold s join cat_l cl on cl.id = s.listing_id
       where s.kind = 'buy' and s.price is not null and cl.original_price > 0)
  );
$$;
revoke execute on function price_signals(text, text, text, text, uuid) from public;
grant execute on function price_signals(text, text, text, text, uuid) to anon, authenticated;

-- ---------------------------------------------------------------- public read model
-- Same columns as before, plus original_price (added last, so existing readers keep working).
create or replace view listing_cards with (security_invoker = true) as
select l.id, l.book_id, b.title, b.author, b.isbn, b.description,
       c.slug as category_slug, c.name as category_name, c.group_name as category_group,
       l.mode, l.price, l.rental_fee, l.rental_days, l.deposit,
       case when l.mode = 'rent' then l.rental_fee else l.price end as lead_price,
       l.seller_condition, l.verified_condition, l.condition_notes,
       l.status, l.rejection_reason, l.featured, l.created_at,
       coalesce((select array_agg(ph.url order by ph.position) from listing_photos ph where ph.listing_id = l.id), '{}') as photos,
       l.seller_id,
       case when l.source = 'book_bee' then 'Book Bee' else s.display_name end as seller_name,
       case when l.source = 'book_bee' then 'Vijayawada' else s.city end as seller_city,
       s.created_at as seller_joined,
       s.rating as seller_rating, s.review_count as seller_review_count,
       l.source,
       l.original_price
from listings l
join books b on b.id = l.book_id
join categories c on c.slug = b.category_slug
left join seller_stats s on s.id = l.seller_id;
grant select on listing_cards to anon, authenticated;

-- Check: expect original_price column and 4 functions
select (select count(*) from information_schema.columns where table_name = 'listings' and column_name = 'original_price') as column_ok,
       (select count(*) from pg_proc where proname in ('submit_listing_v3', 'resubmit_listing_v3', 'add_house_stock_v2', 'price_signals')) as functions_ok;

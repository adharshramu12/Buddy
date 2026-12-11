-- =============================================================================
-- Book Bee — listing quality and photo privacy
--   • Sellers declare the condition (checklist) and upload 10 guided photos.
--   • Nothing is public until staff approve it (unchanged rule, now with evidence).
--   • Listing photos move to a PRIVATE bucket: only the owner and staff can see
--     photos of a book under review; everyone can see photos of approved books.
--   • Book Bee's own stock (bought offline) can be added straight to the shelf.
--   • Every listing write goes through an audited database function.
-- Run AFTER 0400, 0500 and 0600. Safe to re-run.
-- =============================================================================

-- ---------------------------------------------------------------- listings
alter table listings add column if not exists condition_report jsonb not null default '{}'::jsonb;
alter table listings add column if not exists source text not null default 'seller';
alter table listings drop constraint if exists listings_source_check;
alter table listings add constraint listings_source_check check (source in ('seller', 'book_bee'));

-- What Book Bee paid for its own stock. Staff-only; never on the public listing row.
create table if not exists stock_acquisitions (
  listing_id uuid primary key references listings (id) on delete cascade,
  cost numeric(10,2) check (cost is null or cost >= 0),
  acquired_from text check (acquired_from is null or char_length(acquired_from) <= 120),
  acquired_on date not null default current_date,
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table stock_acquisitions enable row level security;
drop policy if exists "stock staff read" on stock_acquisitions;
create policy "stock staff read" on stock_acquisitions for select to authenticated using (is_staff());
revoke all on stock_acquisitions from anon, authenticated;
grant select on stock_acquisitions to authenticated; -- writes only through add_house_stock()

-- ---------------------------------------------------------------- photos
alter table listing_photos add column if not exists storage_path text;
alter table listing_photos add column if not exists slot text;
-- Existing rows stored full public URLs: keep the object path, serve through the app.
update listing_photos set storage_path = substring(url from '/listing-photos/(.+)$')
  where storage_path is null and url like '%/listing-photos/%';
update listing_photos set url = '/api/photos/' || storage_path
  where storage_path is not null and url not like '/api/photos/%';
alter table listing_photos drop constraint if exists listing_photos_path_format;
alter table listing_photos add constraint listing_photos_path_format
  check (storage_path is null or storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$') not valid;
create unique index if not exists listing_photos_one_per_slot on listing_photos (listing_id, slot) where slot is not null;
create unique index if not exists listing_photos_path_unique on listing_photos (storage_path) where storage_path is not null;

-- ---------------------------------------------------------------- no direct writes
-- Guard triggers already stop sellers changing status or verification. Going further:
-- clients can't write these tables at all, only call the functions below.
revoke insert, update, delete on listings from anon, authenticated;
revoke insert, update, delete on listing_photos from anon, authenticated;

-- ---------------------------------------------------------------- storage: private bucket
update storage.buckets
   set public = false,
       file_size_limit = 5242880,  -- 5 MB; the app compresses photos to ~300 KB first
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'listing-photos';

drop policy if exists "listing photos read" on storage.objects;
create policy "listing photos read" on storage.objects for select using (
  bucket_id = 'listing-photos' and (
    (storage.foldername(objects.name))[1] = (select auth.uid())::text      -- your own uploads
    or public.is_staff()                                                    -- Book Bee reviewers
    or exists (                                                             -- photos of approved books
      select 1 from public.listing_photos ph join public.listings l on l.id = ph.listing_id
       where ph.storage_path = objects.name and l.status in ('available', 'reserved', 'rented', 'sold'))
  )
);

drop policy if exists "listing photos delete own" on storage.objects;
create policy "listing photos delete own" on storage.objects for delete to authenticated using (
  bucket_id = 'listing-photos'
  and (storage.foldername(objects.name))[1] = (select auth.uid())::text
  and not exists (select 1 from public.listing_photos ph where ph.storage_path = objects.name) -- evidence can't be removed
);

-- ---------------------------------------------------------------- helpers
-- The seller's declaration. Missing pages can't be sold; everything else must be stated.
create or replace function valid_condition_report(r jsonb) returns boolean
language plpgsql immutable as $$
begin
  -- coalesce: a missing key yields NULL, which must count as invalid, never as "not invalid".
  return coalesce(jsonb_typeof(r) = 'object'
     and (r ->> 'honesty_confirmed') = 'true'
     and (r ->> 'pages_complete') = 'true'
     and r ->> 'torn_pages' in ('none', 'few', 'many')
     and r ->> 'writing' in ('none', 'some', 'heavy')
     and r ->> 'binding' in ('tight', 'loose', 'broken')
     and r ->> 'cover' in ('clean', 'worn', 'damaged')
     and jsonb_typeof(r -> 'water_damage') = 'boolean'
     and jsonb_typeof(r -> 'stains_or_smell') = 'boolean', false);
end $$;

-- Checks a photo list against storage: right folder, real files, not used before.
create or replace function check_listing_photos(p_photos jsonb, p_owner uuid, p_min int, p_max int, p_slots text[])
returns void language plpgsql stable security definer set search_path = public, storage as $$
declare n int := coalesce(jsonb_array_length(case when jsonb_typeof(p_photos) = 'array' then p_photos end), 0);
begin
  if n < p_min or n > p_max then
    raise exception '%', case when p_min = p_max then format('Add all %s photos of the book.', p_min)
                              else format('Add between %s and %s photos.', p_min, p_max) end using errcode = 'P0001';
  end if;
  if p_slots is not null and (select count(distinct x ->> 'slot') from jsonb_array_elements(p_photos) x where x ->> 'slot' = any (p_slots)) <> n then
    raise exception 'Each photo spot needs its own photo.' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_photos) x
              where coalesce(x ->> 'path', '') !~ ('^' || p_owner::text || '/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$')) then
    raise exception 'Please upload the photos again.' using errcode = 'P0001';
  end if;
  if (select count(*) from storage.objects o
       where o.bucket_id = 'listing-photos' and o.name in (select x ->> 'path' from jsonb_array_elements(p_photos) x)) <> n then
    raise exception 'Some photos didn''t finish uploading. Please try again.' using errcode = 'P0001';
  end if;
  if exists (select 1 from listing_photos where storage_path in (select x ->> 'path' from jsonb_array_elements(p_photos) x)) then
    raise exception 'These photos are already used on another listing.' using errcode = 'P0001';
  end if;
end $$;
revoke execute on function check_listing_photos(jsonb, uuid, int, int, text[]) from public, anon, authenticated;

create or replace function check_listing_terms(p_mode listing_mode, p_price numeric, p_rental_fee numeric, p_rental_days int, p_deposit numeric, p_condition int)
returns void language plpgsql immutable as $$
begin
  if p_mode <> 'rent' and coalesce(p_price, 0) <= 0 then
    raise exception 'Enter a selling price.' using errcode = 'P0001';
  end if;
  if p_mode <> 'buy' and (coalesce(p_rental_fee, 0) <= 0 or coalesce(p_rental_days, 0) < 3 or p_deposit is null) then
    raise exception 'Rental needs a fee, at least 3 days and a refundable deposit.' using errcode = 'P0001';
  end if;
  if p_condition is null or p_condition not between 1 and 10 then
    raise exception 'Rate the condition from 1 to 10.' using errcode = 'P0001';
  end if;
end $$;

create or replace function find_or_create_book(p_title text, p_author text, p_isbn text, p_category text, p_description text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_book uuid;
begin
  if nullif(trim(p_isbn), '') is not null then
    select id into v_book from books where replace(isbn, '-', '') = replace(trim(p_isbn), '-', '') limit 1;
  end if;
  if v_book is null then
    insert into books (title, author, isbn, category_slug, description, created_by)
    values (trim(p_title), trim(p_author), nullif(trim(p_isbn), ''), p_category, nullif(trim(p_description), ''), auth.uid())
    returning id into v_book;
  end if;
  return v_book;
end $$;
revoke execute on function find_or_create_book(text, text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- seller submission (v2)
-- 10 guided photos + a condition declaration. Always lands in the verification queue.
create or replace function submit_listing_v2(
  p_title text, p_author text, p_isbn text, p_category text, p_description text,
  p_mode listing_mode, p_price numeric, p_rental_fee numeric, p_rental_days int, p_deposit numeric,
  p_condition int, p_condition_notes text, p_condition_report jsonb, p_photos jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_listing uuid;
  slots constant text[] := array['front', 'back', 'spine', 'edges', 'first_page', 'copyright', 'middle', 'last_page', 'damage', 'open_flat'];
begin
  if v_uid is null then raise exception 'Sign in to sell on Book Bee.' using errcode = 'P0001'; end if;
  if (select deleted_at from profiles where id = v_uid) is not null then raise exception 'This account is closed.' using errcode = 'P0001'; end if;
  perform check_listing_terms(p_mode, p_price, p_rental_fee, p_rental_days, p_deposit, p_condition);
  if not valid_condition_report(p_condition_report) then
    raise exception 'Complete the condition checklist and confirm it''s accurate. Books with missing pages can''t be listed.' using errcode = 'P0001';
  end if;
  perform check_listing_photos(p_photos, v_uid, 10, 10, slots);

  insert into listings (book_id, seller_id, mode, price, rental_fee, rental_days, deposit,
                        seller_condition, condition_notes, condition_report, source, status)
  values (find_or_create_book(p_title, p_author, p_isbn, p_category, p_description), v_uid, p_mode,
          case when p_mode = 'rent' then null else p_price end,
          case when p_mode = 'buy' then null else p_rental_fee end,
          case when p_mode = 'buy' then null else p_rental_days end,
          case when p_mode = 'buy' then null else p_deposit end,
          p_condition, nullif(trim(p_condition_notes), ''), p_condition_report, 'seller', 'pending_verification')
  returning id into v_listing;

  insert into listing_photos (listing_id, url, storage_path, slot, position)
  select v_listing, '/api/photos/' || (x ->> 'path'), x ->> 'path', x ->> 'slot', array_position(slots, x ->> 'slot') - 1
    from jsonb_array_elements(p_photos) x;

  insert into deliveries (kind, listing_id, status, tracking_note)
  values ('seller_pickup', v_listing, 'scheduled', 'Book Bee will collect the book for physical verification');

  perform notify(v_uid, 'listing', 'Listing submitted', trim(p_title) || ' is waiting for Book Bee verification.', '/sell/listings');
  insert into audit_log (actor, action, entity, entity_id, detail)
  values (v_uid, 'submit', 'listing', v_listing, jsonb_build_object('photos', 10, 'declared_condition', p_condition));
  return v_listing;
end $$;
revoke execute on function submit_listing_v2(text, text, text, text, text, listing_mode, numeric, numeric, int, numeric, int, text, jsonb, jsonb) from public, anon;
grant execute on function submit_listing_v2(text, text, text, text, text, listing_mode, numeric, numeric, int, numeric, int, text, jsonb, jsonb) to authenticated;

-- The old path took any photo URLs and no declaration: switch it off.
revoke execute on function submit_listing(text, text, text, text, text, listing_mode, numeric, numeric, int, numeric, int, text, text[]) from public, anon, authenticated;

-- Fix a rejected listing's terms or declaration and send it back to the queue.
create or replace function resubmit_listing_v2(
  p_listing uuid, p_mode listing_mode, p_price numeric, p_rental_fee numeric, p_rental_days int, p_deposit numeric,
  p_condition int, p_condition_notes text, p_condition_report jsonb default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform check_listing_terms(p_mode, p_price, p_rental_fee, p_rental_days, p_deposit, p_condition);
  if p_condition_report is not null and not valid_condition_report(p_condition_report) then
    raise exception 'Complete the condition checklist and confirm it''s accurate.' using errcode = 'P0001';
  end if;
  perform set_config('bookbee.system', 'on', true);
  update listings set
      mode = p_mode,
      price = case when p_mode = 'rent' then null else p_price end,
      rental_fee = case when p_mode = 'buy' then null else p_rental_fee end,
      rental_days = case when p_mode = 'buy' then null else p_rental_days end,
      deposit = case when p_mode = 'buy' then null else p_deposit end,
      seller_condition = p_condition,
      condition_notes = nullif(trim(p_condition_notes), ''),
      condition_report = coalesce(p_condition_report, condition_report),
      status = 'pending_verification', rejection_reason = null, submitted_at = now()
   where id = p_listing and seller_id = auth.uid() and status in ('rejected', 'draft');
  if not found then raise exception 'This listing can''t be resubmitted.' using errcode = 'P0001'; end if;
  insert into audit_log (actor, action, entity, entity_id) values (auth.uid(), 'resubmit', 'listing', p_listing);
end $$;
revoke execute on function resubmit_listing_v2(uuid, listing_mode, numeric, numeric, int, numeric, int, text, jsonb) from public, anon;
grant execute on function resubmit_listing_v2(uuid, listing_mode, numeric, numeric, int, numeric, int, text, jsonb) to authenticated;

-- ---------------------------------------------------------------- Book Bee's own stock
-- Books Book Bee bought offline. Staff inspected them in hand, so they go live at once.
create or replace function add_house_stock(
  p_title text, p_author text, p_isbn text, p_category text, p_description text,
  p_mode listing_mode, p_price numeric, p_rental_fee numeric, p_rental_days int, p_deposit numeric,
  p_condition int, p_condition_notes text, p_condition_report jsonb, p_photos jsonb,
  p_cost numeric default null, p_acquired_from text default null, p_notes text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_listing uuid;
begin
  if not is_staff() then raise exception 'Only Book Bee staff can add stock.' using errcode = '42501'; end if;
  perform check_listing_terms(p_mode, p_price, p_rental_fee, p_rental_days, p_deposit, p_condition);
  perform check_listing_photos(p_photos, v_uid, 4, 10, null);
  if p_cost is not null and p_cost < 0 then raise exception 'Cost can''t be negative.' using errcode = 'P0001'; end if;

  insert into listings (book_id, seller_id, mode, price, rental_fee, rental_days, deposit,
                        seller_condition, verified_condition, condition_notes, condition_report, source, status, verified_at)
  values (find_or_create_book(p_title, p_author, p_isbn, p_category, p_description), v_uid, p_mode,
          case when p_mode = 'rent' then null else p_price end,
          case when p_mode = 'buy' then null else p_rental_fee end,
          case when p_mode = 'buy' then null else p_rental_days end,
          case when p_mode = 'buy' then null else p_deposit end,
          p_condition, p_condition, nullif(trim(p_condition_notes), ''), coalesce(p_condition_report, '{}'::jsonb),
          'book_bee', 'available', now())
  returning id into v_listing;

  insert into listing_photos (listing_id, url, storage_path, slot, position)
  select v_listing, '/api/photos/' || (x.v ->> 'path'), x.v ->> 'path', nullif(x.v ->> 'slot', ''), x.i - 1
    from jsonb_array_elements(p_photos) with ordinality as x(v, i);

  insert into verification_reviews (listing_id, reviewer_id, decision, assessed_condition, photos_match, price_fair, notes)
  values (v_listing, v_uid, 'approved', p_condition, true, true, 'Book Bee stock, inspected in hand');
  insert into stock_acquisitions (listing_id, cost, acquired_from, notes, created_by)
  values (v_listing, p_cost, nullif(trim(p_acquired_from), ''), nullif(trim(p_notes), ''), v_uid);
  insert into audit_log (actor, action, entity, entity_id, detail)
  values (v_uid, 'add_stock', 'listing', v_listing, jsonb_build_object('cost', p_cost, 'condition', p_condition));
  return v_listing;
end $$;
revoke execute on function add_house_stock(text, text, text, text, text, listing_mode, numeric, numeric, int, numeric, int, text, jsonb, jsonb, numeric, text, text) from public, anon;
grant execute on function add_house_stock(text, text, text, text, text, listing_mode, numeric, numeric, int, numeric, int, text, jsonb, jsonb, numeric, text, text) to authenticated;

-- House stock earns Book Bee the full amount and owes no seller payout.
create or replace function order_item_commission() returns trigger
language plpgsql security definer set search_path = public as $$
declare s platform_settings; v_gross numeric;
begin
  v_gross := coalesce(case when new.kind = 'buy' then new.price else new.rental_fee end, 0);
  if exists (select 1 from listings where id = new.listing_id and source = 'book_bee') then
    new.commission_rate := 1;
    new.commission_amount := v_gross;
    new.seller_payout := 0;
    new.payout_status := 'cancelled'; -- nothing to pay out
    return new;
  end if;
  select * into s from platform_settings where id = 1;
  new.commission_rate := case when new.kind = 'buy' then s.seller_commission_rate else s.rental_commission_rate end;
  new.commission_amount := round(v_gross * new.commission_rate, 2);
  new.seller_payout := v_gross - new.commission_amount;
  new.payout_status := 'pending';
  return new;
end $$;

-- ---------------------------------------------------------------- public read model
-- Same columns as before, plus source; Book Bee's own stock is shown as sold by "Book Bee".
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
       l.source
from listings l
join books b on b.id = l.book_id
join categories c on c.slug = b.category_slug
left join seller_stats s on s.id = l.seller_id;
grant select on listing_cards to anon, authenticated;

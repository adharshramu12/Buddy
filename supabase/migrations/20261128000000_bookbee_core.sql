-- =============================================================================
-- Book Bee — core marketplace schema
-- Buy / Rent / Sell with Book Bee-managed verification, logistics and deposits.
--
-- Business rules enforced here (not in the UI):
--   * New listings always enter `pending_verification`; sellers cannot publish.
--   * Only verified listings (available / reserved / rented) are publicly readable.
--   * Rental fee and refundable deposit are separate columns everywhere and are
--     recorded in separate ledgers (payments vs deposit_transactions).
--   * Order totals are computed in the database from listing prices, never
--     trusted from the client.
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums
create type listing_mode as enum ('buy', 'rent', 'both');
create type listing_status as enum (
  'draft', 'submitted', 'pending_verification', 'approved', 'rejected',
  'available', 'reserved', 'sold', 'rented', 'unavailable'
);
create type line_kind as enum ('buy', 'rent');
create type order_status as enum ('pending_payment', 'confirmed', 'packed', 'out_for_delivery', 'delivered', 'cancelled');
create type payment_status as enum ('initiated', 'pending', 'succeeded', 'failed', 'refunded');
create type payment_method as enum ('upi', 'card', 'netbanking', 'cod');
create type rental_status as enum ('awaiting_delivery', 'active', 'return_requested', 'return_in_transit', 'inspecting', 'completed', 'overdue');
create type deposit_status as enum ('held', 'partially_refunded', 'refunded', 'forfeited');
create type deposit_txn_kind as enum ('collect', 'deduction', 'refund');
create type delivery_kind as enum ('seller_pickup', 'customer_delivery', 'rental_collection');
create type delivery_status as enum ('scheduled', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'failed');
create type verification_decision as enum ('approved', 'rejected', 'needs_changes');
create type app_role as enum ('customer', 'verifier', 'admin');

-- ---------------------------------------------------------------- settings
-- Commercial numbers are proposals, so they live in data, not code.
create table platform_settings (
  id int primary key default 1 check (id = 1),
  seller_commission_rate numeric(5,4) not null default 0.30,   -- proposed 30–35%
  rental_commission_rate numeric(5,4) not null default 0.30,   -- proposed
  platform_fee_rate numeric(5,4) not null default 0,            -- buyer-side fee, off by default
  delivery_fee numeric(10,2) not null default 40,
  free_delivery_over numeric(10,2) not null default 599,
  late_fee_per_day numeric(10,2) not null default 10,           -- proposed, not yet charged automatically
  updated_at timestamptz not null default now()
);
insert into platform_settings (id) values (1);

-- ---------------------------------------------------------------- people
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  phone text,
  city text default 'Vijayawada',
  avatar_url text,
  role app_role not null default 'customer',
  created_at timestamptz not null default now()
);

create table addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  label text not null default 'Home',
  recipient text not null,
  phone text not null,
  line1 text not null,
  line2 text,
  landmark text,
  city text not null default 'Vijayawada',
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index on addresses (user_id);

-- ---------------------------------------------------------------- catalogue
create table categories (
  slug text primary key,
  name text not null,
  group_name text not null,
  sort_order int not null default 0
);

-- A book is the work. A listing is one physical copy offered by one seller.
create table books (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 300),
  author text not null check (length(author) between 1 and 200),
  isbn text check (isbn is null or isbn ~ '^[0-9Xx-]{10,17}$'),
  category_slug text not null references categories (slug),
  description text,
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on books (lower(title));
create index on books (lower(author));
create index on books (isbn);

create table listings (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books (id),
  seller_id uuid not null references profiles (id),
  mode listing_mode not null,
  price numeric(10,2) check (price is null or price > 0),
  rental_fee numeric(10,2) check (rental_fee is null or rental_fee > 0),
  rental_days int check (rental_days is null or rental_days between 3 and 365),
  deposit numeric(10,2) check (deposit is null or deposit >= 0),
  seller_condition int not null check (seller_condition between 1 and 10),
  verified_condition int check (verified_condition between 1 and 10),
  condition_notes text,
  status listing_status not null default 'pending_verification',
  rejection_reason text,
  featured boolean not null default false,
  submitted_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint buy_needs_price check (mode = 'rent' or price is not null),
  constraint rent_needs_terms check (mode = 'buy' or (rental_fee is not null and rental_days is not null and deposit is not null))
);
create index on listings (status);
create index on listings (seller_id);
create index on listings (book_id);

create table listing_photos (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings (id) on delete cascade,
  url text not null,
  position int not null default 0
);
create index on listing_photos (listing_id);

create table verification_reviews (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings (id) on delete cascade,
  reviewer_id uuid references profiles (id),
  decision verification_decision not null,
  assessed_condition int check (assessed_condition between 1 and 10),
  photos_match boolean,
  price_fair boolean,
  notes text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- cart (server copy for signed-in users)
create table cart_items (
  user_id uuid not null references profiles (id) on delete cascade,
  listing_id uuid not null references listings (id) on delete cascade,
  kind line_kind not null,
  added_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

-- ---------------------------------------------------------------- orders & money
create table orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('BB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id uuid not null references profiles (id),
  address_id uuid not null references addresses (id),
  address_snapshot jsonb not null,
  status order_status not null default 'pending_payment',
  purchase_subtotal numeric(10,2) not null default 0,
  rental_subtotal numeric(10,2) not null default 0,
  deposit_total numeric(10,2) not null default 0,   -- held, never revenue
  delivery_fee numeric(10,2) not null default 0,
  platform_fee numeric(10,2) not null default 0,
  total numeric(10,2) not null,
  payment_method payment_method not null,
  created_at timestamptz not null default now()
);
create index on orders (user_id);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders (id) on delete cascade,
  listing_id uuid not null references listings (id),
  kind line_kind not null,
  title text not null,
  author text not null,
  price numeric(10,2),
  rental_fee numeric(10,2),
  rental_days int,
  deposit numeric(10,2),
  seller_id uuid not null references profiles (id)
);
create index on order_items (order_id);

create table payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders (id) on delete cascade,
  method payment_method not null,
  provider text,                -- e.g. 'razorpay' once integrated
  provider_ref text,
  amount numeric(10,2) not null,
  status payment_status not null default 'initiated',
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table rentals (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null unique references order_items (id) on delete cascade,
  user_id uuid not null references profiles (id),
  listing_id uuid not null references listings (id),
  rental_fee numeric(10,2) not null,
  deposit numeric(10,2) not null,
  rental_days int not null,
  condition_at_start int,                 -- verified condition when it left Book Bee
  starts_at timestamptz,                  -- set on delivery
  due_at timestamptz,
  returned_at timestamptz,
  status rental_status not null default 'awaiting_delivery',
  deposit_status deposit_status not null default 'held',
  created_at timestamptz not null default now()
);
create index on rentals (user_id);

create table rental_returns (
  id uuid primary key default gen_random_uuid(),
  rental_id uuid not null unique references rentals (id) on delete cascade,
  requested_at timestamptz not null default now(),
  pickup_slot text,
  received_at timestamptz,
  inspected_by uuid references profiles (id),
  condition_on_return int check (condition_on_return between 1 and 10),
  damage_notes text,
  deduction numeric(10,2) not null default 0 check (deduction >= 0),
  refund_amount numeric(10,2),
  inspected_at timestamptz
);

-- Separate ledger so deposits never mix with fees.
create table deposit_transactions (
  id uuid primary key default gen_random_uuid(),
  rental_id uuid not null references rentals (id) on delete cascade,
  kind deposit_txn_kind not null,
  amount numeric(10,2) not null check (amount >= 0),
  note text,
  created_at timestamptz not null default now()
);

create table deliveries (
  id uuid primary key default gen_random_uuid(),
  kind delivery_kind not null,
  order_id uuid references orders (id) on delete cascade,
  listing_id uuid references listings (id) on delete cascade,
  rental_id uuid references rentals (id) on delete cascade,
  status delivery_status not null default 'scheduled',
  tracking_note text,
  eta date,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table delivery_events (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references deliveries (id) on delete cascade,
  status delivery_status not null,
  note text,
  created_at timestamptz not null default now()
);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid unique references order_items (id) on delete set null,
  seller_id uuid not null references profiles (id),
  reviewer_id uuid not null references profiles (id),
  rating int not null check (rating between 1 and 10),
  body text check (length(body) <= 1500),
  created_at timestamptz not null default now(),
  check (seller_id <> reviewer_id)
);
create index on reviews (seller_id);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  href text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications (user_id, created_at desc);

create table audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  detail jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- helpers
create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('verifier', 'admin'));
$$;

create or replace function notify(p_user uuid, p_kind text, p_title text, p_body text, p_href text)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, title, body, href) values (p_user, p_kind, p_title, p_body, p_href);
$$;
revoke execute on function notify(uuid, text, text, text, text) from public, anon, authenticated;

-- New auth user → profile row
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name, phone)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1)), new.phone);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Sellers may edit their copy, but never its status or verified fields.
create or replace function guard_listing_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if is_staff() or current_setting('bookbee.system', true) = 'on' then
    return new;
  end if;
  if new.status is distinct from old.status
     or new.verified_condition is distinct from old.verified_condition
     or new.featured is distinct from old.featured
     or new.seller_id is distinct from old.seller_id then
    raise exception 'Listing status and verification are managed by Book Bee';
  end if;
  if old.status not in ('draft', 'rejected') then
    raise exception 'Only draft or rejected listings can be edited';
  end if;
  return new;
end $$;
create trigger listings_guard before update on listings for each row execute function guard_listing_update();

-- Inserts from clients always land in pending_verification.
create or replace function force_pending() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() and current_setting('bookbee.system', true) is distinct from 'on' then
    new.status := case when new.status = 'draft' then 'draft' else 'pending_verification' end;
    new.verified_condition := null;
    new.featured := false;
    new.seller_id := auth.uid();
  end if;
  if new.status = 'pending_verification' then new.submitted_at := now(); end if;
  return new;
end $$;
create trigger listings_force_pending before insert on listings for each row execute function force_pending();

-- ---------------------------------------------------------------- read models
create or replace view seller_stats with (security_invoker = true) as
select p.id, p.display_name, p.city, p.created_at,
       round(avg(r.rating)::numeric, 1) as rating,
       count(r.id) as review_count
from profiles p
left join reviews r on r.seller_id = p.id
group by p.id;

create or replace view listing_cards with (security_invoker = true) as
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

-- ---------------------------------------------------------------- RLS
alter table platform_settings enable row level security;
alter table profiles enable row level security;
alter table addresses enable row level security;
alter table categories enable row level security;
alter table books enable row level security;
alter table listings enable row level security;
alter table listing_photos enable row level security;
alter table verification_reviews enable row level security;
alter table cart_items enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table payments enable row level security;
alter table rentals enable row level security;
alter table rental_returns enable row level security;
alter table deposit_transactions enable row level security;
alter table deliveries enable row level security;
alter table delivery_events enable row level security;
alter table reviews enable row level security;
alter table notifications enable row level security;
alter table audit_log enable row level security;

create policy "settings readable" on platform_settings for select using (true);
create policy "settings staff" on platform_settings for update using (is_staff());

create policy "profiles public read" on profiles for select using (true);
create policy "profiles self update" on profiles for update using (id = auth.uid()) with check (id = auth.uid() and role = (select role from profiles where id = auth.uid()));

create policy "addresses own" on addresses for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "categories read" on categories for select using (true);
create policy "categories staff" on categories for all using (is_staff()) with check (is_staff());

create policy "books read" on books for select using (true);
create policy "books create" on books for insert to authenticated with check (created_by = auth.uid());

create policy "listings public verified" on listings for select
  using (status in ('available', 'reserved', 'rented') or seller_id = auth.uid() or is_staff());
create policy "listings seller insert" on listings for insert to authenticated with check (seller_id = auth.uid());
create policy "listings seller update" on listings for update to authenticated using (seller_id = auth.uid() or is_staff());
create policy "listings seller delete draft" on listings for delete to authenticated using (seller_id = auth.uid() and status in ('draft', 'rejected'));

create policy "photos read" on listing_photos for select
  using (exists (select 1 from listings l where l.id = listing_id));
create policy "photos seller write" on listing_photos for all to authenticated
  using (exists (select 1 from listings l where l.id = listing_id and l.seller_id = auth.uid() and l.status in ('draft', 'rejected', 'pending_verification')))
  with check (exists (select 1 from listings l where l.id = listing_id and l.seller_id = auth.uid() and l.status in ('draft', 'rejected', 'pending_verification')));

create policy "verification seller read" on verification_reviews for select
  using (is_staff() or exists (select 1 from listings l where l.id = listing_id and l.seller_id = auth.uid()));
create policy "verification staff write" on verification_reviews for insert with check (is_staff());

create policy "cart own" on cart_items for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "orders own" on orders for select using (user_id = auth.uid() or is_staff());
create policy "order items own" on order_items for select
  using (is_staff() or seller_id = auth.uid() or exists (select 1 from orders o where o.id = order_id and o.user_id = auth.uid()));
create policy "payments own" on payments for select
  using (is_staff() or exists (select 1 from orders o where o.id = order_id and o.user_id = auth.uid()));
create policy "rentals own" on rentals for select using (user_id = auth.uid() or is_staff());
create policy "returns own" on rental_returns for select
  using (is_staff() or exists (select 1 from rentals r where r.id = rental_id and r.user_id = auth.uid()));
create policy "deposits own" on deposit_transactions for select
  using (is_staff() or exists (select 1 from rentals r where r.id = rental_id and r.user_id = auth.uid()));
create policy "deliveries own" on deliveries for select
  using (is_staff()
         or exists (select 1 from orders o where o.id = order_id and o.user_id = auth.uid())
         or exists (select 1 from rentals r where r.id = rental_id and r.user_id = auth.uid())
         or exists (select 1 from listings l where l.id = listing_id and l.seller_id = auth.uid()));
create policy "delivery events own" on delivery_events for select
  using (exists (select 1 from deliveries d where d.id = delivery_id));

create policy "reviews read" on reviews for select using (true);
create policy "reviews write own purchase" on reviews for insert to authenticated
  with check (
    reviewer_id = auth.uid()
    and exists (
      select 1 from order_items oi join orders o on o.id = oi.order_id
      where oi.id = order_item_id and o.user_id = auth.uid() and oi.seller_id = reviews.seller_id and o.status = 'delivered'
    )
  );

create policy "notifications own" on notifications for select using (user_id = auth.uid());
create policy "notifications mark read" on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "audit staff" on audit_log for select using (is_staff());

-- ---------------------------------------------------------------- RPC: submit a listing
create or replace function submit_listing(
  p_title text, p_author text, p_isbn text, p_category text, p_description text,
  p_mode listing_mode, p_price numeric, p_rental_fee numeric, p_rental_days int, p_deposit numeric,
  p_condition int, p_condition_notes text, p_photos text[]
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_book uuid;
  v_listing uuid;
  i int;
begin
  if v_uid is null then raise exception 'Sign in to sell on Book Bee'; end if;
  if p_mode <> 'rent' and coalesce(p_price, 0) <= 0 then raise exception 'Enter a selling price'; end if;
  if p_mode <> 'buy' and (coalesce(p_rental_fee, 0) <= 0 or coalesce(p_rental_days, 0) < 3 or p_deposit is null) then
    raise exception 'Rental needs a fee, a duration of at least 3 days and a refundable deposit';
  end if;
  if coalesce(array_length(p_photos, 1), 0) = 0 then raise exception 'Add at least one photo of the book'; end if;

  if nullif(trim(p_isbn), '') is not null then
    select id into v_book from books where replace(isbn, '-', '') = replace(trim(p_isbn), '-', '') limit 1;
  end if;
  if v_book is null then
    insert into books (title, author, isbn, category_slug, description, created_by)
    values (trim(p_title), trim(p_author), nullif(trim(p_isbn), ''), p_category, p_description, v_uid)
    returning id into v_book;
  end if;

  insert into listings (book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, condition_notes, status)
  values (v_book, v_uid, p_mode,
          case when p_mode = 'rent' then null else p_price end,
          case when p_mode = 'buy' then null else p_rental_fee end,
          case when p_mode = 'buy' then null else p_rental_days end,
          case when p_mode = 'buy' then null else p_deposit end,
          p_condition, p_condition_notes, 'pending_verification')
  returning id into v_listing;

  for i in 1 .. array_length(p_photos, 1) loop
    insert into listing_photos (listing_id, url, position) values (v_listing, p_photos[i], i - 1);
  end loop;

  insert into deliveries (kind, listing_id, status, tracking_note)
  values ('seller_pickup', v_listing, 'scheduled', 'Book Bee will collect the book for physical verification');

  perform notify(v_uid, 'listing', 'Listing submitted', trim(p_title) || ' is waiting for Book Bee verification.', '/sell/listings');
  insert into audit_log (actor, action, entity, entity_id) values (v_uid, 'submit', 'listing', v_listing);
  return v_listing;
end $$;
grant execute on function submit_listing to authenticated;

-- Rejected → edited → back in the queue
create or replace function resubmit_listing(p_listing uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('bookbee.system', 'on', true);
  update listings set status = 'pending_verification', rejection_reason = null, submitted_at = now()
  where id = p_listing and seller_id = auth.uid() and status in ('rejected', 'draft');
  if not found then raise exception 'This listing cannot be resubmitted'; end if;
  insert into audit_log (actor, action, entity, entity_id) values (auth.uid(), 'resubmit', 'listing', p_listing);
end $$;
grant execute on function resubmit_listing to authenticated;

-- ---------------------------------------------------------------- RPC: verification decision (staff)
create or replace function verify_listing(
  p_listing uuid, p_decision verification_decision, p_condition int, p_photos_match boolean, p_price_fair boolean, p_notes text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_seller uuid; v_title text;
begin
  if not is_staff() then raise exception 'Staff only'; end if;
  select l.seller_id, b.title into v_seller, v_title from listings l join books b on b.id = l.book_id where l.id = p_listing;
  insert into verification_reviews (listing_id, reviewer_id, decision, assessed_condition, photos_match, price_fair, notes)
  values (p_listing, auth.uid(), p_decision, p_condition, p_photos_match, p_price_fair, p_notes);
  if p_decision = 'approved' then
    update listings set status = 'available', verified_condition = p_condition, verified_at = now(), rejection_reason = null where id = p_listing;
    perform notify(v_seller, 'listing', 'Listing approved', v_title || ' is now live on Book Bee.', '/books/' || p_listing);
  else
    update listings set status = 'rejected', rejection_reason = coalesce(p_notes, 'Did not pass verification') where id = p_listing;
    perform notify(v_seller, 'listing', 'Listing needs changes', coalesce(p_notes, ''), '/sell/listings');
  end if;
  insert into audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'verify', 'listing', p_listing, jsonb_build_object('decision', p_decision, 'condition', p_condition));
end $$;
grant execute on function verify_listing to authenticated;

-- ---------------------------------------------------------------- RPC: quote + place order
-- p_lines: [{ "listing_id": uuid, "kind": "buy" | "rent" }, ...]
create or replace function quote_order(p_lines jsonb)
returns table (purchase numeric, rentals numeric, deposits numeric, delivery numeric, platform_fee numeric, total numeric)
language plpgsql stable security definer set search_path = public as $$
declare s platform_settings; v_goods numeric;
begin
  select * into s from platform_settings where id = 1;
  select coalesce(sum(case when x.kind = 'buy' then l.price end), 0),
         coalesce(sum(case when x.kind = 'rent' then l.rental_fee end), 0),
         coalesce(sum(case when x.kind = 'rent' then l.deposit end), 0)
    into purchase, rentals, deposits
  from jsonb_to_recordset(p_lines) as x(listing_id uuid, kind line_kind)
  join listings l on l.id = x.listing_id;
  v_goods := purchase + rentals;
  delivery := case when jsonb_array_length(p_lines) = 0 or v_goods >= s.free_delivery_over then 0 else s.delivery_fee end;
  platform_fee := round(purchase * s.platform_fee_rate);
  total := v_goods + delivery + platform_fee + deposits;
  return next;
end $$;
grant execute on function quote_order to anon, authenticated;

create or replace function place_order(p_lines jsonb, p_address uuid, p_method payment_method)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_addr addresses;
  v_order uuid;
  v_item uuid;
  v_rental uuid;
  v_delivery uuid;
  q record;
  x record;
  l record;
begin
  if v_uid is null then raise exception 'Sign in to check out'; end if;
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then raise exception 'Your bag is empty'; end if;

  select * into v_addr from addresses where id = p_address and user_id = v_uid;
  if not found then raise exception 'Choose a delivery address'; end if;

  perform set_config('bookbee.system', 'on', true);

  -- Lock every copy and validate the requested mode.
  for x in select * from jsonb_to_recordset(p_lines) as t(listing_id uuid, kind line_kind) loop
    select * into l from listings where id = x.listing_id for update;
    if not found or l.status <> 'available' then raise exception 'A book in your bag is no longer available'; end if;
    if l.seller_id = v_uid then raise exception 'You cannot order your own listing'; end if;
    if x.kind = 'buy' and l.mode = 'rent' then raise exception 'One of the books is rent-only'; end if;
    if x.kind = 'rent' and l.mode = 'buy' then raise exception 'One of the books is buy-only'; end if;
  end loop;

  select * into q from quote_order(p_lines);

  insert into orders (user_id, address_id, address_snapshot, purchase_subtotal, rental_subtotal, deposit_total, delivery_fee, platform_fee, total, payment_method, status)
  values (v_uid, v_addr.id, to_jsonb(v_addr), q.purchase, q.rentals, q.deposits, q.delivery, q.platform_fee, q.total, p_method,
          case when p_method = 'cod' then 'confirmed'::order_status else 'pending_payment'::order_status end)
  returning id into v_order;

  for x in select * from jsonb_to_recordset(p_lines) as t(listing_id uuid, kind line_kind) loop
    select l2.*, b.title, b.author into l from listings l2 join books b on b.id = l2.book_id where l2.id = x.listing_id;

    insert into order_items (order_id, listing_id, kind, title, author, price, rental_fee, rental_days, deposit, seller_id)
    values (v_order, l.id, x.kind, l.title, l.author,
            case when x.kind = 'buy' then l.price end,
            case when x.kind = 'rent' then l.rental_fee end,
            case when x.kind = 'rent' then l.rental_days end,
            case when x.kind = 'rent' then l.deposit end,
            l.seller_id)
    returning id into v_item;

    update listings set status = 'reserved' where id = l.id;

    if x.kind = 'rent' then
      insert into rentals (order_item_id, user_id, listing_id, rental_fee, deposit, rental_days, condition_at_start)
      values (v_item, v_uid, l.id, l.rental_fee, l.deposit, l.rental_days, l.verified_condition)
      returning id into v_rental;
      insert into deposit_transactions (rental_id, kind, amount, note) values (v_rental, 'collect', l.deposit, 'Refundable deposit collected at checkout');
    end if;
  end loop;

  insert into payments (order_id, method, amount, status)
  values (v_order, p_method, q.total, case when p_method = 'cod' then 'pending'::payment_status else 'initiated'::payment_status end);

  insert into deliveries (kind, order_id, status, eta, tracking_note)
  values ('customer_delivery', v_order, 'scheduled', current_date + 2, 'Book Bee is preparing your parcel')
  returning id into v_delivery;
  insert into delivery_events (delivery_id, status, note) values (v_delivery, 'scheduled', 'Order received by Book Bee');

  delete from cart_items where user_id = v_uid;

  perform notify(v_uid, 'order', 'Order placed', 'We''ve got it. Your books are being prepared.', '/orders/' || v_order);
  insert into audit_log (actor, action, entity, entity_id, detail) values (v_uid, 'place', 'order', v_order, jsonb_build_object('total', q.total));
  return v_order;
end $$;
grant execute on function place_order to authenticated;

-- Payment provider webhook lands here (call with the service role only).
create or replace function confirm_payment(p_order uuid, p_provider text, p_ref text, p_ok boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('bookbee.system', 'on', true);
  update payments set status = case when p_ok then 'succeeded'::payment_status else 'failed'::payment_status end,
         provider = p_provider, provider_ref = p_ref, failure_reason = p_reason, updated_at = now()
  where order_id = p_order;
  if p_ok then
    update orders set status = 'confirmed' where id = p_order and status = 'pending_payment';
  else
    update orders set status = 'cancelled' where id = p_order and status = 'pending_payment';
    update listings set status = 'available'
    where id in (select listing_id from order_items where order_id = p_order) and status = 'reserved';
  end if;
end $$;
revoke execute on function confirm_payment from public, anon, authenticated;

-- ---------------------------------------------------------------- RPC: rental return
create or replace function request_return(p_rental uuid, p_slot text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  update rentals set status = 'return_requested'
  where id = p_rental and user_id = auth.uid() and status in ('active', 'overdue');
  if not found then raise exception 'This rental cannot be returned right now'; end if;
  insert into rental_returns (rental_id, pickup_slot) values (p_rental, p_slot)
  on conflict (rental_id) do update set pickup_slot = excluded.pickup_slot, requested_at = now();
  insert into deliveries (kind, rental_id, status, tracking_note)
  values ('rental_collection', p_rental, 'scheduled', 'Pickup: ' || coalesce(p_slot, 'Book Bee will call to confirm'))
  returning id into v_id;
  insert into delivery_events (delivery_id, status, note) values (v_id, 'scheduled', 'Return pickup scheduled');
  perform notify(auth.uid(), 'rental', 'Return scheduled', 'We''ll collect the book and inspect it before refunding your deposit.', '/library');
end $$;
grant execute on function request_return to authenticated;

-- Staff: inspection → deduction → refund. Deposit math lives here.
create or replace function complete_inspection(p_rental uuid, p_condition int, p_deduction numeric, p_notes text) returns void
language plpgsql security definer set search_path = public as $$
declare r rentals; v_refund numeric;
begin
  if not is_staff() then raise exception 'Staff only'; end if;
  perform set_config('bookbee.system', 'on', true);
  select * into r from rentals where id = p_rental for update;
  if p_deduction < 0 or p_deduction > r.deposit then raise exception 'Deduction must be between 0 and the deposit'; end if;
  v_refund := r.deposit - p_deduction;

  update rental_returns set received_at = coalesce(received_at, now()), inspected_by = auth.uid(), inspected_at = now(),
         condition_on_return = p_condition, damage_notes = p_notes, deduction = p_deduction, refund_amount = v_refund
  where rental_id = p_rental;

  if p_deduction > 0 then
    insert into deposit_transactions (rental_id, kind, amount, note) values (p_rental, 'deduction', p_deduction, p_notes);
  end if;
  if v_refund > 0 then
    insert into deposit_transactions (rental_id, kind, amount, note) values (p_rental, 'refund', v_refund, 'Deposit refund');
  end if;

  update rentals set status = 'completed', returned_at = coalesce(returned_at, now()),
         deposit_status = case when v_refund = r.deposit then 'refunded'::deposit_status
                               when v_refund = 0 then 'forfeited'::deposit_status
                               else 'partially_refunded'::deposit_status end
  where id = p_rental;
  update listings set status = 'available', verified_condition = p_condition where id = r.listing_id;

  perform notify(r.user_id, 'deposit', 'Deposit update',
    case when p_deduction = 0 then 'No damage found. Your full deposit is on its way back.'
         else 'Inspection done. ₹' || v_refund || ' refunded after a ₹' || p_deduction || ' deduction.' end, '/library');
end $$;
grant execute on function complete_inspection to authenticated;

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public) values ('listing-photos', 'listing-photos', true)
on conflict (id) do nothing;

create policy "listing photos read" on storage.objects for select using (bucket_id = 'listing-photos');
create policy "listing photos upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "listing photos delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Book Bee: full setup (schema + sample data). Paste into Supabase -> SQL Editor -> Run. Run once.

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


-- ================= sample data =================
-- Generated by scripts/build-seed.mjs — do not edit by hand.
select set_config('bookbee.system', 'on', false);

insert into categories (slug, name, group_name, sort_order) values ('general-fiction', 'General Fiction', 'Fiction', 0) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('literary-fiction', 'Literary Fiction', 'Fiction', 1) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('fantasy', 'Fantasy', 'Fiction', 2) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('science-fiction', 'Science Fiction', 'Fiction', 3) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('mystery', 'Mystery', 'Fiction', 4) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('thriller', 'Thriller', 'Fiction', 5) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('historical-fiction', 'Historical Fiction', 'Fiction', 6) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('biography', 'Biography', 'Non-Fiction', 7) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('self-help', 'Self-Help', 'Non-Fiction', 8) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('history', 'History', 'Non-Fiction', 9) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('psychology', 'Psychology', 'Non-Fiction', 10) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('business', 'Business', 'Non-Fiction', 11) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('finance', 'Finance', 'Non-Fiction', 12) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('romance', 'Romance', 'Romance', 13) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('contemporary-romance', 'Contemporary Romance', 'Romance', 14) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('horror', 'Horror', 'Horror', 15) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('psychological-horror', 'Psychological Horror', 'Horror', 16) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('engineering', 'Engineering', 'Education', 17) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('technology', 'Technology', 'Education', 18) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('competitive-exams', 'Competitive Exams', 'Education', 19) on conflict (slug) do nothing;
insert into categories (slug, name, group_name, sort_order) values ('textbooks', 'Textbooks', 'Education', 20) on conflict (slug) do nothing;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at) values ('00000000-0000-0000-0000-000000000000', '5e11e000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'seller-0001@seed.bookbee.local', '', now(), jsonb_build_object('full_name', 'Ananya R.'), '2026-03-02', now()) on conflict (id) do nothing;
update profiles set city = 'Benz Circle, Vijayawada', created_at = '2026-03-02' where id = '5e11e000-0000-4000-8000-000000000001';
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at) values ('00000000-0000-0000-0000-000000000000', '5e11e000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'seller-0002@seed.bookbee.local', '', now(), jsonb_build_object('full_name', 'Karthik V.'), '2026-04-11', now()) on conflict (id) do nothing;
update profiles set city = 'Gunadala, Vijayawada', created_at = '2026-04-11' where id = '5e11e000-0000-4000-8000-000000000002';
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at) values ('00000000-0000-0000-0000-000000000000', '5e11e000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'seller-0003@seed.bookbee.local', '', now(), jsonb_build_object('full_name', 'Meghana S.'), '2026-05-19', now()) on conflict (id) do nothing;
update profiles set city = 'Moghalrajpuram, Vijayawada', created_at = '2026-05-19' where id = '5e11e000-0000-4000-8000-000000000003';
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at) values ('00000000-0000-0000-0000-000000000000', '5e11e000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'seller-0004@seed.bookbee.local', '', now(), jsonb_build_object('full_name', 'Rahul T.'), '2026-07-07', now()) on conflict (id) do nothing;
update profiles set city = 'Poranki, Vijayawada', created_at = '2026-07-07' where id = '5e11e000-0000-4000-8000-000000000004';

insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000001', 'The Midnight Library', 'Matt Haig', '9781786892737', 'general-fiction', 'Between life and death there is a library. Paperback, read once, spine uncreased. A gentle, quick read about the lives we didn''t live.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000001', 'b00c0000-0000-4000-8000-000000000001', '5e11e000-0000-4000-8000-000000000001', 'both', 249, 69, 14, 150, 9, 9, 'Light shelf wear on corners. No markings.', 'available', true, '2026-11-20', '2026-11-20') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000002', 'Atomic Habits', 'James Clear', '9781847941831', 'self-help', 'The well-thumbed copy everyone borrows. Some pencil underlines in chapter 3, otherwise clean.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000002', 'b00c0000-0000-4000-8000-000000000002', '5e11e000-0000-4000-8000-000000000002', 'both', 299, 59, 14, 180, 8, 7, 'Pencil underlines, chapter 3. Cover slightly bowed.', 'available', true, '2026-11-18', '2026-11-18') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000003', 'Project Hail Mary', 'Andy Weir', '9781529100624', 'science-fiction', 'Hardback. A lone astronaut, a dying sun and the best friendship in recent sci-fi.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000003', 'b00c0000-0000-4000-8000-000000000003', '5e11e000-0000-4000-8000-000000000003', 'buy', 449, null, null, null, 10, 9, 'Dust jacket intact, tiny nick at top edge.', 'available', true, '2026-11-22', '2026-11-22') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000004', 'The Silent Patient', 'Alex Michaelides', '9781409181637', 'thriller', 'A woman shoots her husband and never speaks again. Read it in one night, so did the last three people who rented it.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000004', 'b00c0000-0000-4000-8000-000000000004', '5e11e000-0000-4000-8000-000000000001', 'rent', null, 49, 10, 150, 8, 8, 'Reading crease on spine.', 'available', true, '2026-11-15', '2026-11-15') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000005', 'Sapiens', 'Yuval Noah Harari', '9780099590088', 'history', 'A brief history of humankind. Paperback, clean pages.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000005', 'b00c0000-0000-4000-8000-000000000005', '5e11e000-0000-4000-8000-000000000004', 'both', 329, 79, 21, 200, 8, 8, 'Minor yellowing on page edges.', 'available', false, '2026-11-10', '2026-11-10') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000006', 'It Ends with Us', 'Colleen Hoover', '9781471156267', 'contemporary-romance', 'Bring tissues. Paperback in very good shape.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000006', 'b00c0000-0000-4000-8000-000000000006', '5e11e000-0000-4000-8000-000000000003', 'both', 219, 49, 14, 120, 9, 9, 'Like new.', 'available', true, '2026-11-21', '2026-11-21') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000007', 'The Psychology of Money', 'Morgan Housel', '9789390166268', 'finance', 'Nineteen short stories about how people think about money. Indian edition.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000007', 'b00c0000-0000-4000-8000-000000000007', '5e11e000-0000-4000-8000-000000000002', 'buy', 199, null, null, null, 7, 7, 'Highlighted in places. Name written on first page.', 'available', false, '2026-11-08', '2026-11-08') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000008', 'Engineering Mathematics', 'B. S. Grewal', '9788174091956', 'engineering', 'Higher Engineering Mathematics, 44th edition. The semester survival kit. Renting is the smart move here.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000008', 'b00c0000-0000-4000-8000-000000000008', '5e11e000-0000-4000-8000-000000000004', 'both', 549, 149, 120, 400, 7, 6, 'Solved examples marked in pen across units 2–4. Binding firm.', 'available', true, '2026-11-19', '2026-11-19') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000009', 'The Hobbit', 'J. R. R. Tolkien', '9780261102217', 'fantasy', 'There and back again. Classic paperback edition.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000009', 'b00c0000-0000-4000-8000-000000000009', '5e11e000-0000-4000-8000-000000000001', 'both', 259, 59, 14, 150, 8, 8, 'Small coffee ring on back cover.', 'available', false, '2026-11-05', '2026-11-05') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000010', 'Thinking, Fast and Slow', 'Daniel Kahneman', '9780141033570', 'psychology', 'Two systems, endless biases. Dense, brilliant, worth renting first.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000010', 'b00c0000-0000-4000-8000-000000000010', '5e11e000-0000-4000-8000-000000000003', 'both', 349, 79, 21, 220, 9, 8, 'Spine has two light reading creases.', 'available', false, '2026-11-12', '2026-11-12') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000011', 'Gone Girl', 'Gillian Flynn', '9780753827666', 'mystery', 'Amazing Amy is missing. Nobody is who you think.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000011', 'b00c0000-0000-4000-8000-000000000011', '5e11e000-0000-4000-8000-000000000002', 'rent', null, 49, 10, 140, 7, 7, 'Edges worn, pages clean.', 'available', false, '2026-11-03', '2026-11-03') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000012', 'Wings of Fire', 'A. P. J. Abdul Kalam', '9788173711466', 'biography', 'An autobiography that half of India has read at least once. Time for the other half.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000012', 'b00c0000-0000-4000-8000-000000000012', '5e11e000-0000-4000-8000-000000000004', 'buy', 149, null, null, null, 8, 8, 'Clean copy.', 'available', true, '2026-11-17', '2026-11-17') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000013', 'The Haunting of Hill House', 'Shirley Jackson', '9780141191447', 'psychological-horror', 'Penguin Modern Classics. Whatever walked there, walked alone.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000013', 'b00c0000-0000-4000-8000-000000000013', '5e11e000-0000-4000-8000-000000000001', 'both', 279, 59, 14, 160, 9, 9, 'Near new.', 'available', false, '2026-11-14', '2026-11-14') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000014', 'Indian Polity', 'M. Laxmikanth', '9789355323946', 'competitive-exams', '7th edition. Every UPSC aspirant''s companion. Rent it for the season, return it after prelims.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000014', 'b00c0000-0000-4000-8000-000000000014', '5e11e000-0000-4000-8000-000000000002', 'both', 499, 129, 90, 350, 8, 8, 'Tabs on chapter starts, removable.', 'available', true, '2026-11-23', '2026-11-23') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000015', 'Pride and Prejudice', 'Jane Austen', '9780141439518', 'romance', 'Penguin Classics. It is a truth universally acknowledged that this should be on your shelf.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000015', 'b00c0000-0000-4000-8000-000000000015', '5e11e000-0000-4000-8000-000000000003', 'buy', 169, null, null, null, 6, 6, 'Well loved. Cover creased, spine faded.', 'available', false, '2026-10-29', '2026-10-29') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000016', 'Clean Code', 'Robert C. Martin', '9780132350884', 'technology', 'A handbook of agile software craftsmanship. For the second-year CSE crowd.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000016', 'b00c0000-0000-4000-8000-000000000016', '5e11e000-0000-4000-8000-000000000004', 'both', 449, 99, 30, 300, 9, 8, 'Small dent on back cover.', 'available', false, '2026-11-16', '2026-11-16') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000017', 'The Kite Runner', 'Khaled Hosseini', '9781408824856', 'literary-fiction', 'For you, a thousand times over.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000017', 'b00c0000-0000-4000-8000-000000000017', '5e11e000-0000-4000-8000-000000000001', 'both', 229, 49, 14, 130, 8, 8, 'Clean, faint shelf wear.', 'available', false, '2026-11-01', '2026-11-01') on conflict (id) do nothing;
insert into books (id, title, author, isbn, category_slug, description) values ('b00c0000-0000-4000-8000-000000000018', 'The Book Thief', 'Markus Zusak', '9780552773898', 'historical-fiction', 'Narrated by Death. Somehow, a warm book.') on conflict (id) do nothing;
insert into listings (id, book_id, seller_id, mode, price, rental_fee, rental_days, deposit, seller_condition, verified_condition, condition_notes, status, featured, created_at, verified_at) values ('b00c0000-0000-4000-8000-000000000018', 'b00c0000-0000-4000-8000-000000000018', '5e11e000-0000-4000-8000-000000000002', 'rent', null, 59, 21, 150, 9, 9, 'Like new.', 'available', false, '2026-11-24', '2026-11-24') on conflict (id) do nothing;

insert into reviews (seller_id, reviewer_id, rating, body) values ('5e11e000-0000-4000-8000-000000000001', '5e11e000-0000-4000-8000-000000000002', 10, 'Exactly as described. Wrapped in brown paper with a little bee sticker.');
insert into reviews (seller_id, reviewer_id, rating, body) values ('5e11e000-0000-4000-8000-000000000001', '5e11e000-0000-4000-8000-000000000003', 9, 'Condition matched the verified score.');
insert into reviews (seller_id, reviewer_id, rating, body) values ('5e11e000-0000-4000-8000-000000000002', '5e11e000-0000-4000-8000-000000000001', 9, 'Smooth rental, deposit came back in two days.');
insert into reviews (seller_id, reviewer_id, rating, body) values ('5e11e000-0000-4000-8000-000000000003', '5e11e000-0000-4000-8000-000000000004', 9, 'Lovely copy.');
insert into reviews (seller_id, reviewer_id, rating, body) values ('5e11e000-0000-4000-8000-000000000004', '5e11e000-0000-4000-8000-000000000001', 8, 'Some pen marks, but they were listed. Fair.');


-- ================= API grants =================
-- Newer Supabase projects don't auto-grant API roles on new public tables.
-- Grants open the door; row-level security (already enabled on every table) decides which rows.

grant usage on schema public to anon, authenticated, service_role;

-- Reads: RLS filters rows (unverified listings, other people's orders, etc. stay hidden).
grant select on all tables in schema public to anon, authenticated;

-- Writes, only where a policy lets a signed-in user act directly.
grant insert, update, delete on public.addresses to authenticated;
grant insert on public.books to authenticated;
grant insert, update, delete on public.listings to authenticated;
grant insert, update, delete on public.listing_photos to authenticated;
grant insert, update, delete on public.cart_items to authenticated;
grant insert on public.reviews to authenticated;
grant update on public.profiles to authenticated;
grant update on public.notifications to authenticated;

-- Functions: allow all, then take back the two that must stay internal.
grant execute on all functions in schema public to anon, authenticated;
revoke execute on function public.notify(uuid, text, text, text, text) from anon, authenticated;
revoke execute on function public.confirm_payment(uuid, text, text, boolean, text) from anon, authenticated;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Check: both should be true
select has_table_privilege('anon', 'public.categories', 'select') as anon_can_read,
       has_function_privilege('authenticated', 'public.place_order(jsonb, uuid, payment_method)', 'execute') as can_checkout;


-- ================= order lifecycle =================
-- =============================================================================
-- Book Bee — order & rental lifecycle
--   confirmed → packed → out_for_delivery → delivered
--   delivered: bought copies become 'sold'; rented copies become 'rented' and the
--              rental clock starts (starts_at / due_at); buyers can now review.
--   cancel:    customer (before packing) or ops; copies go back on the shelf,
--              held deposits are marked refunded.
--   returns:   active/overdue → return_requested → inspecting → complete_inspection()
--   overdue:   mark_overdue_rentals() flags late rentals (scheduled daily if pg_cron is on).
-- Ops actions work for staff users AND from the Supabase SQL Editor / service role,
-- so the team can run the business before an admin screen exists.
-- =============================================================================

-- Staff user, service role, or someone running SQL directly in the dashboard.
create or replace function is_operator() returns boolean
language sql stable security definer set search_path = public as $$
  select is_staff()
      or coalesce(auth.role(), '') = 'service_role'
      or session_user in ('postgres', 'supabase_admin');
$$;

-- Earlier staff RPCs only accepted staff *users*; let ops run them from SQL too.
create or replace function verify_listing(
  p_listing uuid, p_decision verification_decision, p_condition int, p_photos_match boolean, p_price_fair boolean, p_notes text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_seller uuid; v_title text;
begin
  if not is_operator() then raise exception 'Staff only'; end if;
  perform set_config('bookbee.system', 'on', true);
  select l.seller_id, b.title into v_seller, v_title from listings l join books b on b.id = l.book_id where l.id = p_listing;
  if v_seller is null then raise exception 'Listing not found'; end if;
  insert into verification_reviews (listing_id, reviewer_id, decision, assessed_condition, photos_match, price_fair, notes)
  values (p_listing, auth.uid(), p_decision, p_condition, p_photos_match, p_price_fair, p_notes);
  if p_decision = 'approved' then
    update listings set status = 'available', verified_condition = p_condition, verified_at = now(), rejection_reason = null where id = p_listing;
    update deliveries set status = 'delivered', updated_at = now() where listing_id = p_listing and kind = 'seller_pickup' and status <> 'delivered';
    perform notify(v_seller, 'listing', 'Listing approved', v_title || ' is now live on Book Bee.', '/books/' || p_listing);
  else
    update listings set status = 'rejected', rejection_reason = coalesce(p_notes, 'Did not pass verification') where id = p_listing;
    perform notify(v_seller, 'listing', 'Listing needs changes', coalesce(p_notes, ''), '/sell/listings');
  end if;
  insert into audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'verify', 'listing', p_listing, jsonb_build_object('decision', p_decision, 'condition', p_condition));
end $$;

create or replace function complete_inspection(p_rental uuid, p_condition int, p_deduction numeric, p_notes text) returns void
language plpgsql security definer set search_path = public as $$
declare r rentals; v_refund numeric;
begin
  if not is_operator() then raise exception 'Staff only'; end if;
  perform set_config('bookbee.system', 'on', true);
  select * into r from rentals where id = p_rental for update;
  if not found then raise exception 'Rental not found'; end if;
  if r.status not in ('return_requested', 'return_in_transit', 'inspecting') then raise exception 'This rental has not been returned yet'; end if;
  if p_deduction < 0 or p_deduction > r.deposit then raise exception 'Deduction must be between 0 and the deposit'; end if;
  v_refund := r.deposit - p_deduction;

  insert into rental_returns (rental_id) values (p_rental) on conflict (rental_id) do nothing;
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
  update deliveries set status = 'delivered', updated_at = now() where rental_id = p_rental and kind = 'rental_collection' and status <> 'delivered';

  perform notify(r.user_id, 'deposit', 'Deposit update',
    case when p_deduction = 0 then 'No damage found. Your full deposit is on its way back.'
         else 'Inspection done. Rs ' || v_refund || ' refunded after a Rs ' || p_deduction || ' deduction.' end, '/library');
end $$;

-- ---------------------------------------------------------------- move an order forward
create or replace function advance_order(p_order uuid, p_status order_status, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  o orders;
  v_delivery uuid;
  v_rank int;
  v_cur int;
  it record;
begin
  if not is_operator() then raise exception 'Staff only'; end if;
  perform set_config('bookbee.system', 'on', true);

  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Order not found'; end if;
  if o.status = 'cancelled' then raise exception 'Order is cancelled'; end if;
  if p_status not in ('confirmed', 'packed', 'out_for_delivery', 'delivered') then
    raise exception 'Use cancel_order() to cancel';
  end if;

  v_rank := array_position(array['pending_payment','confirmed','packed','out_for_delivery','delivered']::order_status[], p_status);
  v_cur  := array_position(array['pending_payment','confirmed','packed','out_for_delivery','delivered']::order_status[], o.status);
  if v_rank <= v_cur then raise exception 'Order is already %', o.status; end if;

  update orders set status = p_status where id = p_order;

  select id into v_delivery from deliveries where order_id = p_order and kind = 'customer_delivery' order by created_at limit 1;
  if v_delivery is not null then
    update deliveries
       set status = case p_status when 'packed' then 'picked_up'::delivery_status
                                  when 'out_for_delivery' then 'out_for_delivery'::delivery_status
                                  when 'delivered' then 'delivered'::delivery_status
                                  else status end,
           tracking_note = coalesce(p_note, tracking_note),
           updated_at = now()
     where id = v_delivery;
    if p_status <> 'confirmed' then
      insert into delivery_events (delivery_id, status, note)
      values (v_delivery,
              case p_status when 'packed' then 'picked_up'::delivery_status
                            when 'out_for_delivery' then 'out_for_delivery'::delivery_status
                            else 'delivered'::delivery_status end,
              coalesce(p_note, case p_status when 'packed' then 'Packed by Book Bee'
                                             when 'out_for_delivery' then 'Out for delivery'
                                             else 'Delivered' end));
    end if;
  end if;

  if p_status = 'delivered' then
    for it in select * from order_items where order_id = p_order loop
      if it.kind = 'buy' then
        update listings set status = 'sold' where id = it.listing_id;
      else
        update listings set status = 'rented' where id = it.listing_id;
        update rentals set status = 'active', starts_at = now(), due_at = now() + make_interval(days => rental_days)
         where order_item_id = it.id and status = 'awaiting_delivery';
      end if;
    end loop;
    -- Pay-on-delivery is collected at the door.
    update payments set status = 'succeeded', updated_at = now() where order_id = p_order and method = 'cod' and status = 'pending';
    perform notify(o.user_id, 'order', 'Delivered', 'Your books have arrived. Happy reading! Rate the seller from your Library.', '/library');
  elsif p_status = 'out_for_delivery' then
    perform notify(o.user_id, 'order', 'Out for delivery', 'Your Book Bee parcel is on its way today.', '/orders/' || p_order);
  elsif p_status = 'packed' then
    perform notify(o.user_id, 'order', 'Packed', 'Your books are packed and ready to go.', '/orders/' || p_order);
  end if;

  insert into audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'advance', 'order', p_order, jsonb_build_object('to', p_status));
end $$;

-- ---------------------------------------------------------------- cancel an order
-- Customers can cancel their own order until it is packed; ops can cancel until delivered.
create or replace function cancel_order(p_order uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o orders; v_ops boolean := is_operator();
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Order not found'; end if;
  if not v_ops and o.user_id is distinct from auth.uid() then raise exception 'Order not found'; end if;
  if o.status = 'cancelled' then return; end if;
  if o.status = 'delivered' then raise exception 'Delivered orders cannot be cancelled'; end if;
  if not v_ops and o.status not in ('pending_payment', 'confirmed') then
    raise exception 'This order is already packed. Contact Book Bee to cancel it.';
  end if;

  perform set_config('bookbee.system', 'on', true);
  update orders set status = 'cancelled' where id = p_order;
  update listings set status = 'available'
   where id in (select listing_id from order_items where order_id = p_order) and status = 'reserved';
  -- Held deposits were never earned: release them in full.
  insert into deposit_transactions (rental_id, kind, amount, note)
  select r.id, 'refund', r.deposit, 'Order cancelled'
    from rentals r join order_items oi on oi.id = r.order_item_id
   where oi.order_id = p_order and r.deposit_status = 'held';
  update rentals set deposit_status = 'refunded', status = 'completed'
   where order_item_id in (select id from order_items where order_id = p_order) and status = 'awaiting_delivery';
  update payments set status = case when status = 'succeeded' then 'refunded'::payment_status else 'failed'::payment_status end,
         failure_reason = coalesce(p_reason, 'Order cancelled'), updated_at = now()
   where order_id = p_order;
  update deliveries set status = 'failed', tracking_note = 'Cancelled', updated_at = now()
   where order_id = p_order and status <> 'delivered';

  perform notify(o.user_id, 'order', 'Order cancelled',
    coalesce(p_reason, 'Your order was cancelled. Anything you paid will be refunded.'), '/orders/' || p_order);
  insert into audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'cancel', 'order', p_order, jsonb_build_object('reason', p_reason));
end $$;

-- ---------------------------------------------------------------- returns
-- Ops: the courier has collected the book and it is at Book Bee for inspection.
create or replace function receive_return(p_rental uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_operator() then raise exception 'Staff only'; end if;
  update rentals set status = 'inspecting', returned_at = coalesce(returned_at, now())
   where id = p_rental and status in ('return_requested', 'return_in_transit', 'active', 'overdue');
  if not found then raise exception 'Rental not found or already completed'; end if;
  insert into rental_returns (rental_id, received_at) values (p_rental, now())
  on conflict (rental_id) do update set received_at = coalesce(rental_returns.received_at, now());
  update deliveries set status = 'delivered', updated_at = now()
   where rental_id = p_rental and kind = 'rental_collection' and status <> 'delivered';
end $$;

-- Flag late rentals and remind the reader. Safe to run any time.
create or replace function mark_overdue_rentals() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record;
begin
  for r in update rentals set status = 'overdue'
            where status = 'active' and due_at < now()
            returning id, user_id loop
    n := n + 1;
    perform notify(r.user_id, 'rental', 'Rental overdue', 'Your rental is past its due date. Request a return pickup from your Library.', '/library');
  end loop;
  return n;
end $$;

-- Gentle reminder two days before the due date (once per rental).
create or replace function remind_due_rentals() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record;
begin
  for r in select id, user_id from rentals
            where status = 'active' and due_at between now() and now() + interval '2 days'
              and not exists (select 1 from notifications nt
                               where nt.user_id = rentals.user_id and nt.kind = 'rental_due' and nt.href = '/library#' || rentals.id) loop
    n := n + 1;
    insert into notifications (user_id, kind, title, body, href)
    values (r.user_id, 'rental_due', 'Due soon', 'A rental is due in the next two days. Schedule a return pickup or finish that last chapter.', '/library#' || r.id);
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- permissions
revoke execute on function advance_order(uuid, order_status, text) from public, anon;
revoke execute on function receive_return(uuid) from public, anon;
revoke execute on function mark_overdue_rentals() from public, anon, authenticated;
revoke execute on function remind_due_rentals() from public, anon, authenticated;
grant execute on function is_operator() to anon, authenticated;
grant execute on function cancel_order(uuid, text) to authenticated;
grant execute on function advance_order(uuid, order_status, text) to authenticated;   -- still checks is_operator()
grant execute on function receive_return(uuid) to authenticated;                      -- still checks is_operator()
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------- daily schedule (optional)
-- Uses pg_cron when it's available on the project; skipped quietly otherwise.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('bookbee-overdue', '30 3 * * *', 'select public.mark_overdue_rentals(); select public.remind_due_rentals();');
exception when others then
  raise notice 'pg_cron not available (%). Run mark_overdue_rentals() daily another way.', sqlerrm;
end $$;

-- Check: should list the new functions
select proname from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('advance_order', 'cancel_order', 'receive_return', 'mark_overdue_rentals', 'remind_due_rentals', 'is_operator')
 order by 1;


-- ================= admin + onboarding =================
-- =============================================================================
-- Book Bee — admin dashboard support + new-user onboarding
-- =============================================================================

-- ---------------------------------------------------------------- onboarding
alter table profiles add column if not exists onboarded_at timestamptz;
alter table profiles add column if not exists interests text[] not null default '{}';
alter table profiles add column if not exists area text;

-- Existing seed sellers don't need the welcome screen.
update profiles set onboarded_at = coalesce(onboarded_at, created_at)
 where id in (select id from auth.users where email like '%@seed.bookbee.local');

-- ---------------------------------------------------------------- admin permissions
-- Staff edit commercial settings from the dashboard (RLS policy "settings staff" already limits to staff).
grant update on platform_settings to authenticated;

-- Admins promote/demote team members. Customers can never change their own role
-- (the "profiles self update" policy pins role to its current value).
create or replace function set_user_role(p_user uuid, p_role app_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (exists (select 1 from profiles where id = auth.uid() and role = 'admin')
          or coalesce(auth.role(), '') = 'service_role'
          or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only admins can change roles';
  end if;
  if p_user = auth.uid() and p_role <> 'admin' then
    raise exception 'You cannot remove your own admin access';
  end if;
  update profiles set role = p_role where id = p_user;
  insert into audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'set_role', 'profile', p_user, jsonb_build_object('role', p_role));
end $$;
revoke execute on function set_user_role(uuid, app_role) from public, anon;
grant execute on function set_user_role(uuid, app_role) to authenticated;

-- Staff can read every notification (for support) and every address on an order is already
-- snapshotted on the order itself, so no extra address access is needed.
drop policy if exists "notifications staff read" on notifications;
create policy "notifications staff read" on notifications for select using (is_staff());

-- Settings changes are audited.
create or replace function audit_settings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  insert into audit_log (actor, action, entity, detail)
  values (auth.uid(), 'update', 'platform_settings', to_jsonb(new) - 'updated_at');
  return new;
end $$;
drop trigger if exists settings_audit on platform_settings;
create trigger settings_audit before update on platform_settings for each row execute function audit_settings();

-- Check
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'profiles' and column_name in ('onboarded_at', 'interests', 'area');


-- ================= hardening =================
-- =============================================================================
-- Book Bee — production hardening
--   1. Rate limits enforced IN the database (triggers), so they hold even when
--      someone calls the Supabase API directly instead of going through the app.
--   2. Fuzzy, typo-tolerant search with trigram indexes.
--   3. Extra integrity constraints and indexes for scale.
-- Safe to run more than once.
-- =============================================================================

-- ---------------------------------------------------------------- 1. rate limiting
create table if not exists rate_limits (
  user_id uuid not null,
  action text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (user_id, action, window_start)
);
alter table rate_limits enable row level security;   -- no policies: only definer functions touch it
create index if not exists rate_limits_gc on rate_limits (window_start);

-- Fixed-window limiter. Raises a friendly error when the caller is over the limit.
-- Ops (SQL editor / service role) are never limited.
create or replace function enforce_rate_limit(p_action text, p_max int, p_window_seconds int) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_window timestamptz;
  v_hits int;
begin
  if v_uid is null or is_operator() then return; end if;
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into rate_limits (user_id, action, window_start, hits) values (v_uid, p_action, v_window, 1)
  on conflict (user_id, action, window_start) do update set hits = rate_limits.hits + 1
  returning hits into v_hits;
  if v_hits > p_max then
    raise exception 'You''re doing that too often. Please wait a few minutes and try again.' using errcode = 'P0429';
  end if;
end $$;
revoke execute on function enforce_rate_limit(text, int, int) from public, anon, authenticated;

create or replace function rl_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform enforce_rate_limit(tg_argv[0], tg_argv[1]::int, tg_argv[2]::int);
  return new;
end $$;

-- Generous for real people, tight for scripts.
drop trigger if exists rl_orders on orders;
create trigger rl_orders before insert on orders for each row execute function rl_trigger('order', '10', '3600');       -- 10 orders / hour
drop trigger if exists rl_listings on listings;
create trigger rl_listings before insert on listings for each row execute function rl_trigger('listing', '20', '86400'); -- 20 listings / day
drop trigger if exists rl_addresses on addresses;
create trigger rl_addresses before insert on addresses for each row execute function rl_trigger('address', '10', '86400');
drop trigger if exists rl_reviews on reviews;
create trigger rl_reviews before insert on reviews for each row execute function rl_trigger('review', '20', '86400');
drop trigger if exists rl_returns on rental_returns;
create trigger rl_returns before insert on rental_returns for each row execute function rl_trigger('return', '10', '3600');
drop trigger if exists rl_books on books;
create trigger rl_books before insert on books for each row execute function rl_trigger('book', '30', '86400');

-- Old windows are useless after a day; the daily job sweeps them.
create or replace function purge_rate_limits() returns int
language sql security definer set search_path = public as $$
  with d as (delete from rate_limits where window_start < now() - interval '2 days' returning 1) select count(*)::int from d;
$$;
revoke execute on function purge_rate_limits() from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. fuzzy search
create extension if not exists pg_trgm;
create index if not exists books_title_trgm on books using gin (lower(title) gin_trgm_ops);
create index if not exists books_author_trgm on books using gin (lower(author) gin_trgm_ops);

-- Ranked, typo-tolerant search over live listings ("harri poter" → Harry Potter, "grewall" → Grewal).
create or replace function search_listings(p_query text, p_limit int default 200)
returns table (listing_id uuid, score real)
language sql stable security invoker set search_path = public as $$
  with q as (select lower(trim(p_query)) as t)
  select l.id,
         greatest(word_similarity(q.t, lower(b.title)), word_similarity(q.t, lower(b.author)),
                  case when b.isbn is not null and replace(b.isbn, '-', '') = replace(q.t, '-', '') then 1 else 0 end) as score
    from listings l
    join books b on b.id = l.book_id
    cross join q
   where l.status = 'available'
     and length(q.t) >= 2
     and (q.t <% lower(b.title) or q.t <% lower(b.author)
          or lower(b.title) like '%' || q.t || '%' or lower(b.author) like '%' || q.t || '%'
          or replace(coalesce(b.isbn, ''), '-', '') = replace(q.t, '-', ''))
   order by score desc, l.created_at desc
   limit least(greatest(p_limit, 1), 500);
$$;
grant execute on function search_listings(text, int) to anon, authenticated;

-- ---------------------------------------------------------------- 3. integrity + scale
-- Text length caps the UI already enforces, now guaranteed at the source.
alter table listings drop constraint if exists listings_condition_notes_len;
alter table listings add constraint listings_condition_notes_len check (condition_notes is null or length(condition_notes) <= 400);
alter table books drop constraint if exists books_description_len;
alter table books add constraint books_description_len check (description is null or length(description) <= 2000);
alter table addresses drop constraint if exists addresses_phone_format;
alter table addresses add constraint addresses_phone_format check (phone ~ '^[6-9][0-9]{9}$') not valid;

-- Hot paths for the shop, library and admin.
create index if not exists listings_status_created on listings (status, created_at desc);
create index if not exists orders_status_created on orders (status, created_at desc);
create index if not exists order_items_listing on order_items (listing_id);
create index if not exists order_items_seller on order_items (seller_id);
create index if not exists rentals_status_due on rentals (status, due_at);
create index if not exists notifications_unread on notifications (user_id) where read_at is null;
create index if not exists audit_log_created on audit_log (created_at desc);

-- Daily housekeeping joins the overdue job.
do $$
begin
  perform cron.schedule('bookbee-housekeeping', '0 4 * * *', 'select public.purge_rate_limits();');
exception when others then
  raise notice 'pg_cron not available; run purge_rate_limits() occasionally.';
end $$;

-- Check: expect 6 rate-limit triggers and the search function
select count(*) as rate_limit_triggers from pg_trigger where tgname like 'rl\_%' escape '\';


-- ================= marketplace privacy + commission =================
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

-- =============================================================================
-- Book Bee — trust & safety reports, and user data rights (DPDP Act 2023)
-- Run AFTER 20261211000400_hardening.sql and 20261211000500_marketplace_privacy_commission.sql.
-- Safe to re-run.
-- =============================================================================

-- ---------------------------------------------------------------- listing reports
-- Any signed-in reader can flag a listing; staff review the queue in /admin/reports.
create table if not exists listing_reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings (id) on delete cascade,
  reporter_id uuid not null references profiles (id) on delete cascade,
  reason text not null check (reason in ('wrong_details', 'condition', 'prohibited', 'duplicate', 'suspicious', 'other')),
  note text check (note is null or char_length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  resolved_by uuid references profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
-- One open report per reader per listing.
create unique index if not exists listing_reports_one_open on listing_reports (listing_id, reporter_id) where status = 'open';
create index if not exists listing_reports_queue on listing_reports (status, created_at desc);

alter table listing_reports enable row level security;
drop policy if exists "reports insert own" on listing_reports;
create policy "reports insert own" on listing_reports for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'open' and resolved_by is null);
drop policy if exists "reports read own or staff" on listing_reports;
create policy "reports read own or staff" on listing_reports for select to authenticated
  using (reporter_id = auth.uid() or is_staff());
grant select, insert on listing_reports to authenticated;

drop trigger if exists rl_reports on listing_reports;
create trigger rl_reports before insert on listing_reports for each row execute function rl_trigger('report', '10', '86400'); -- 10 / day

-- Staff: dismiss a report, or take the listing down (resolves every open report on it).
create or replace function resolve_report(p_report uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  r listing_reports;
  l listings;
begin
  if not is_staff() then
    raise exception 'Only Book Bee staff can resolve reports.' using errcode = '42501';
  end if;
  if p_action not in ('dismiss', 'unlist') then
    raise exception 'Unknown action.' using errcode = 'P0001';
  end if;
  select * into r from listing_reports where id = p_report for update;
  if not found or r.status <> 'open' then
    raise exception 'This report is already closed.' using errcode = 'P0001';
  end if;

  if p_action = 'dismiss' then
    update listing_reports set status = 'dismissed', resolved_by = auth.uid(), resolved_at = now() where id = p_report;
  else
    select * into l from listings where id = r.listing_id for update;
    if l.status in ('available', 'approved', 'reserved') then
      update listings set status = 'unavailable' where id = l.id;
    end if;
    update listing_reports set status = 'actioned', resolved_by = auth.uid(), resolved_at = now()
      where listing_id = r.listing_id and status = 'open';
    perform notify(l.seller_id, 'listing', 'A listing was taken down',
      coalesce(nullif(trim(p_note), ''), 'Our team removed one of your listings after a review. Reply to support if you think this was a mistake.'),
      '/sell/listings');
  end if;

  insert into audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'report_' || p_action, 'listing_report', p_report, jsonb_build_object('listing_id', r.listing_id, 'note', p_note));
end $$;
revoke execute on function resolve_report(uuid, text, text) from public, anon;
grant execute on function resolve_report(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------- account deletion
-- Right to erasure. Orders, payouts and deposits must be kept for accounting and
-- tax records, so the account is anonymised instead of hard-deleted: personal
-- details are wiped, sign-in is disabled, open listings are withdrawn.
alter table profiles add column if not exists deleted_at timestamptz;

create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in first.' using errcode = 'P0001';
  end if;
  if exists (select 1 from orders where user_id = uid and status in ('pending_payment', 'confirmed', 'packed', 'out_for_delivery')) then
    raise exception 'You have an order on its way. You can delete your account once it is delivered or cancelled.' using errcode = 'P0001';
  end if;
  if exists (select 1 from rentals where user_id = uid and status <> 'completed') then
    raise exception 'Please return your rented books first, so we can refund your deposit.' using errcode = 'P0001';
  end if;
  if exists (select 1 from order_items where seller_id = uid and payout_status in ('pending', 'payable')) then
    raise exception 'We still owe you money for a book you sold. We will pay it out first, then you can delete your account.' using errcode = 'P0001';
  end if;

  -- Withdraw anything still for sale or under review.
  update listings set status = 'unavailable'
    where seller_id = uid and status in ('draft', 'submitted', 'pending_verification', 'approved', 'available', 'reserved');

  delete from cart_items where user_id = uid;
  delete from notifications where user_id = uid;
  delete from listing_reports where reporter_id = uid and status = 'open';
  -- Addresses used by past orders stay as rows (orders reference them) but are blanked.
  delete from addresses a where a.user_id = uid and not exists (select 1 from orders o where o.address_id = a.id);
  update addresses set label = 'Removed', recipient = 'Deleted user', phone = '0000000000',
         line1 = 'Removed at the user''s request', line2 = null, landmark = null, is_default = false
    where user_id = uid;

  update profiles set display_name = 'Former reader', phone = null, avatar_url = null, payout_upi = null,
         interests = '{}', area = null, role = 'customer', deleted_at = now()
    where id = uid;

  -- Disable sign-in and remove identifiers from the auth record.
  delete from auth.sessions where user_id = uid;
  delete from auth.identities where user_id = uid;
  update auth.users set
      email = 'deleted-' || uid::text || '@deleted.bookbee.invalid',
      phone = null,
      raw_user_meta_data = '{}'::jsonb,
      encrypted_password = '',
      banned_until = 'infinity'
    where id = uid;

  insert into audit_log (actor, action, entity, entity_id) values (uid, 'account_deleted', 'profile', uid);
end $$;
revoke execute on function delete_my_account() from public, anon;
grant execute on function delete_my_account() to authenticated;


-- ===== 20261211000700_listing_quality.sql =====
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


-- ===================== 20261211000800_support_and_assistant.sql =====================
-- =============================================================================
-- Book Bee — support desk, AI assistant memory, admin analytics
--   • support_tickets + ticket_messages: complaints, returns, "not as described",
--     payment problems. Readers see only their own; staff see all.
--   • assistant_conversations + assistant_messages: the chat assistant's memory.
--     Guests are identified by a random token (only its SHA-256 is stored), so a
--     chat can never be read by anyone who doesn't hold that token.
--   • admin_dashboard(days): one staff-only query for every overview number.
-- Every write goes through a security-definer function. Run AFTER 0700. Safe to re-run.
-- =============================================================================

-- ---------------------------------------------------------------- chat memory
create table if not exists assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles (id) on delete cascade,
  token_hash text check (token_hash is null or token_hash ~ '^[0-9a-f]{64}$'),
  summary text not null default '' check (char_length(summary) <= 4000),
  message_count int not null default 0,
  last_provider text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (user_id is not null or token_hash is not null)
);
create index if not exists assistant_conversations_user on assistant_conversations (user_id, updated_at desc);

create table if not exists assistant_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references assistant_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 8000),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists assistant_messages_conv on assistant_messages (conversation_id, id);

alter table assistant_conversations enable row level security;
alter table assistant_messages enable row level security;
drop policy if exists "assistant conv own or staff" on assistant_conversations;
create policy "assistant conv own or staff" on assistant_conversations for select to authenticated
  using (user_id = (select auth.uid()) or is_staff());
drop policy if exists "assistant msg own or staff" on assistant_messages;
create policy "assistant msg own or staff" on assistant_messages for select to authenticated
  using (exists (select 1 from assistant_conversations c where c.id = conversation_id and (c.user_id = (select auth.uid()) or is_staff())));
revoke all on assistant_conversations, assistant_messages from anon, authenticated;
grant select on assistant_conversations, assistant_messages to authenticated;

-- ---------------------------------------------------------------- support desk
create table if not exists support_tickets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('BBT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))),
  user_id uuid references profiles (id) on delete set null,
  contact_name text check (char_length(contact_name) <= 80),
  contact_phone text check (contact_phone is null or contact_phone ~ '^[6-9][0-9]{9}$'),
  category text not null check (category in
    ('order', 'delivery', 'rental', 'return', 'not_as_described', 'payment', 'refund', 'listing', 'payout', 'account', 'complaint', 'other')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')),
  source text not null default 'web' check (source in ('assistant', 'web', 'order', 'admin')),
  subject text not null check (char_length(subject) between 3 and 140),
  description text not null check (char_length(description) between 1 and 4000),
  order_id uuid references orders (id) on delete set null,
  listing_id uuid references listings (id) on delete set null,
  conversation_id uuid references assistant_conversations (id) on delete set null,
  assigned_to uuid references profiles (id) on delete set null,
  resolution text check (char_length(resolution) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  first_response_at timestamptz,
  resolved_at timestamptz
);
create index if not exists support_tickets_status on support_tickets (status, priority, created_at desc);
create index if not exists support_tickets_user on support_tickets (user_id, created_at desc);
create index if not exists support_tickets_order on support_tickets (order_id);

create table if not exists ticket_messages (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references support_tickets (id) on delete cascade,
  author_id uuid references profiles (id) on delete set null,
  is_staff boolean not null default false,
  internal boolean not null default false, -- staff-only notes, never shown to the reader
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists ticket_messages_ticket on ticket_messages (ticket_id, id);

alter table support_tickets enable row level security;
alter table ticket_messages enable row level security;
drop policy if exists "tickets own or staff" on support_tickets;
create policy "tickets own or staff" on support_tickets for select to authenticated
  using (user_id = (select auth.uid()) or is_staff());
drop policy if exists "ticket messages own or staff" on ticket_messages;
create policy "ticket messages own or staff" on ticket_messages for select to authenticated
  using (is_staff() or (not internal and exists (select 1 from support_tickets t where t.id = ticket_id and t.user_id = (select auth.uid()))));
revoke all on support_tickets, ticket_messages from anon, authenticated;
grant select on support_tickets, ticket_messages to authenticated;

-- ---------------------------------------------------------------- helpers
create or replace function bb_token_hash(p_token text) returns text
language sql immutable as $$ select encode(sha256(convert_to(p_token, 'UTF8')), 'hex') $$;

-- Who may use a conversation: its signed-in owner, or whoever holds its guest token.
-- A guest who signs in mid-chat keeps the conversation (it's claimed for their account).
create or replace function assistant_access(p_conversation uuid, p_token text) returns assistant_conversations
language plpgsql security definer set search_path = public as $$
declare c assistant_conversations; v_uid uuid := auth.uid();
begin
  select * into c from assistant_conversations where id = p_conversation for update;
  if not found then raise exception 'Conversation not found' using errcode = 'P0002'; end if;
  if c.user_id is not null and c.user_id = v_uid then return c; end if;
  if c.token_hash is not null and p_token is not null and char_length(p_token) >= 32 and c.token_hash = bb_token_hash(p_token) then
    if c.user_id is null and v_uid is not null then
      update assistant_conversations set user_id = v_uid where id = c.id returning * into c;
    end if;
    if c.user_id is null or c.user_id = v_uid then return c; end if;
  end if;
  raise exception 'Conversation not found' using errcode = 'P0002';
end $$;
revoke execute on function assistant_access(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- assistant RPCs
-- Opens (or resumes) a chat. Guests must supply a long random token; signed-in users may too.
create or replace function assistant_open(p_conversation uuid, p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_conversation is not null then
    return (assistant_access(p_conversation, p_token)).id;
  end if;
  if auth.uid() is null and (p_token is null or char_length(p_token) < 32) then
    raise exception 'Missing chat token' using errcode = '22023';
  end if;
  insert into assistant_conversations (user_id, token_hash)
  values (auth.uid(), case when p_token is not null and char_length(p_token) >= 32 then bb_token_hash(p_token) end)
  returning id into v_id;
  return v_id;
end $$;

create or replace function assistant_history(p_conversation uuid, p_token text, p_limit int default 24) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c assistant_conversations;
begin
  c := assistant_access(p_conversation, p_token);
  return jsonb_build_object(
    'summary', c.summary,
    'count', c.message_count,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content, 'at', m.created_at) order by m.id)
        from (select * from assistant_messages where conversation_id = c.id order by id desc limit least(greatest(p_limit, 1), 60)) m
    ), '[]'::jsonb));
end $$;

create or replace function assistant_append(p_conversation uuid, p_token text, p_role text, p_content text, p_meta jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare c assistant_conversations;
begin
  c := assistant_access(p_conversation, p_token);
  if c.message_count >= 400 then raise exception 'This chat is full. Start a new one.' using errcode = 'P0001'; end if;
  insert into assistant_messages (conversation_id, role, content, meta)
  values (c.id, p_role, left(p_content, 8000), coalesce(p_meta, '{}'::jsonb));
  update assistant_conversations
     set message_count = message_count + 1, updated_at = now(),
         last_provider = coalesce(p_meta ->> 'provider', last_provider)
   where id = c.id;
end $$;

create or replace function assistant_set_summary(p_conversation uuid, p_token text, p_summary text) returns void
language plpgsql security definer set search_path = public as $$
declare c assistant_conversations;
begin
  c := assistant_access(p_conversation, p_token);
  update assistant_conversations set summary = left(coalesce(p_summary, ''), 4000), updated_at = now() where id = c.id;
end $$;

-- Guest chats are kept 30 days, signed-in chats 180 days (privacy policy). Call daily.
create or replace function purge_assistant() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from assistant_conversations
   where (user_id is null and updated_at < now() - interval '30 days')
      or (updated_at < now() - interval '180 days' and not exists (select 1 from support_tickets t where t.conversation_id = assistant_conversations.id));
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function purge_assistant() from public, anon, authenticated;

grant execute on function assistant_open(uuid, text), assistant_history(uuid, text, int),
  assistant_append(uuid, text, text, text, jsonb), assistant_set_summary(uuid, text, text) to anon, authenticated;

-- ---------------------------------------------------------------- ticket RPCs
create or replace function create_support_ticket(
  p_category text, p_subject text, p_description text,
  p_order uuid default null, p_listing uuid default null, p_phone text default null,
  p_priority text default 'normal', p_source text default 'web',
  p_conversation uuid default null, p_token text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_phone text;
  v_priority text := coalesce(p_priority, 'normal');
  v_conv uuid;
  t support_tickets;
  s uuid;
begin
  if v_uid is null then
    -- Guests can only reach a human through the assistant, and must leave a number.
    if p_conversation is null then raise exception 'Please sign in to contact support.' using errcode = 'P0001'; end if;
    v_conv := (assistant_access(p_conversation, p_token)).id;
    if (select count(*) from support_tickets where conversation_id = v_conv and created_at > now() - interval '1 day') >= 3 then
      raise exception 'We already have your request. The team will call you soon.' using errcode = 'P0001';
    end if;
  else
    perform enforce_rate_limit('ticket', 10, 86400);
    if p_conversation is not null then v_conv := (assistant_access(p_conversation, p_token)).id; end if;
    select display_name, phone into v_name, v_phone from profiles where id = v_uid;
  end if;

  v_phone := coalesce(nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), ''), v_phone);
  if v_phone ~ '^(91)?[6-9][0-9]{9}$' then v_phone := right(v_phone, 10); else v_phone := null; end if;
  if v_uid is null and v_phone is null then raise exception 'Please share a 10-digit mobile number so we can call you.' using errcode = 'P0001'; end if;

  if p_order is not null and not exists (select 1 from orders where id = p_order and user_id = v_uid) then
    raise exception 'Order not found' using errcode = 'P0001';
  end if;
  if p_listing is not null and not exists (select 1 from listings where id = p_listing) then
    raise exception 'Listing not found' using errcode = 'P0001';
  end if;
  if v_priority not in ('low', 'normal', 'high') then v_priority := 'normal'; end if; -- only staff set "urgent"
  if p_source not in ('assistant', 'web', 'order') then raise exception 'Bad source' using errcode = '22023'; end if;

  insert into support_tickets (user_id, contact_name, contact_phone, category, priority, source, subject, description, order_id, listing_id, conversation_id)
  values (v_uid, left(v_name, 80), v_phone, p_category, v_priority, p_source, left(trim(p_subject), 140), left(trim(p_description), 4000), p_order, p_listing, v_conv)
  returning * into t;
  insert into ticket_messages (ticket_id, author_id, is_staff, body) values (t.id, v_uid, false, t.description);

  if v_uid is not null then
    perform notify(v_uid, 'support', 'We got your request ' || t.code, 'The Book Bee team will get back to you soon.', '/support/' || t.code);
  end if;
  for s in select id from profiles where role = 'admin' loop
    perform notify(s, 'support', 'New ' || replace(t.category, '_', ' ') || ' request ' || t.code, t.subject, '/admin/support/' || t.code);
  end loop;
  insert into audit_log (actor, action, entity, entity_id, detail)
  values (v_uid, 'open', 'ticket', t.id, jsonb_build_object('category', t.category, 'source', t.source, 'code', t.code));
  return jsonb_build_object('id', t.id, 'code', t.code, 'phone', t.contact_phone is not null);
end $$;
grant execute on function create_support_ticket(text, text, text, uuid, uuid, text, text, text, uuid, text) to anon, authenticated;

create or replace function reply_to_ticket(p_ticket uuid, p_body text, p_internal boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare t support_tickets; v_staff boolean := is_staff(); v_uid uuid := auth.uid();
begin
  select * into t from support_tickets where id = p_ticket for update;
  if not found or (not v_staff and t.user_id is distinct from v_uid) then raise exception 'Ticket not found' using errcode = 'P0002'; end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Write a message first.' using errcode = 'P0001'; end if;
  if not v_staff then
    if t.status = 'closed' then raise exception 'This request is closed. Open a new one if you still need help.' using errcode = 'P0001'; end if;
    perform enforce_rate_limit('ticket_reply', 40, 3600);
  end if;
  insert into ticket_messages (ticket_id, author_id, is_staff, internal, body)
  values (t.id, v_uid, v_staff, v_staff and coalesce(p_internal, false), left(trim(p_body), 4000));

  if v_staff and not coalesce(p_internal, false) then
    update support_tickets set updated_at = now(), first_response_at = coalesce(first_response_at, now()),
           status = case when status = 'open' then 'in_progress' else status end
     where id = t.id;
    if t.user_id is not null then
      perform notify(t.user_id, 'support', 'Book Bee replied to ' || t.code, left(trim(p_body), 140), '/support/' || t.code);
    end if;
  elsif not v_staff then
    update support_tickets set updated_at = now(),
           status = case when status in ('waiting_customer', 'resolved') then 'open' else status end, resolved_at = null
     where id = t.id;
  else
    update support_tickets set updated_at = now() where id = t.id;
  end if;
end $$;
grant execute on function reply_to_ticket(uuid, text, boolean) to authenticated;

create or replace function update_ticket(p_ticket uuid, p_status text default null, p_priority text default null,
  p_assign uuid default null, p_resolution text default null, p_unassign boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare t support_tickets;
begin
  if not is_staff() then raise exception 'Staff only' using errcode = '42501'; end if;
  select * into t from support_tickets where id = p_ticket for update;
  if not found then raise exception 'Ticket not found' using errcode = 'P0002'; end if;
  if p_assign is not null and not exists (select 1 from profiles where id = p_assign and role in ('admin', 'verifier')) then
    raise exception 'Can only assign to staff' using errcode = 'P0001';
  end if;
  update support_tickets set
      status = coalesce(p_status, status),
      priority = coalesce(p_priority, priority),
      assigned_to = case when p_unassign then null else coalesce(p_assign, assigned_to) end,
      resolution = coalesce(nullif(trim(p_resolution), ''), resolution),
      resolved_at = case when coalesce(p_status, status) in ('resolved', 'closed') then coalesce(resolved_at, now()) else null end,
      first_response_at = case when p_status is not null and p_status <> 'open' then coalesce(first_response_at, now()) else first_response_at end,
      updated_at = now()
   where id = t.id;
  if p_status in ('resolved', 'closed') and t.status not in ('resolved', 'closed') and t.user_id is not null then
    perform notify(t.user_id, 'support', t.code || ' is resolved',
      coalesce(nullif(trim(p_resolution), ''), 'Reply if anything is still wrong.'), '/support/' || t.code);
  end if;
  insert into audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'update', 'ticket', t.id, jsonb_strip_nulls(jsonb_build_object('to', p_status, 'priority', p_priority, 'assign', p_assign)));
end $$;
grant execute on function update_ticket(uuid, text, text, uuid, text, boolean) to authenticated;

-- ---------------------------------------------------------------- admin analytics
-- Everything the admin overview shows, computed in the database for any window.
create or replace function admin_dashboard(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 1), 730);
  v_since timestamptz := date_trunc('day', now()) - make_interval(days => v_days - 1);
  v_prev timestamptz := v_since - make_interval(days => v_days);
  v_bucket text := case when v_days > 120 then 'week' else 'day' end;
  r jsonb;
begin
  if not is_staff() then raise exception 'Staff only' using errcode = '42501'; end if;

  with o as (
    select o.*, (o.status = 'cancelled') as cancelled, (o.purchase_subtotal + o.rental_subtotal) as goods
      from orders o where o.created_at >= v_prev
  ), cur as (select * from o where created_at >= v_since),
     prv as (select * from o where created_at < v_since),
  comm as (
    select coalesce(sum(oi.commission_amount), 0) as c
      from order_items oi join cur on cur.id = oi.order_id
     where not cur.cancelled and oi.payout_status <> 'cancelled'
  ),
  series as (
    select g.b as bucket,
           (select count(*) from cur where date_trunc(v_bucket, cur.created_at) = g.b and not cur.cancelled) as orders,
           (select coalesce(sum(goods), 0) from cur where date_trunc(v_bucket, cur.created_at) = g.b and not cur.cancelled) as gmv,
           (select count(*) from cur where date_trunc(v_bucket, cur.created_at) = g.b and cur.cancelled) as cancelled,
           (select count(*) from profiles p where date_trunc(v_bucket, p.created_at) = g.b) as signups,
           (select count(*) from support_tickets t where date_trunc(v_bucket, t.created_at) = g.b) as tickets
      from generate_series(date_trunc(v_bucket, v_since), date_trunc(v_bucket, now()), ('1 ' || v_bucket)::interval) as g(b)
  )
  select jsonb_build_object(
    'window', jsonb_build_object('days', v_days, 'since', v_since, 'bucket', v_bucket),
    'users', jsonb_build_object(
      'total', (select count(*) from profiles where deleted_at is null),
      'new', (select count(*) from profiles where created_at >= v_since),
      'new_prev', (select count(*) from profiles where created_at >= v_prev and created_at < v_since),
      'sellers', (select count(distinct seller_id) from listings where source = 'seller'),
      'buyers', (select count(distinct user_id) from orders where status <> 'cancelled'),
      'staff', (select count(*) from profiles where role in ('admin', 'verifier'))),
    'orders', jsonb_build_object(
      'count', (select count(*) from cur where not cancelled),
      'count_prev', (select count(*) from prv where not cancelled),
      'gmv', (select coalesce(sum(goods), 0) from cur where not cancelled),
      'gmv_prev', (select coalesce(sum(goods), 0) from prv where not cancelled),
      'fees', (select coalesce(sum(delivery_fee + platform_fee), 0) from cur where not cancelled),
      'commission', (select c from comm),
      'collected', (select coalesce(sum(total), 0) from cur where not cancelled),
      'deposits_taken', (select coalesce(sum(deposit_total), 0) from cur where not cancelled),
      'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from cur group by status) x),
      'by_method', (select coalesce(jsonb_object_agg(payment_method, n), '{}'::jsonb) from (select payment_method, count(*) n from cur where not cancelled group by payment_method) x)),
    'cancellations', jsonb_build_object(
      'count', (select count(*) from cur where cancelled),
      'value', (select coalesce(sum(total), 0) from cur where cancelled),
      'count_prev', (select count(*) from prv where cancelled),
      'reasons', (select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'n', n) order by n desc), '[]'::jsonb) from (
          select coalesce(nullif(trim(a.detail ->> 'reason'), ''), 'No reason given') as reason, count(*) n
            from audit_log a where a.action = 'cancel' and a.entity = 'order' and a.created_at >= v_since
           group by 1 order by 2 desc limit 6) x)),
    'returns', jsonb_build_object(
      'rental_requested', (select count(*) from rental_returns where requested_at >= v_since),
      'rental_in_progress', (select count(*) from rentals where status in ('return_requested', 'return_in_transit', 'inspecting')),
      'rental_completed', (select count(*) from rental_returns where inspected_at >= v_since),
      'deductions', (select coalesce(sum(deduction), 0) from rental_returns where inspected_at >= v_since),
      'overdue', (select count(*) from rentals where status = 'overdue' or (status = 'active' and due_at < now())),
      'purchase_claims', (select count(*) from support_tickets where category in ('return', 'not_as_described', 'refund') and created_at >= v_since)),
    'rentals', jsonb_build_object(
      'active', (select count(*) from rentals where status = 'active'),
      'deposits_held', (select coalesce(sum(deposit), 0) from rentals where deposit_status = 'held')),
    'support', jsonb_build_object(
      'open', (select count(*) from support_tickets where status in ('open', 'in_progress', 'waiting_customer')),
      'unassigned', (select count(*) from support_tickets where status = 'open' and assigned_to is null),
      'urgent', (select count(*) from support_tickets where status in ('open', 'in_progress') and priority in ('high', 'urgent')),
      'new', (select count(*) from support_tickets where created_at >= v_since),
      'complaints', (select count(*) from support_tickets where created_at >= v_since and category in ('complaint', 'not_as_described', 'return', 'refund')),
      'by_category', (select coalesce(jsonb_object_agg(category, n), '{}'::jsonb) from (select category, count(*) n from support_tickets where created_at >= v_since group by category) x),
      'from_assistant', (select count(*) from support_tickets where created_at >= v_since and source = 'assistant'),
      'first_response_hours', (select round((extract(epoch from avg(first_response_at - created_at)) / 3600)::numeric, 1) from support_tickets where created_at >= v_since and first_response_at is not null),
      'resolution_hours', (select round((extract(epoch from avg(resolved_at - created_at)) / 3600)::numeric, 1) from support_tickets where created_at >= v_since and resolved_at is not null)),
    'assistant', jsonb_build_object(
      'conversations', (select count(*) from assistant_conversations where created_at >= v_since),
      'messages', (select count(*) from assistant_messages where created_at >= v_since and role = 'user')),
    'listings', jsonb_build_object(
      'live', (select count(*) from listings where status = 'available'),
      'pending', (select count(*) from listings where status = 'pending_verification'),
      'rejected', (select count(*) from listings where status = 'rejected' and updated_at >= v_since),
      'sold', (select count(*) from listings where status = 'sold'),
      'house', (select count(*) from listings where source = 'book_bee' and status = 'available'),
      'reports_open', (select count(*) from listing_reports where status = 'open')),
    'top_categories', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc), '[]'::jsonb) from (
        select c.name, count(*) n from order_items oi join cur on cur.id = oi.order_id and not cur.cancelled
          join listings l on l.id = oi.listing_id join books b on b.id = l.book_id join categories c on c.slug = b.category_slug
         group by c.name order by 2 desc limit 6) x),
    'series', (select coalesce(jsonb_agg(jsonb_build_object('t', bucket, 'orders', orders, 'gmv', gmv, 'cancelled', cancelled, 'signups', signups, 'tickets', tickets) order by bucket), '[]'::jsonb) from series)
  ) into r;
  return r;
end $$;
revoke execute on function admin_dashboard(int) from public, anon;
grant execute on function admin_dashboard(int) to authenticated; -- checks is_staff() itself

-- Daily: drop old chats (guests 30 days, accounts 180 days) per the privacy policy.
do $$
begin
  perform cron.schedule('bookbee-assistant-purge', '15 4 * * *', 'select public.purge_assistant();');
exception when others then
  raise notice 'pg_cron not available; run purge_assistant() occasionally.';
end $$;

-- Check: expect 4 tables and admin_dashboard
select (select count(*) from information_schema.tables where table_schema = 'public'
         and table_name in ('support_tickets', 'ticket_messages', 'assistant_conversations', 'assistant_messages')) as tables_ok,
       (select count(*) from pg_proc where proname = 'admin_dashboard') as dashboard_fn;

-- =============================== 20261211000900_ai_keys.sql
-- =============================================================================
-- Book Bee — AI keys managed from /admin/ai-keys
--
-- Admins add, reorder, switch off and test the Bee assistant's API keys without a
-- redeploy. When a key hits its limit the server marks it and moves on to the next one.
--
-- How the keys stay safe:
--   * The app encrypts every key (AES-256-GCM) with AI_KEYS_SECRET, a server-only env var,
--     before it reaches the database. The database never holds a readable key.
--   * Nobody can read key_cipher or key_hash through the API, admins included: those
--     columns are not granted. The server reads ciphertext through ai_keys_for_server(),
--     which is useless without AI_KEYS_SECRET.
--   * Only the server can report a key's status: ai_key_report() needs the key's sha256,
--     which only the app (holding the decrypted key) can produce.
-- =============================================================================

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create table if not exists ai_keys (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('nvidia', 'groq', 'openrouter')),
  label text not null check (char_length(label) between 1 and 60),
  key_cipher text not null,
  key_hash text not null unique,
  key_hint text not null check (char_length(key_hint) <= 8),
  model text check (model is null or char_length(model) between 1 and 120),
  priority int not null default 100,
  enabled boolean not null default true,
  status text not null default 'unknown' check (status in ('unknown', 'ok', 'limited', 'invalid', 'error')),
  limited_until timestamptz,
  last_error text,
  last_used_at timestamptz,
  last_checked_at timestamptz,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_keys_order on ai_keys (priority, created_at);

alter table ai_keys enable row level security;
drop policy if exists ai_keys_admin on ai_keys;
create policy ai_keys_admin on ai_keys for all to authenticated using (is_admin()) with check (is_admin());

revoke all on ai_keys from anon, authenticated;
grant select (id, provider, label, key_hint, model, priority, enabled, status, limited_until, last_error, last_used_at, last_checked_at, created_at, updated_at)
  on ai_keys to authenticated;
grant insert (provider, label, key_cipher, key_hash, key_hint, model, priority, enabled, status, limited_until, last_error, last_checked_at) on ai_keys to authenticated;
grant update (label, model, priority, enabled, status, limited_until, last_error, last_checked_at, updated_at) on ai_keys to authenticated;
grant delete on ai_keys to authenticated;

-- Every visitor's chat runs on the server with the visitor's own session, so this is
-- callable by anyone; it returns only ciphertext, which needs AI_KEYS_SECRET to open.
create or replace function ai_keys_for_server() returns table (
  id uuid, provider text, key_cipher text, model text, priority int, enabled boolean, status text, limited_until timestamptz, label text
)
language sql stable security definer set search_path = public as $$
  select id, provider, key_cipher, model, priority, enabled, status, limited_until, label
    from ai_keys order by priority, created_at;
$$;
revoke execute on function ai_keys_for_server() from public;
grant execute on function ai_keys_for_server() to anon, authenticated;

-- The server reports what happened with a key. p_proof is sha256(key) in hex.
-- Returns true when the status changed (so the team is alerted once, not on every message).
create or replace function ai_key_report(p_id uuid, p_proof text, p_status text, p_limited_until timestamptz default null, p_error text default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_old text;
begin
  if p_status not in ('ok', 'limited', 'invalid', 'error') then raise exception 'Bad status' using errcode = '22023'; end if;
  select status into v_old from ai_keys where id = p_id and key_hash = p_proof for update;
  if not found then return false; end if;
  update ai_keys set
    status = p_status,
    limited_until = case when p_status = 'limited' then least(coalesce(p_limited_until, now() + interval '1 hour'), now() + interval '2 days') end,
    last_error = case when p_status = 'ok' then null else left(p_error, 300) end,
    last_used_at = case when p_status = 'ok' then now() else last_used_at end,
    updated_at = now()
  where id = p_id;
  return v_old is distinct from p_status;
end $$;
revoke execute on function ai_key_report(uuid, text, text, timestamptz, text) from public;
grant execute on function ai_key_report(uuid, text, text, timestamptz, text) to anon, authenticated;

-- Check: expect 1 table and 2 functions
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'ai_keys') as table_ok,
       (select count(*) from pg_proc where proname in ('ai_keys_for_server', 'ai_key_report')) as functions_ok;


-- =============================== 20261211001000_dynamic_pricing.sql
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


-- =============================== 20261211001100_security_hardening.sql
-- =============================================================================
-- Book Bee — security hardening (from the December 2026 security audit)
--
-- Run AFTER migrations 0300 → 1000. Safe to run more than once.
--   1. Saved AI keys: only Book Bee's own server may download them (even encrypted).
--   2. Profiles: people can only edit their own name, phone, area and interests —
--      not their join date, their "account closed" flag or anything else.
--   3. Orders: one copy can't appear twice in the same order.
--   4. Price quotes: only count books that are actually on sale; cap the size.
--   5. Sign-up: cap the name a new account can set.
-- See docs/SECURITY_AUDIT.md.
-- =============================================================================

-- ---------------------------------------------------------------- 1. AI key reader
-- Before: anyone could call ai_keys_for_server() and download every saved key's
-- ciphertext. Still encrypted, but nobody outside the server should hold it at all.
-- Now the caller must send a proof derived from AI_KEYS_SECRET. The database keeps only
-- a hash of that proof, registered by an admin's session when they open Admin → AI keys.
create table if not exists ai_key_reader (
  id int primary key default 1 check (id = 1),
  proof_hash text not null,
  updated_at timestamptz not null default now()
);
alter table ai_key_reader enable row level security;
revoke all on ai_key_reader from anon, authenticated;

create or replace function ai_keys_set_reader(p_hash text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only admins can manage AI keys' using errcode = '42501'; end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Bad reader hash' using errcode = '22023'; end if;
  insert into ai_key_reader (id, proof_hash) values (1, p_hash)
  on conflict (id) do update set proof_hash = excluded.proof_hash, updated_at = now()
  where ai_key_reader.proof_hash is distinct from excluded.proof_hash;
end $$;
revoke execute on function ai_keys_set_reader(text) from public, anon;
grant execute on function ai_keys_set_reader(text) to authenticated;

drop function if exists ai_keys_for_server();
create or replace function ai_keys_for_server(p_proof text) returns table (
  id uuid, provider text, key_cipher text, model text, priority int, enabled boolean, status text, limited_until timestamptz, label text
)
language sql stable security definer set search_path = public as $$
  select k.id, k.provider, k.key_cipher, k.model, k.priority, k.enabled, k.status, k.limited_until, k.label
    from ai_keys k
   where exists (select 1 from ai_key_reader r
                  where r.proof_hash = encode(sha256(convert_to(coalesce(p_proof, ''), 'UTF8')), 'hex'))
   order by k.priority, k.created_at;
$$;
revoke execute on function ai_keys_for_server(text) from public;
grant execute on function ai_keys_for_server(text) to anon, authenticated;

-- ---------------------------------------------------------------- 2. profile columns
-- Before: a signed-in user could PATCH any column of their own profile through the API,
-- e.g. back-date created_at (shown to buyers as "seller since") or clear deleted_at to
-- reopen a closed account. Role was already pinned by the policy; now it's column-level too.
revoke update on profiles from authenticated;
grant update (display_name, phone, city, area, interests, onboarded_at, payout_upi) on profiles to authenticated;

-- ---------------------------------------------------------------- 3. one copy per order
-- Before: sending the same listing twice in one checkout created two order lines (and two
-- rentals and deposits) for a single physical book.
do $$
begin
  if exists (select 1 from order_items where listing_id is not null group by order_id, listing_id having count(*) > 1) then
    raise notice 'order_items already has a duplicate listing in one order; index skipped. Clean it up and run this again.';
  else
    create unique index if not exists order_items_once_per_order on order_items (order_id, listing_id);
  end if;
end $$;

-- ---------------------------------------------------------------- 4. honest quotes
-- Before: anyone could ask for a quote on any listing id, including hidden (pending,
-- rejected, sold) ones, and send an unbounded list. place_order() only quotes after it
-- has checked every copy is available, so filtering here doesn't change real orders.
create or replace function quote_order(p_lines jsonb)
returns table (purchase numeric, rentals numeric, deposits numeric, delivery numeric, platform_fee numeric, total numeric)
language plpgsql stable security definer set search_path = public as $$
declare s platform_settings; v_goods numeric;
begin
  if jsonb_typeof(coalesce(p_lines, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) > 50 then
    raise exception 'Too many books in one order' using errcode = '22023';
  end if;
  select * into s from platform_settings where id = 1;
  select coalesce(sum(case when x.kind = 'buy' then l.price end), 0),
         coalesce(sum(case when x.kind = 'rent' then l.rental_fee end), 0),
         coalesce(sum(case when x.kind = 'rent' then l.deposit end), 0)
    into purchase, rentals, deposits
  from jsonb_to_recordset(coalesce(p_lines, '[]'::jsonb)) as x(listing_id uuid, kind line_kind)
  join listings l on l.id = x.listing_id and l.status = 'available';
  v_goods := purchase + rentals;
  delivery := case when jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 or v_goods >= s.free_delivery_over then 0 else s.delivery_fee end;
  platform_fee := round(purchase * s.platform_fee_rate);
  total := v_goods + delivery + platform_fee + deposits;
  return next;
end $$;

-- ---------------------------------------------------------------- 5. sign-up name
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name, phone)
  values (new.id,
          left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1))), 80),
          new.phone);
  return new;
end $$;

-- Check: expect reader_table = 1, new_function = 1, old_function = 0, can_edit_created_at = false
select (select count(*) from information_schema.tables where table_name = 'ai_key_reader') as reader_table,
       (select count(*) from pg_proc where proname = 'ai_keys_for_server' and pronargs = 1) as new_function,
       (select count(*) from pg_proc where proname = 'ai_keys_for_server' and pronargs = 0) as old_function,
       has_column_privilege('authenticated', 'public.profiles', 'created_at', 'update') as can_edit_created_at;


-- =============================== 20261211001200_sample_cover_prices.sql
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

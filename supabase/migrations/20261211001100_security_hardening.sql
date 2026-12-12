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

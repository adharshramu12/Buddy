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

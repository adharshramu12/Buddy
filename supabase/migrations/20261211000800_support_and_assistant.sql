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
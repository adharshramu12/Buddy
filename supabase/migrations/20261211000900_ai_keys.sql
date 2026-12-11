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

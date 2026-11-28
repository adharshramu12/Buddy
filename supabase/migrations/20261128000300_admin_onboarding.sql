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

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

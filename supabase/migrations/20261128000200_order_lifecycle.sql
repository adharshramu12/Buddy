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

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

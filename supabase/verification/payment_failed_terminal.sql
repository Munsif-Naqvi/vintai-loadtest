-- Verification script: Payment Failed is terminal, and why checkout resume
-- filters by buyer. Covers mark_order_payment_failed(),
-- claim_inventory_for_payment_intent(), confirm_order_paid(),
-- release_inventory_and_fail_order() and the orders RLS policies, as used
-- by getResumablePayment() (src/features/orders/server/get-resumable-payment.ts).
--
-- Same conventions as supabase/verification/order_reviews.sql: repeatable
-- and self-cleaning (one transaction, rolled back), plain SQL, run as the
-- database owner role (`postgres`):
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/payment_failed_terminal.sql
--
-- Payment RPCs run as `service_role` (as the Stripe webhook calls them);
-- order reads run as `authenticated` with JWT claims, so RLS applies as
-- PostgREST would. Every check raises on failure and prints "ok: ..." on
-- success; the last NOTICE is "ALL PAYMENT FAILED CHECKS PASSED".
--
-- Test ids use the prefix fa11e000-... and test users use
-- @failed-verification.invalid emails.

begin;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.check(p_ok boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception 'FAILED: %', p_label;
  end if;
  raise notice 'ok: %', p_label;
end;
$$;

-- Run an order-payment RPC as service_role; returns its result as text.
create function pg_temp.as_service(p_sql text) returns text
language plpgsql as $$
declare
  v text;
begin
  perform set_config('role', 'service_role', true);
  execute p_sql into v;
  perform set_config('role', 'none', true);
  return v;
exception when others then
  perform set_config('role', 'none', true);
  raise;
end;
$$;

-- Count the orders an authenticated user can see through RLS, with an
-- optional extra filter (the explicit buyer filter getResumablePayment adds).
create function pg_temp.visible_orders(p_sub uuid, p_order uuid, p_buyer uuid) returns integer
language plpgsql as $$
declare
  v integer;
begin
  perform set_config('request.jwt.claim.sub', p_sub::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v from public.orders
  where id = p_order and (p_buyer is null or buyer_id = p_buyer);
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return v;
exception when others then
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', '', true);
  raise;
end;
$$;

create function pg_temp.order_status(p_pi text) returns text
language sql as $$
  select status::text from public.orders where stripe_payment_intent_id = p_pi
$$;

create function pg_temp.stock(p_listing uuid) returns integer
language sql as $$
  select available_quantity from public.listings where id = p_listing
$$;

-- ---------------------------------------------------------------------------
-- Seed data (handle_new_user() creates the public.users rows)
-- ---------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data) values
  ('fa11e000-0000-4000-8000-0000000000a1', 's@failed-verification.invalid', '{"role":"supplier","display_name":"Failed Supplier"}'),
  ('fa11e000-0000-4000-8000-0000000000e1', 'r1@failed-verification.invalid', '{"role":"reseller","display_name":"Buyer One"}'),
  ('fa11e000-0000-4000-8000-0000000000e2', 'r2@failed-verification.invalid', '{"role":"reseller","display_name":"Buyer Two"}');

insert into public.listings (id, supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status) values
  ('fa11e000-0000-4000-8000-00000000a001', 'fa11e000-0000-4000-8000-0000000000a1', 'Failed listing', 'Levi''s', 'Denim', 10, 100, 5, 'Published');

insert into public.orders (id, listing_id, buyer_id, quantity, unit_price, total_price, listing_title, status, stripe_payment_intent_id) values
  ('fa11e000-0000-4000-8000-00000000f001', 'fa11e000-0000-4000-8000-00000000a001', 'fa11e000-0000-4000-8000-0000000000e1', 1, 100, 100, 'x', 'Pending', 'pi_failed_a'),
  ('fa11e000-0000-4000-8000-00000000f002', 'fa11e000-0000-4000-8000-00000000a001', 'fa11e000-0000-4000-8000-0000000000e1', 1, 100, 100, 'x', 'Pending', 'pi_failed_b');

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------

do $$
declare
  listing constant uuid := 'fa11e000-0000-4000-8000-00000000a001';
  supplier constant uuid := 'fa11e000-0000-4000-8000-0000000000a1';
  buyer constant uuid := 'fa11e000-0000-4000-8000-0000000000e1';
  other_buyer constant uuid := 'fa11e000-0000-4000-8000-0000000000e2';
  order_a constant uuid := 'fa11e000-0000-4000-8000-00000000f001';
begin
  -- A decline (payment_intent.payment_failed) fails the Pending order.
  perform pg_temp.check(pg_temp.as_service($q$select updated::text from public.mark_order_payment_failed('pi_failed_a')$q$) = 'true',
    'payment_failed: a Pending, unclaimed order is marked Payment Failed');
  perform pg_temp.check(pg_temp.order_status('pi_failed_a') = 'Payment Failed', 'the order is Payment Failed');

  -- Delayed or duplicate events never bring it back.
  perform pg_temp.check(pg_temp.as_service($q$select updated::text from public.mark_order_payment_failed('pi_failed_a')$q$) = 'false',
    'a delayed/duplicate payment_failed is a no-op');
  perform pg_temp.check(pg_temp.as_service($q$select outcome from public.claim_inventory_for_payment_intent('pi_failed_a')$q$) = 'not_pending',
    'a later authorization (amount_capturable_updated) cannot claim for it');
  perform pg_temp.check(pg_temp.stock(listing) = 5, 'no stock moved');
  perform pg_temp.check(pg_temp.as_service($q$select outcome from public.confirm_order_paid('pi_failed_a')$q$) = 'invalid_state',
    'confirm_order_paid cannot mark it Paid');
  perform pg_temp.check(pg_temp.as_service($q$select released::text from public.release_inventory_and_fail_order('pi_failed_a')$q$) = 'false',
    'release (payment_intent.canceled path) is a no-op');
  perform pg_temp.check(pg_temp.order_status('pi_failed_a') = 'Payment Failed' and pg_temp.stock(listing) = 5,
    'after every delayed event: still Payment Failed, stock unchanged');

  -- No database function can set an order back to Pending.
  perform pg_temp.check(not exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosrc ~* 'set\s+status\s*=\s*''Pending'''),
    'no public function sets an order status back to Pending');

  -- Another order of the same buyer is unaffected.
  perform pg_temp.check(pg_temp.order_status('pi_failed_b') = 'Pending', 'other orders are unaffected');

  -- RLS: the listing's supplier CAN read the buyer's order, so RLS alone
  -- doesn't make resume buyer-only; the explicit buyer filter does.
  perform pg_temp.check(pg_temp.visible_orders(buyer, order_a, null) = 1, 'RLS: the buyer can read their order');
  perform pg_temp.check(pg_temp.visible_orders(supplier, order_a, null) = 1, 'RLS: the listing''s supplier can also read it (orders_select_supplier)');
  perform pg_temp.check(pg_temp.visible_orders(supplier, order_a, supplier) = 0,
    'with the explicit buyer filter getResumablePayment adds, the supplier gets nothing');
  perform pg_temp.check(pg_temp.visible_orders(buyer, order_a, buyer) = 1, 'with the buyer filter, the buyer still gets the order');
  perform pg_temp.check(pg_temp.visible_orders(other_buyer, order_a, null) = 0, 'RLS: another buyer cannot read it at all');

  raise notice 'ALL PAYMENT FAILED CHECKS PASSED';
end;
$$;

rollback;

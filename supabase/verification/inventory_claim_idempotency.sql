-- Verification script for the inventory claim and its companions
-- (migrations 20261030120000_payment_failed_after_claim.sql and
-- 20261108120000_claim_inventory_already_claimed.sql):
-- claim_inventory_for_payment_intent(), confirm_order_paid(),
-- release_inventory_and_fail_order() and mark_order_payment_failed().
--
-- Same conventions as supabase/verification/order_reviews.sql: repeatable
-- and self-cleaning (one transaction, rolled back), plain SQL, run as the
-- database owner role (`postgres`):
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/inventory_claim_idempotency.sql
--
-- The RPCs are called as `service_role`, as the Stripe webhook calls them.
-- Every check raises on failure and prints "ok: ..." on success; the last
-- NOTICE is "ALL INVENTORY CLAIM CHECKS PASSED".
--
-- Two concurrent deliveries can't be shown in one session; the claim locks
-- the order row (FOR UPDATE) before reading inventory_claimed_at, so the
-- second waits and then sees 'already_claimed'.
--
-- Test ids use the prefix c1a1e000-... and test users use
-- @claim-verification.invalid emails.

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

-- Run an order-payment RPC as service_role; returns its outcome as text.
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

create function pg_temp.claim(p_pi text) returns text
language sql as $$
  select pg_temp.as_service(format('select outcome from public.claim_inventory_for_payment_intent(%L)', p_pi))
$$;

create function pg_temp.confirm(p_pi text) returns text
language sql as $$
  select pg_temp.as_service(format('select outcome from public.confirm_order_paid(%L)', p_pi))
$$;

create function pg_temp.release(p_pi text) returns text
language sql as $$
  select pg_temp.as_service(format('select released::text from public.release_inventory_and_fail_order(%L)', p_pi))
$$;

create function pg_temp.mark_failed(p_pi text) returns text
language sql as $$
  select pg_temp.as_service(format('select updated::text from public.mark_order_payment_failed(%L)', p_pi))
$$;

create function pg_temp.stock(p_listing uuid) returns integer
language sql as $$
  select available_quantity from public.listings where id = p_listing
$$;

create function pg_temp.order_status(p_pi text) returns text
language sql as $$
  select status::text from public.orders where stripe_payment_intent_id = p_pi
$$;

-- True when `p_sql`, run as `p_role`, raises the given SQLSTATE.
create function pg_temp.raises_as(p_role text, p_sql text, p_state text) returns boolean
language plpgsql as $$
begin
  perform set_config('role', p_role, true);
  execute p_sql;
  perform set_config('role', 'none', true);
  return false;
exception when others then
  perform set_config('role', 'none', true);
  return sqlstate = p_state;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seed data (handle_new_user() creates the public.users rows)
-- ---------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data) values
  ('c1a1e000-0000-4000-8000-0000000000a1', 's@claim-verification.invalid', '{"role":"supplier","display_name":"Claim Supplier"}'),
  ('c1a1e000-0000-4000-8000-0000000000e1', 'r@claim-verification.invalid', '{"role":"reseller","display_name":"Claim Reseller"}');

-- l1: 10 in stock. l2: 1 in stock (sells out). l3: 0 in stock.
insert into public.listings (id, supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status) values
  ('c1a1e000-0000-4000-8000-00000000a001', 'c1a1e000-0000-4000-8000-0000000000a1', 'Ten in stock', 'Levi''s', 'Denim', 10, 100, 10, 'Published'),
  ('c1a1e000-0000-4000-8000-00000000a002', 'c1a1e000-0000-4000-8000-0000000000a1', 'Last one', 'Levi''s', 'Denim', 10, 100, 1, 'Published'),
  ('c1a1e000-0000-4000-8000-00000000a003', 'c1a1e000-0000-4000-8000-0000000000a1', 'Sold out', 'Levi''s', 'Denim', 10, 100, 0, 'OutOfStock');

-- Orders, all quantity 1 unless noted: (PaymentIntent, listing, status, quantity)
insert into public.orders (listing_id, buyer_id, quantity, unit_price, total_price, listing_title, status, stripe_payment_intent_id)
select o.listing::uuid, 'c1a1e000-0000-4000-8000-0000000000e1', o.qty, 100, 100 * o.qty, 'x', o.status::public.order_status, o.pi
from (values
  ('pi_claim_a',        'c1a1e000-0000-4000-8000-00000000a001', 'Pending',        1),
  ('pi_claim_qty3',     'c1a1e000-0000-4000-8000-00000000a001', 'Pending',        3),
  ('pi_claim_last',     'c1a1e000-0000-4000-8000-00000000a002', 'Pending',        1),
  ('pi_claim_release',  'c1a1e000-0000-4000-8000-00000000a001', 'Pending',        1),
  ('pi_claim_failed',   'c1a1e000-0000-4000-8000-00000000a001', 'Payment Failed', 1),
  ('pi_claim_shipped',  'c1a1e000-0000-4000-8000-00000000a001', 'Shipped',        1),
  ('pi_claim_complete', 'c1a1e000-0000-4000-8000-00000000a001', 'Completed',      1),
  ('pi_claim_soldout',  'c1a1e000-0000-4000-8000-00000000a003', 'Pending',        1)
) as o(pi, listing, status, qty);

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------

do $$
declare
  l1 constant uuid := 'c1a1e000-0000-4000-8000-00000000a001';
  l2 constant uuid := 'c1a1e000-0000-4000-8000-00000000a002';
  l3 constant uuid := 'c1a1e000-0000-4000-8000-00000000a003';
begin
  -- 1-3. First claim decrements once; repeats return already_claimed and
  -- never decrement again (capture timeout / redelivery / crash).
  perform pg_temp.check(pg_temp.stock(l1) = 10, 'setup: listing has 10 in stock');
  perform pg_temp.check(pg_temp.claim('pi_claim_a') = 'claimed', 'first claim returns claimed');
  perform pg_temp.check(pg_temp.stock(l1) = 9, 'first claim decrements stock exactly once (10 -> 9)');
  perform pg_temp.check((select inventory_claimed_at is not null from public.orders where stripe_payment_intent_id = 'pi_claim_a'),
    'first claim stamps inventory_claimed_at');
  perform pg_temp.check(pg_temp.order_status('pi_claim_a') = 'Pending', 'a claim leaves the order Pending (capture and confirm come later)');
  perform pg_temp.check(pg_temp.claim('pi_claim_a') = 'already_claimed', 'second claim for the same order returns already_claimed');
  perform pg_temp.check(pg_temp.claim('pi_claim_a') = 'already_claimed', 'third claim for the same order returns already_claimed');
  perform pg_temp.check(pg_temp.stock(l1) = 9, 'repeated claims do not decrement again (still 9)');

  -- Quantity > 1 is decremented by the order quantity, once.
  perform pg_temp.check(pg_temp.claim('pi_claim_qty3') = 'claimed' and pg_temp.stock(l1) = 6, 'a quantity-3 order decrements 3 (9 -> 6)');
  perform pg_temp.check(pg_temp.claim('pi_claim_qty3') = 'already_claimed' and pg_temp.stock(l1) = 6, 'repeating the quantity-3 claim decrements nothing');

  -- Selling the last unit: OutOfStock, and a repeat doesn't go negative.
  perform pg_temp.check(pg_temp.claim('pi_claim_last') = 'claimed', 'claiming the last unit returns claimed');
  perform pg_temp.check(pg_temp.stock(l2) = 0 and (select status::text from public.listings where id = l2) = 'OutOfStock',
    'the last unit: stock 0 and the listing becomes OutOfStock');
  perform pg_temp.check(pg_temp.claim('pi_claim_last') = 'already_claimed' and pg_temp.stock(l2) = 0,
    'repeating a sold-out claim returns already_claimed (not insufficient_inventory) and stock stays 0');
  perform pg_temp.check(pg_temp.order_status('pi_claim_last') = 'Pending', 'the repeated sold-out claim does not fail the order');

  -- 9. After capture is confirmed: Paid is terminal for the claim.
  perform pg_temp.check(pg_temp.confirm('pi_claim_a') = 'confirmed', 'confirm_order_paid marks the claimed order Paid');
  perform pg_temp.check(pg_temp.claim('pi_claim_a') = 'already_paid' and pg_temp.stock(l1) = 6, 'a claim after Paid returns already_paid and decrements nothing');
  perform pg_temp.check(pg_temp.confirm('pi_claim_a') = 'already_paid', 'confirming twice is a no-op');
  perform pg_temp.check(pg_temp.release('pi_claim_a') = 'false' and pg_temp.stock(l1) = 6, 'a Paid order can never be released');

  -- 7. Definitive capture failure: release the claimed stock exactly once.
  perform pg_temp.check(pg_temp.claim('pi_claim_release') = 'claimed' and pg_temp.stock(l1) = 5, 'release case: claimed (6 -> 5)');
  perform pg_temp.check(pg_temp.release('pi_claim_release') = 'true', 'release_inventory_and_fail_order releases a claimed Pending order');
  perform pg_temp.check(pg_temp.stock(l1) = 6 and pg_temp.order_status('pi_claim_release') = 'Payment Failed',
    'release gives the stock back (5 -> 6) and fails the order');
  perform pg_temp.check(pg_temp.release('pi_claim_release') = 'false' and pg_temp.stock(l1) = 6, 'releasing again is a no-op: stock released exactly once');
  perform pg_temp.check(pg_temp.claim('pi_claim_release') = 'not_pending' and pg_temp.stock(l1) = 6, 'a released (Payment Failed) order cannot claim again');

  -- Releasing the last unit puts an OutOfStock listing back on sale.
  -- (Separate statements: a subquery reads the statement's starting
  -- snapshot, so it wouldn't see a release made in the same statement.)
  perform pg_temp.check(pg_temp.release('pi_claim_last') = 'true', 'the claimed last unit is released');
  perform pg_temp.check(pg_temp.stock(l2) = 1 and (select status::text from public.listings where id = l2) = 'Published',
    'releasing the last unit restores stock 1 and Published');

  -- 8. Failed or ineligible orders never claim.
  perform pg_temp.check(pg_temp.claim('pi_claim_failed') = 'not_pending', 'a Payment Failed order returns not_pending');
  perform pg_temp.check(pg_temp.claim('pi_claim_shipped') = 'not_pending', 'a Shipped order returns not_pending');
  perform pg_temp.check(pg_temp.claim('pi_claim_complete') = 'not_pending', 'a Completed order returns not_pending');
  perform pg_temp.check(pg_temp.stock(l1) = 6, 'ineligible orders decrement nothing');
  perform pg_temp.check(pg_temp.release('pi_claim_failed') = 'false' and pg_temp.stock(l1) = 6,
    'an order that never claimed is never released (no stock invented)');
  perform pg_temp.check(pg_temp.claim('pi_does_not_exist') = 'not_found', 'an unknown PaymentIntent returns not_found');

  -- Stock-availability check unchanged: not enough stock fails the order.
  perform pg_temp.check(pg_temp.claim('pi_claim_soldout') = 'insufficient_inventory', 'an unclaimed order with no stock returns insufficient_inventory');
  perform pg_temp.check(pg_temp.order_status('pi_claim_soldout') = 'Payment Failed' and pg_temp.stock(l3) = 0,
    'insufficient_inventory fails the order and leaves stock at 0');
  perform pg_temp.check(pg_temp.claim('pi_claim_soldout') = 'not_pending', 'that order cannot claim later');

  -- A late payment_failed never fails an order that holds stock.
  perform pg_temp.check(pg_temp.mark_failed('pi_claim_qty3') = 'false' and pg_temp.order_status('pi_claim_qty3') = 'Pending',
    'mark_order_payment_failed skips a claimed Pending order');

  -- Privileges: only the service role can call the claim.
  perform pg_temp.check(pg_temp.raises_as('authenticated', 'select * from public.claim_inventory_for_payment_intent(''pi_claim_qty3'')', '42501'),
    'authenticated cannot call claim_inventory_for_payment_intent');
  perform pg_temp.check(pg_temp.raises_as('anon', 'select * from public.claim_inventory_for_payment_intent(''pi_claim_qty3'')', '42501'),
    'anon cannot call claim_inventory_for_payment_intent');
  perform pg_temp.check(pg_temp.stock(l1) = 6, 'refused calls changed nothing');

  perform pg_temp.check(
    (select prosecdef from pg_proc where oid = 'public.claim_inventory_for_payment_intent(text)'::regprocedure),
    'claim_inventory_for_payment_intent is SECURITY DEFINER');

  raise notice 'ALL INVENTORY CLAIM CHECKS PASSED';
end;
$$;

rollback;

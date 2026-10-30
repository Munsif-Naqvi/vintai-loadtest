-- Migration: a late payment_failed must not fail an order that has claimed inventory
--
-- Stripe doesn't guarantee event order. After a decline the buyer can retry
-- on the same PaymentIntent, and the retry's amount_capturable_updated can
-- be processed before the decline's payment_failed. If payment_failed lands
-- after claim_inventory_for_payment_intent() but before confirm_order_paid(),
-- the order is still Pending, so mark_order_payment_failed() failed it while
-- the capture went through: the buyer was charged, the order showed Payment
-- Failed, confirm_order_paid() returned 'invalid_state', and the claimed
-- inventory was never released.
--
-- Fix: record the claim on the order and make the "fail an unclaimed order"
-- and "release a claimed order" transitions conditional on it, with the
-- claim serialized against both by a row lock on the order. Same atomic
-- conditional UPDATE pattern as every other order transition; no new status.

-- =========================================================================
-- 1. orders.inventory_claimed_at: set by the claim, inside the same
--    transaction that decrements available_quantity. Null for every
--    existing row; Pending orders claimed before this migration (only ones
--    left Pending by an ambiguous capture) need manual reconciliation as
--    before.
-- =========================================================================

alter table public.orders add column inventory_claimed_at timestamptz;

comment on column public.orders.inventory_claimed_at is
  'When claim_inventory_for_payment_intent() decremented inventory for this order. Null until claimed.';

-- =========================================================================
-- 2. claim_inventory_for_payment_intent(): unchanged outcomes, but it now
--    locks the order row first (FOR UPDATE) and stamps inventory_claimed_at
--    on a successful claim. The lock serializes it against
--    mark_order_payment_failed(): whichever runs second sees the other's
--    committed result (an already-failed order returns 'not_pending'; an
--    already-claimed order is skipped by the payment-failed update).
-- =========================================================================

create or replace function public.claim_inventory_for_payment_intent(
  p_stripe_payment_intent_id text
)
returns table (order_id uuid, outcome text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_order_status public.order_status;
  v_listing_id uuid;
  v_quantity integer;
  v_claimed_listing_id uuid;
begin
  select id, status, listing_id, quantity
  into v_order_id, v_order_status, v_listing_id, v_quantity
  from public.orders
  where stripe_payment_intent_id = p_stripe_payment_intent_id
  for update;

  if not found then
    return query select null::uuid, 'not_found';
    return;
  end if;

  if v_order_status = 'Paid' then
    return query select v_order_id, 'already_paid';
    return;
  end if;

  if v_order_status <> 'Pending' then
    return query select v_order_id, 'not_pending';
    return;
  end if;

  update public.listings
  set available_quantity = available_quantity - v_quantity,
      status = case
        when available_quantity - v_quantity = 0 and status = 'Published'
          then 'OutOfStock'::public.listing_status
        else status
      end,
      updated_at = now()
  where id = v_listing_id
    and available_quantity >= v_quantity
  returning id into v_claimed_listing_id;

  if v_claimed_listing_id is null then
    update public.orders
    set status = 'Payment Failed', updated_at = now()
    where id = v_order_id;
    return query select v_order_id, 'insufficient_inventory';
    return;
  end if;

  update public.orders
  set inventory_claimed_at = now(), updated_at = now()
  where id = v_order_id;

  return query select v_order_id, 'claimed';
end;
$$;

revoke all on function public.claim_inventory_for_payment_intent(text) from public;
grant execute on function public.claim_inventory_for_payment_intent(text) to service_role;

-- =========================================================================
-- 3. mark_order_payment_failed(): only fails a Pending order that hasn't
--    claimed inventory. Once claimed, the capture path owns the outcome
--    (confirm_order_paid() or release_inventory_and_fail_order()).
-- =========================================================================

create or replace function public.mark_order_payment_failed(
  p_stripe_payment_intent_id text
)
returns table (order_id uuid, updated boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
begin
  update public.orders
  set status = 'Payment Failed', updated_at = now()
  where stripe_payment_intent_id = p_stripe_payment_intent_id
    and status = 'Pending'
    and inventory_claimed_at is null
  returning id into v_order_id;

  if v_order_id is null then
    -- No matching order, already past Pending (e.g. a duplicate delivery),
    -- or inventory already claimed (a late payment_failed after a
    -- successful retry). No-op in every case.
    return query select null::uuid, false;
    return;
  end if;

  return query select v_order_id, true;
end;
$$;

revoke all on function public.mark_order_payment_failed(text) from public;
grant execute on function public.mark_order_payment_failed(text) to service_role;

-- =========================================================================
-- 4. release_inventory_and_fail_order(): only gives inventory back for an
--    order that actually claimed it, so it is safe to call for any
--    PaymentIntent that can no longer be captured (see the webhook's
--    payment_intent.canceled handler). Same OutOfStock -> Published
--    behavior as before.
-- =========================================================================

create or replace function public.release_inventory_and_fail_order(
  p_stripe_payment_intent_id text
)
returns table (order_id uuid, released boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_listing_id uuid;
  v_quantity integer;
begin
  select id, listing_id, quantity
  into v_order_id, v_listing_id, v_quantity
  from public.orders
  where stripe_payment_intent_id = p_stripe_payment_intent_id
    and status = 'Pending'
    and inventory_claimed_at is not null
  for update;

  if not found then
    return query select null::uuid, false;
    return;
  end if;

  update public.listings
  set available_quantity = available_quantity + v_quantity,
      status = case
        when available_quantity + v_quantity > 0 and status = 'OutOfStock'
          then 'Published'::public.listing_status
        else status
      end,
      updated_at = now()
  where id = v_listing_id;

  update public.orders
  set status = 'Payment Failed', updated_at = now()
  where id = v_order_id;

  return query select v_order_id, true;
end;
$$;

revoke all on function public.release_inventory_and_fail_order(text) from public;
grant execute on function public.release_inventory_and_fail_order(text) to service_role;

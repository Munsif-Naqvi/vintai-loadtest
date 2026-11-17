-- Migration: make the inventory claim idempotent per order ('already_claimed')
--
-- Depends on 20261030120000_payment_failed_after_claim.sql, which added
-- orders.inventory_claimed_at and the row lock in the claim.
--
-- Bug: claim_inventory_for_payment_intent() only refused Paid and
-- non-Pending orders. An order that had already claimed but was still
-- Pending (capture outcome unknown, or a crash before confirm_order_paid)
-- was claimed again when Stripe delivered amount_capturable_updated again,
-- so one order of quantity 1 took 2 units (stock 10 -> 9 -> 8).
--
-- Fix: inventory_claimed_at is the authoritative "this order holds stock"
-- marker (set in the same transaction as the decrement). A Pending order
-- that already has it returns 'already_claimed' and decrements nothing; the
-- webhook then resumes capture with the same idempotency key. Outcomes:
--
--   not_found              no order for this PaymentIntent
--   already_paid           order is Paid (terminal, unchanged)
--   not_pending            Payment Failed / Shipped / Completed: no claim
--   already_claimed        Pending, stock already claimed: no decrement
--   insufficient_inventory Pending, not claimed, not enough stock: order
--                          becomes Payment Failed (unchanged)
--   claimed                Pending, not claimed: stock decremented and
--                          inventory_claimed_at stamped (unchanged)
--
-- The order row is still locked (FOR UPDATE) before any check, so two
-- concurrent deliveries are serialized: the second sees the first's
-- committed inventory_claimed_at and returns 'already_claimed'. The
-- conditional stock decrement and the OutOfStock transition are unchanged.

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
  v_inventory_claimed_at timestamptz;
  v_listing_id uuid;
  v_quantity integer;
  v_claimed_listing_id uuid;
begin
  select id, status, inventory_claimed_at, listing_id, quantity
  into v_order_id, v_order_status, v_inventory_claimed_at, v_listing_id, v_quantity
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

  if v_inventory_claimed_at is not null then
    return query select v_order_id, 'already_claimed';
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

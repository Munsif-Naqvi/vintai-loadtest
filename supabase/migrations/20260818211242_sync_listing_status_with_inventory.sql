-- Migration: Sync listing_status with available_quantity
--
-- Found during manual F1 testing: available_quantity correctly reached
-- 0 after a successful purchase, but listing_status stayed 'Published'.
-- This is a real bug, not cosmetic — getPublishedListings (the
-- marketplace browse feed) filters strictly on status = 'Published', so
-- a sold-out listing with a stale status would keep appearing as
-- available in general browsing/search, not just look slightly wrong on
-- its own page.
--
-- Both directions are fixed, symmetrically, inside the exact same atomic
-- UPDATE statements that already change available_quantity — no new
-- round trip, no new function, no change to the locked payment/capture
-- semantics themselves.

-- =========================================================================
-- 1. claim_inventory_for_payment_intent(): when the decrement brings
--    available_quantity to exactly 0, also set status = 'OutOfStock' in
--    the same statement. Only touches status if it was 'Published' —
--    deliberately does not resurrect a listing a supplier has separately
--    Archived, for instance.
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
  where stripe_payment_intent_id = p_stripe_payment_intent_id;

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

  return query select v_order_id, 'claimed';
end;
$$;

revoke all on function public.claim_inventory_for_payment_intent(text) from public;
grant execute on function public.claim_inventory_for_payment_intent(text) to service_role;

-- =========================================================================
-- 2. release_inventory_and_fail_order(): symmetric fix. When restoring
--    inventory brings available_quantity back above 0, flip status back
--    to 'Published' — only if it's currently 'OutOfStock' (won't touch a
--    listing a supplier has separately Archived in the meantime).
--    Without this, a listing could get stuck permanently OutOfStock even
--    after a capture failure correctly gives its inventory back.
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
    and status = 'Pending';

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

-- =========================================================================
-- 3. Widen listings_select_published to also permit OutOfStock.
--
--    Required for the application-level query change
--    (getPublishedListingById now selecting 'Published' OR
--    'OutOfStock') to have any effect at all — RLS is evaluated
--    independently of what a query asks for, and the existing policy
--    (status = 'Published' only) would otherwise make an OutOfStock
--    row invisible regardless of the query, silently reproducing the
--    exact 404 this fix exists to remove.
--
--    Not a weakening of the security boundary: OutOfStock listings are
--    still ordinary public marketplace items (they were readable when
--    they had stock), just temporarily depleted — this is standard
--    "view a sold-out product page" behavior, not exposure of anything
--    private. The column selection in getPublishedListingById is
--    unchanged (still the same public-safe column list, never
--    supplier_id or other non-public fields).
-- =========================================================================

drop policy "listings_select_published" on public.listings;

create policy "listings_select_published"
  on public.listings
  for select
  to public
  using (status in ('Published', 'OutOfStock'));
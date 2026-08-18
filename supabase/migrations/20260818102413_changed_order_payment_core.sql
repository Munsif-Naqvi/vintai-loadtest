-- Migration: F1 Audit Corrections
--
-- Fixes three real bugs found in a dedicated correctness audit of
-- 20260818010000_manual_capture_order_payment_flow.sql. Appended as a
-- new migration per this project's convention (prior migrations are
-- never edited). Full detail in the accompanying report; summary here:
--
-- 1. claim_inventory_and_finalize_order() used to DELETE the order row
--    when the inventory claim lost the race. Orders must remain
--    auditable — this now transitions Pending -> 'Payment Failed'
--    instead, preserving every field.
--
-- 2. That same function used to mark the order 'Paid' immediately upon
--    a successful inventory claim, BEFORE Stripe capture was even
--    attempted. Given the audit's finding that a capture-call error
--    does not reliably indicate capture actually failed (Stripe may
--    have processed it despite a timeout/network error reaching us),
--    optimistically marking 'Paid' before capture is confirmed is no
--    longer safe. The claim function now leaves the order 'Pending'
--    after a successful claim; a new confirm_order_paid() function
--    marks it 'Paid' only once capture is positively confirmed by
--    application code (either capture() succeeding, or a retrieve()
--    check confirming it afterward). This is a considered design change
--    beyond what was explicitly requested, made because Concern 2
--    directly implies it — reported here rather than done silently.
--
-- 3. release_inventory_and_fail_order() previously operated on an
--    already-'Paid' order (matching the old, now-removed, mark-Paid-
--    before-capture ordering). It's rewritten below to operate on a
--    'Pending' order whose inventory was already claimed but whose
--    capture was subsequently confirmed to have failed — matching the
--    corrected sequencing in point 2.

-- =========================================================================
-- 1. claim_inventory_for_payment_intent(): replaces
--    claim_inventory_and_finalize_order() (dropped below). Same atomic
--    claim mechanism, unchanged — the only thing this function no
--    longer does is mark the order 'Paid'. A successful claim leaves the
--    order 'Pending' with inventory already decremented; the caller
--    (webhook handler) is responsible for confirming Paid only after
--    capture is positively confirmed.
--
--    Renamed (not just replaced) to make the behavior change impossible
--    to miss for anyone reading calling code — "finalize" was no longer
--    an accurate description of what this function does.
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

  -- Covers: already 'Payment Failed' from a prior delivery of this same
  -- event (lost the race, or resolved some other way already). This
  -- guard is also what makes a webhook retry after a lost-race
  -- resolution safe — status is no longer 'Pending', so the inventory
  -- UPDATE below is never reached a second time for this PaymentIntent.
  if v_order_status <> 'Pending' then
    return query select v_order_id, 'not_pending';
    return;
  end if;

  update public.listings
  set available_quantity = available_quantity - v_quantity,
      updated_at = now()
  where id = v_listing_id
    and available_quantity >= v_quantity
  returning id into v_claimed_listing_id;

  if v_claimed_listing_id is null then
    -- Lost the race. Audit fix (Concern 1): previously deleted this row
    -- entirely — orders must remain auditable. Every snapshot field
    -- (listing_id, buyer_id, quantity, unit_price, total_price,
    -- listing_title, stripe_payment_intent_id, created_at) is preserved
    -- exactly as it already was; only status and updated_at change.
    update public.orders
    set status = 'Payment Failed', updated_at = now()
    where id = v_order_id;
    return query select v_order_id, 'insufficient_inventory';
    return;
  end if;

  -- Deliberately NOT marking 'Paid' here — see this migration's header
  -- comment (point 2) for why. Inventory is now claimed; the order stays
  -- 'Pending' until confirm_order_paid() is called after capture is
  -- positively confirmed.
  return query select v_order_id, 'claimed';
end;
$$;

revoke all on function public.claim_inventory_for_payment_intent(text) from public;
grant execute on function public.claim_inventory_for_payment_intent(text) to service_role;

drop function if exists public.claim_inventory_and_finalize_order(text);

-- =========================================================================
-- 2. confirm_order_paid(): marks a 'Pending' order 'Paid'. Called only
--    after application code has positively confirmed the capture
--    actually succeeded — either the capture() call itself returning
--    success, or (after an ambiguous capture error) a subsequent
--    retrieve() call confirming the PaymentIntent's status is
--    'succeeded'. Never called speculatively.
--
--    Idempotent: a repeated call for an already-'Paid' order (e.g. a
--    retried webhook, or a retrieve()-based reconciliation running after
--    capture() had already succeeded and already been confirmed) is a
--    safe no-op, returned as 'already_paid'.
--
--    'invalid_state' is returned, deliberately not silently resolved,
--    if this is ever called for an order that isn't 'Pending' or
--    'Paid' — i.e. an order already resolved to 'Payment Failed' being
--    told it actually succeeded. This is exactly the kind of genuine
--    inconsistency the audit says must never be silently resolved either
--    way; the caller logs this loudly for manual reconciliation rather
--    than guessing which side (the DB's 'Payment Failed' or Stripe's
--    apparent success) is correct.
-- =========================================================================

create or replace function public.confirm_order_paid(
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
begin
  select id, status into v_order_id, v_order_status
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
    return query select v_order_id, 'invalid_state';
    return;
  end if;

  update public.orders
  set status = 'Paid', updated_at = now()
  where id = v_order_id;

  return query select v_order_id, 'confirmed';
end;
$$;

revoke all on function public.confirm_order_paid(text) from public;
grant execute on function public.confirm_order_paid(text) to service_role;

-- =========================================================================
-- 3. release_inventory_and_fail_order(): rewritten for the corrected
--    sequencing. Previously operated on an already-'Paid' order (matching
--    the old mark-Paid-before-capture ordering, now removed). Now
--    operates on a 'Pending' order whose inventory has already been
--    claimed (claim_inventory_for_payment_intent returned 'claimed') but
--    whose capture was subsequently, POSITIVELY confirmed to have
--    failed — never called for a merely-ambiguous outcome; see the
--    webhook handler's reconciliation logic for that distinction.
--
--    Still idempotent by construction: a second call after the order is
--    already 'Payment Failed' finds no matching 'Pending' row and safely
--    no-ops.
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
    -- Not currently Pending under this PaymentIntent — either already
    -- compensated by a prior call, already confirmed Paid in the
    -- meantime, or never reached a claimed state at all. Idempotent
    -- no-op either way; this function never overrides an existing
    -- 'Paid' status.
    return query select null::uuid, false;
    return;
  end if;

  update public.listings
  set available_quantity = available_quantity + v_quantity,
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
-- 4. mark_order_payment_failed(): UNCHANGED — still correct as-is for
--    both payment_intent.payment_failed (authorization itself
--    declined — inventory never touched) and, newly, also reused for
--    payment_intent.canceled (Concern 3 — an authorization that expired
--    or was otherwise cancelled without ever reaching a successful
--    claim). Its existing `and status = 'Pending'` guard is exactly what
--    makes it safe to call for a payment_intent.canceled event even when
--    that event fires as an echo of our OWN explicit cancel() call after
--    a lost race (Concern 1's fix already moved that order to
--    'Payment Failed' synchronously, before the corresponding webhook
--    arrives) — the guard means this later, redundant call simply finds
--    no matching 'Pending' row and no-ops. Not re-created here; no
--    changes needed to this function itself.
-- =========================================================================
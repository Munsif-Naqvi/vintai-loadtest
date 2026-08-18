-- Migration: Order & Payment Core (Milestone F1)
--
-- CONFLICT FOUND AND RESOLVED, reported per the milestone's own
-- instruction to report rather than silently redesign — see the
-- accompanying implementation report for full detail:
--
-- The milestone specifies a locked order_status lifecycle of
-- ('Pending', 'Paid', 'Fulfilled', 'Completed', 'Payment Failed'). The
-- EXISTING order_status enum (20260802001000_create_orders_table.sql)
-- was actually ('Pending Fulfillment', 'Fulfilled', 'Cancelled') — a
-- different set entirely, missing 'Paid' and 'Payment Failed', which
-- the payment-first flow this milestone requires cannot function
-- without. Since the milestone's own text is explicit and detailed about
-- what this lifecycle must be ("Do not add additional order states" —
-- implying these five ARE the complete intended set), this is treated as
-- the authoritative target and the enum is migrated to match, not left
-- as-is. No production order data is assumed to exist yet at this
-- project stage; the value mapping below is best-effort or the (unlikely
-- to be hit) case that some already exists.

-- =========================================================================
-- 1. Migrate order_status to the milestone's specified lifecycle.
-- =========================================================================

alter type public.order_status rename to order_status_old;

create type public.order_status as enum (
  'Pending',
  'Paid',
  'Fulfilled',
  'Completed',
  'Payment Failed'
);

alter table public.orders alter column status drop default;

alter table public.orders
  alter column status type public.order_status
  using (
    case status::text
      when 'Pending Fulfillment' then 'Pending'
      when 'Fulfilled' then 'Fulfilled'
      -- Best-effort mapping: 'Cancelled' has no exact equivalent in the
      -- new lifecycle. 'Payment Failed' is the closest existing state
      -- for "this did not result in a completed purchase." Flagged
      -- explicitly here and in the report rather than assumed silently.
      when 'Cancelled' then 'Payment Failed'
      else 'Pending'
    end
  )::public.order_status;

alter table public.orders alter column status set default 'Pending';

drop type public.order_status_old;

comment on column public.orders.status is
  'Pending: payment initiated, not yet confirmed. Paid: payment succeeded AND inventory claimed. Fulfilled: supplier shipped. Completed: buyer confirmed receipt. Payment Failed: payment itself failed (not an inventory-race loss — see claim_inventory_and_finalize_order).';

-- =========================================================================
-- 2. Support index for webhook lookups by PaymentIntent id. The existing
--    unique constraint (orders_stripe_payment_intent_id_unique) already
--    creates an index implicitly — this is a no-op safety net in case
--    that ever changes, and documents the access pattern explicitly.
-- =========================================================================

create index if not exists orders_stripe_payment_intent_id_lookup_idx
  on public.orders (stripe_payment_intent_id);

-- =========================================================================
-- 3. claim_inventory_and_finalize_order(): the core atomic operation this
--    milestone requires. SECURITY DEFINER, unlike this project's other
--    RPCs (present_listing, end_live_session, create_grading_job — all
--    SECURITY INVOKER) — a deliberate, necessary exception: this function
--    is called from the Stripe webhook handler, which has no
--    authenticated Supabase user/session at all (Stripe calls our server
--    directly; there is no auth.uid() to invoke as). It is granted only
--    to service_role, never to authenticated or public, so it cannot be
--    called by a regular client under any circumstance — matching this
--    project's existing rule that service-role-equivalent access is
--    restricted to trusted backend code only.
--
--    Idempotent by construction: takes the PaymentIntent id (Stripe's
--    own idempotency anchor, backed by the pre-existing unique
--    constraint on orders.stripe_payment_intent_id) and looks up the
--    order itself, rather than trusting a caller-supplied order id or
--    quantity. Calling this twice for the same PaymentIntent is always
--    safe — see the three early-return cases below.
--
--    Single function invocation = single transaction in Postgres, which
--    is what makes the inventory decrement and the order's Pending ->
--    Paid transition atomic together: if the RETURNING row from the
--    inventory UPDATE is empty, the function raises and the whole
--    transaction (including the order status change) rolls back —
--    nothing is ever left partially committed.
-- =========================================================================

create or replace function public.claim_inventory_and_finalize_order(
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

  -- Case 1: no order row for this PaymentIntent at all. Should not
  -- normally happen (the order is created before payment confirmation
  -- can occur), but a webhook can legitimately arrive for a PaymentIntent
  -- this system doesn't recognize (e.g. a stale/replayed event, or one
  -- from a different environment sharing the same Stripe test account).
  -- Returned distinctly rather than raised, so the caller can log and
  -- move on without treating it as its own failure.
  if not found then
    return query select null::uuid, 'not_found';
    return;
  end if;

  -- Case 2: already finalized as Paid — a webhook retry or duplicate
  -- invocation. Idempotent no-op: report success without touching
  -- inventory again.
  if v_order_status = 'Paid' then
    return query select v_order_id, 'already_paid';
    return;
  end if;

  -- Case 3: not in a state this function is meant to act on (e.g.
  -- already Payment Failed, or a later fulfillment state somehow).
  -- Treated as an idempotent no-op rather than an error — this function
  -- is only ever meant to move a Pending order forward once.
  if v_order_status <> 'Pending' then
    return query select v_order_id, 'not_pending';
    return;
  end if;

  -- The atomic claim itself: the WHERE clause's quantity check and the
  -- decrement happen as one indivisible statement. Under concurrent
  -- purchases for the same limited inventory, Postgres's row-level
  -- locking during the UPDATE ensures only as many callers as there is
  -- inventory for can ever see a returned row — this is what the
  -- milestone's "payment-first race" requirement depends on, and why an
  -- application-side read-then-write was never an option.
  update public.listings
  set available_quantity = available_quantity - v_quantity,
      updated_at = now()
  where id = v_listing_id
    and available_quantity >= v_quantity
  returning id into v_claimed_listing_id;

  if v_claimed_listing_id is null then
    -- Lost the race (or someone else already claimed the remaining
    -- stock). Per the milestone: "no order is created" — this Pending
    -- row is deleted, not left dangling in a permanently-stuck Pending
    -- state, and not marked Payment Failed either (the payment itself
    -- succeeded; it is the inventory claim that failed — a distinct
    -- outcome the milestone is explicit about not conflating). The
    -- caller (webhook handler) is responsible for issuing the actual
    -- Stripe refund; this function only handles the database side.
    delete from public.orders where id = v_order_id;
    return query select v_order_id, 'insufficient_inventory';
    return;
  end if;

  update public.orders
  set status = 'Paid', updated_at = now()
  where id = v_order_id;

  return query select v_order_id, 'claimed';
end;
$$;

revoke all on function public.claim_inventory_and_finalize_order(text) from public;
grant execute on function public.claim_inventory_and_finalize_order(text) to service_role;

-- =========================================================================
-- 4. mark_order_payment_failed(): the simple counterpart for Stripe's
--    payment_intent.payment_failed event — no inventory logic involved at
--    all, since inventory is never touched until claim_inventory_and_
--    finalize_order runs. Same SECURITY DEFINER / service_role-only
--    reasoning as above.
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
  returning id into v_order_id;

  if v_order_id is null then
    -- Either no matching order, or it's already past Pending (e.g. a
    -- duplicate delivery of this same event) — idempotent no-op either
    -- way.
    return query select null::uuid, false;
    return;
  end if;

  return query select v_order_id, true;
end;
$$;

revoke all on function public.mark_order_payment_failed(text) from public;
grant execute on function public.mark_order_payment_failed(text) to service_role;
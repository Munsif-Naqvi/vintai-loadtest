-- Migration: fulfill_order() — Milestone F2 (Supplier Fulfillment)
--
-- Reviewed against orders_rls.sql's own comment before writing this:
-- "UPDATE: intentionally no policy — fulfillment status progression is
-- handled by the backend via the service role, never by clients." This
-- is NOT a conflict with F2 — it's the exact mechanism used here.
-- SECURITY DEFINER means this function executes with elevated privilege
-- (the same class of access the comment calls "the service role"),
-- while auth.uid() inside the function body still reflects the real
-- calling supplier's own session — so ownership is verified against the
-- actual caller, never trusted from anything client-supplied, and the
-- write itself doesn't depend on a new RLS UPDATE policy on orders. This
-- matches every other order-mutating function already in this project
-- (claim_inventory_for_payment_intent, confirm_order_paid,
-- release_inventory_and_fail_order, mark_order_payment_failed) — the
-- only difference is grant target: those are service_role-only (called
-- from the Stripe webhook, which has no user session at all); this one
-- is granted to `authenticated`, since it's the supplier's own direct
-- action that triggers it.
--
-- Ownership is derived exactly as specified: orders -> listing ->
-- listing.supplier_id = auth.uid(). A client-supplied order id is the
-- only input; nothing about supplier identity is ever taken from the
-- client.

create or replace function public.fulfill_order(
  p_order_id uuid
)
returns table (order_id uuid, outcome text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_status public.order_status;
  v_listing_supplier_id uuid;
begin
  select o.id, o.status, l.supplier_id
  into v_order_id, v_status, v_listing_supplier_id
  from public.orders o
  join public.listings l on l.id = o.listing_id
  where o.id = p_order_id;

  if not found then
    return query select null::uuid, 'not_found';
    return;
  end if;

  -- Ownership check. A non-owning supplier and a buyer both fail this
  -- identically — collapsed into the same 'not_found' outcome as a
  -- genuinely nonexistent order, matching this project's established
  -- pattern elsewhere (e.g. getOwnedGradingJob, getPresentedListingDetails)
  -- of never confirming to an unauthorized caller that a row exists.
  if v_listing_supplier_id is distinct from auth.uid() then
    return query select null::uuid, 'not_found';
    return;
  end if;

  -- Idempotent: repeating this on an already-Fulfilled order is a safe
  -- no-op, not an error and not a re-update.
  if v_status = 'Fulfilled' then
    return query select v_order_id, 'already_fulfilled';
    return;
  end if;

  -- Every other status (Pending, Payment Failed, Completed) is rejected.
  -- Only a genuinely Paid order may transition.
  if v_status <> 'Paid' then
    return query select v_order_id, 'not_paid';
    return;
  end if;

  update public.orders
  set status = 'Fulfilled', updated_at = now()
  where id = v_order_id;

  return query select v_order_id, 'fulfilled';
end;
$$;

revoke all on function public.fulfill_order(uuid) from public;
grant execute on function public.fulfill_order(uuid) to authenticated;
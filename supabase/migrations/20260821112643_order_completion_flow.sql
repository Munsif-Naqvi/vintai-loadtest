-- Migration: complete_order() + atomicity fix for fulfill_order()
--
-- === Atomicity fix for fulfill_order() ===
--
-- Found during inspection before implementing this milestone:
-- fulfill_order() previously read `status` via a SELECT, checked it in
-- plpgsql, then ran an unconditional UPDATE. Under two genuinely
-- concurrent calls for the same order, Postgres's row locking still
-- guarantees the final DATA is correct (both attempts converge on the
-- same 'Fulfilled' value, so nothing is corrupted) — but the SECOND
-- caller's earlier SELECT could read a stale 'Paid' before the first
-- caller's UPDATE commits, causing it to report the misleading outcome
-- 'fulfilled' (implying it just performed the transition) instead of
-- the accurate 'already_fulfilled'. This is exactly the "unsafe
-- read-then-update sequence" this milestone explicitly warns against —
-- the condition belongs inside the UPDATE's own WHERE clause, evaluated
-- atomically with the write itself, not in separate application logic
-- beforehand. Same pattern already proven correct elsewhere in this
-- project (claim_inventory_for_payment_intent).
--
-- === complete_order() ===
--
-- Same shape and same correctness pattern, for the reseller's
-- Fulfilled -> Completed transition. Ownership here is direct
-- (orders.buyer_id = auth.uid()), matching orders_select_buyer's own
-- RLS condition exactly — no join needed, unlike fulfill_order which
-- has to join through listings to find the owning supplier.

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
  v_listing_supplier_id uuid;
  v_current_status public.order_status;
  v_updated_id uuid;
begin
  select o.id, o.status, l.supplier_id
  into v_order_id, v_current_status, v_listing_supplier_id
  from public.orders o
  join public.listings l on l.id = o.listing_id
  where o.id = p_order_id;

  if not found then
    return query select null::uuid, 'not_found';
    return;
  end if;

  if v_listing_supplier_id is distinct from auth.uid() then
    return query select null::uuid, 'not_found';
    return;
  end if;

  update public.orders
  set status = 'Fulfilled', updated_at = now()
  where id = p_order_id and status = 'Paid'
  returning id into v_updated_id;

  if v_updated_id is not null then
    return query select v_updated_id, 'fulfilled';
    return;
  end if;

  select status into v_current_status from public.orders where id = p_order_id;

  if v_current_status = 'Fulfilled' then
    return query select v_order_id, 'already_fulfilled';
    return;
  end if;

  return query select v_order_id, 'not_paid';
end;
$$;

revoke all on function public.fulfill_order(uuid) from public;
grant execute on function public.fulfill_order(uuid) to authenticated;

create or replace function public.complete_order(
  p_order_id uuid
)
returns table (order_id uuid, outcome text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_buyer_id uuid;
  v_current_status public.order_status;
  v_updated_id uuid;
begin
  select id, buyer_id, status
  into v_order_id, v_buyer_id, v_current_status
  from public.orders
  where id = p_order_id;

  if not found then
    return query select null::uuid, 'not_found';
    return;
  end if;

  if v_buyer_id is distinct from auth.uid() then
    return query select null::uuid, 'not_found';
    return;
  end if;

  update public.orders
  set status = 'Completed', updated_at = now()
  where id = p_order_id and status = 'Fulfilled'
  returning id into v_updated_id;

  if v_updated_id is not null then
    return query select v_updated_id, 'completed';
    return;
  end if;

  select status into v_current_status from public.orders where id = p_order_id;

  if v_current_status = 'Completed' then
    return query select v_order_id, 'already_completed';
    return;
  end if;

  return query select v_order_id, 'not_fulfilled';
end;
$$;

revoke all on function public.complete_order(uuid) from public;
grant execute on function public.complete_order(uuid) to authenticated;
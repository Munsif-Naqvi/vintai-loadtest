-- Migration: Fulfilled -> Shipped terminology change
--
-- Domain-level rename, not a cosmetic UI change. The order lifecycle
-- itself is unchanged (still exactly five states, same transition
-- rules) — only the third state's name changes, everywhere it's
-- represented: the enum value itself, the RPC that performs that
-- transition, and every literal comparison against it.
--
-- === Enum ===
--
-- ALTER TYPE ... RENAME VALUE is the correct, minimal tool here — a
-- single atomic statement that renames the enum label in place. Every
-- existing row currently storing 'Fulfilled' is automatically now
-- 'Shipped', with no manual UPDATE, no data loss, and no risk of a
-- partially-migrated state — this is fundamentally different from the
-- enum-recreation migrations used earlier in this project's history
-- (e.g. 20260818000000_order_payment_core.sql), which were needed
-- because those changed the actual SET of values. Here the set of
-- values is unchanged (still five), only one label changes.
alter type public.order_status rename value 'Fulfilled' to 'Shipped';

-- === ship_order(): replaces fulfill_order() ===
--
-- Same atomic, conditional-UPDATE logic as the current
-- fulfill_order() (see 20260824000000_order_completion_flow.sql for
-- the full correctness reasoning — unchanged here), renamed throughout:
-- function name, outcome values ('fulfilled'/'already_fulfilled' ->
-- 'shipped'/'already_shipped'), and the literal status comparisons
-- (now comparing against 'Shipped', which is what the renamed enum
-- value actually is after the ALTER TYPE above).
create or replace function public.ship_order(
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
  set status = 'Shipped', updated_at = now()
  where id = p_order_id and status = 'Paid'
  returning id into v_updated_id;

  if v_updated_id is not null then
    return query select v_updated_id, 'shipped';
    return;
  end if;

  select status into v_current_status from public.orders where id = p_order_id;

  if v_current_status = 'Shipped' then
    return query select v_order_id, 'already_shipped';
    return;
  end if;

  return query select v_order_id, 'not_paid';
end;
$$;

revoke all on function public.ship_order(uuid) from public;
grant execute on function public.ship_order(uuid) to authenticated;

-- fulfill_order() is dropped, not just superseded — nothing should call
-- it anymore, and leaving a dead function under the old name behind
-- would be exactly the kind of terminology debris this migration exists
-- to clean up.
drop function if exists public.fulfill_order(uuid);

-- === complete_order(): same function, updated literals ===
--
-- Structurally unchanged (still Shipped -> Completed, still direct
-- buyer_id ownership, still the same atomic pattern) — only the literal
-- comparison and outcome value are updated to match.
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
  where id = p_order_id and status = 'Shipped'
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

  return query select v_order_id, 'not_shipped';
end;
$$;

revoke all on function public.complete_order(uuid) from public;
grant execute on function public.complete_order(uuid) to authenticated;
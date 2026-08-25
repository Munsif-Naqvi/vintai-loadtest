-- Migration: get_supplier_monthly_gmv()
--
-- === Discrepancy found during inspection, adapted accordingly ===
--
-- This milestone's spec describes the qualifying rule as "Paid ->
-- counts, Shipped -> counts, Cancelled -> does not count." The actual
-- current order_status enum has no 'Cancelled' value at all — it is
-- ('Pending', 'Paid', 'Shipped', 'Completed', 'Payment Failed'), per
-- 20260828000000_fulfilled_to_shipped.sql (the most recent migration
-- touching this enum). Adapted as follows:
--   - 'Payment Failed' is treated as this system's actual equivalent of
--     the spec's assumed 'Cancelled' — same purpose: a payment attempt
--     that did not result in a real transaction, so it is excluded.
--   - 'Completed' is INCLUDED in the qualifying set, despite not being
--     mentioned in the spec at all. Completed is the state immediately
--     after Shipped (the buyer confirming receipt) — excluding it would
--     mean a real, fully-paid, fully-shipped order stops counting
--     toward GMV the moment the transaction actually finishes
--     successfully, which contradicts the spirit of "Paid and Shipped
--     both count."
--   - 'Pending' is excluded — no successful payment has occurred yet.
--
-- Qualifying set: ('Paid', 'Shipped', 'Completed').
--
-- === Security: SECURITY INVOKER, no supplier_id parameter ===
--
-- Deliberately not SECURITY DEFINER, unlike most write-side RPCs
-- elsewhere in this project — this is a pure read that the EXISTING
-- orders_select_supplier RLS policy already correctly scopes. Running
-- as SECURITY INVOKER means this function has no elevated privilege at
-- all: if RLS would hide a row from the calling supplier, this function
-- cannot see it either, full stop. The explicit
-- `listings.supplier_id = auth.uid()` condition below is intentionally
-- redundant with that RLS policy — belt and suspenders, not a
-- replacement for it, kept for clarity to a future reader rather than
-- relying silently on RLS alone.
--
-- No supplier_id parameter exists at all — the function always resolves
-- "the calling supplier" via auth.uid() internally. This is a stronger
-- guarantee than an ownership check on a passed-in id: there is no
-- parameter a supplier could misuse to even attempt naming another
-- supplier.
--
-- === Reusable for future date ranges ===
--
-- Takes p_month_start/p_month_end as explicit parameters rather than
-- hardcoding "current month" inside the function — this milestone's
-- calling code (getSupplierMonthlyGmv, TS layer) is what decides to use
-- the current month; the function itself is already general enough for
-- a future "previous month" or "specific month" feature to reuse
-- without any change here.
create or replace function public.get_supplier_monthly_gmv(
  p_month_start timestamptz,
  p_month_end timestamptz
)
returns numeric
language sql
security invoker
set search_path = public
stable
as $$
  select coalesce(sum(orders.total_price), 0)
  from public.orders
  join public.listings on listings.id = orders.listing_id
  where listings.supplier_id = auth.uid()
    and orders.status in ('Paid', 'Shipped', 'Completed')
    and orders.created_at >= p_month_start
    and orders.created_at < p_month_end;
$$;

revoke all on function public.get_supplier_monthly_gmv(timestamptz, timestamptz) from public;
grant execute on function public.get_supplier_monthly_gmv(timestamptz, timestamptz) to authenticated;
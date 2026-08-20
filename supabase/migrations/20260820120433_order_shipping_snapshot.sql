-- Migration: order-level shipping snapshot columns
--
-- Added directly to public.orders, not a separate table — consistent
-- with this milestone's own guidance ("prefer that over introducing
-- unnecessary tables") and with how price/title are already snapshotted
-- directly onto orders (unit_price, listing_title) rather than joined
-- live from listings. Shipping info follows the exact same "snapshot at
-- purchase time" pattern already established here.
--
-- Nullable at the database level, deliberately: existing orders created
-- before this migration have no shipping data and cannot be
-- retroactively given a real address. Required-ness for NEW orders is
-- enforced at the application level (see the shipping validation schema
-- and initiatePurchase) — every order created going forward always
-- populates these through that required validation. state/postal_code
-- are nullable at the application level too, per the milestone's own
-- "nullable if appropriate" — not every country uses both.
--
-- No new RLS needed: these are columns on a table already fully
-- protected by force row level security with exactly two SELECT
-- policies (orders_select_buyer, orders_select_supplier), both already
-- correctly ownership-scoped. Adding columns to an already-protected
-- table doesn't require new policies — the existing row-level scoping
-- covers every column on the row, shipping included.

alter table public.orders
  add column recipient_name text,
  add column phone text,
  add column address text,
  add column city text,
  add column state text,
  add column postal_code text,
  add column country text;

comment on column public.orders.recipient_name is 'Shipping recipient name, snapshotted at purchase time — not the buyer profile, may differ.';
comment on column public.orders.address is 'Shipping street address, snapshotted at purchase time.';
comment on column public.orders.state is 'Nullable — not every country uses a state/province field.';
comment on column public.orders.postal_code is 'Nullable — not every country uses a postal code.';
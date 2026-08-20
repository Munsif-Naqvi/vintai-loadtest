-- Migration: address_line_2 on orders
--
-- Genuine new column, not a UI-only field — the checkout/shipping
-- requirements explicitly require the supplier to see "address line 2,
-- if supplied" as a distinct field later, so it needs its own real
-- storage rather than being concatenated into the existing `address`
-- column (which now represents address line 1 specifically).
--
-- Same reasoning as every other shipping column: nullable at the
-- database level (optional field, and pre-existing orders have none),
-- protected by the same existing orders RLS (force row level security,
-- orders_select_buyer/orders_select_supplier) with no new policy needed
-- — this is a new column on an already-protected table.

alter table public.orders
  add column address_line_2 text;

comment on column public.orders.address_line_2 is 'Shipping address line 2 (optional), snapshotted at purchase time alongside address (line 1).';
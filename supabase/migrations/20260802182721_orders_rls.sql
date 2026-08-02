-- Migration: enable and force RLS on public.orders, define baseline policies
-- INSERT/UPDATE are intentionally omitted: orders are created by the backend
-- after successful payment and progressed through fulfillment by the
-- backend, both via the service role, which bypasses RLS entirely.

alter table public.orders enable row level security;
alter table public.orders force row level security;

-- SELECT: a buyer can view their own orders
create policy "orders_select_buyer"
  on public.orders
  for select
  to authenticated
  using (buyer_id = auth.uid());

-- SELECT: a supplier can view orders placed against their own listings
create policy "orders_select_supplier"
  on public.orders
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.listings
      where listings.id = orders.listing_id
        and listings.supplier_id = auth.uid()
    )
  );

-- INSERT: intentionally no policy — orders are created only by the
-- backend via the service role after successful payment, never by clients.

-- UPDATE: intentionally no policy — fulfillment status progression is
-- handled by the backend via the service role, never by clients.

-- DELETE: intentionally no policy — no client, authenticated or
-- otherwise, may delete rows through the API.

-- Admin override policies (e.g. full SELECT for admins) are intentionally
-- deferred to a future migration.
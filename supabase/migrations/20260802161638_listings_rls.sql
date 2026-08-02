-- Migration: enable RLS on public.listings and define baseline policies
-- Kept modular (one concern per policy) so admin-override policies can be
-- added later without editing these.

alter table public.listings enable row level security;
alter table public.listings force row level security;

-- SELECT: anyone can view listings that are Published
create policy "listings_select_published"
  on public.listings
  for select
  to public
  using (status = 'Published');

-- SELECT: a supplier can view all of their own listings, regardless of status
create policy "listings_select_own"
  on public.listings
  for select
  to authenticated
  using (supplier_id = auth.uid());

-- INSERT: a supplier may only create listings attributed to themselves
create policy "listings_insert_own"
  on public.listings
  for insert
  to authenticated
  with check (supplier_id = auth.uid());

-- UPDATE: a supplier may only update their own listings
create policy "listings_update_own"
  on public.listings
  for update
  to authenticated
  using (supplier_id = auth.uid())
  with check (supplier_id = auth.uid());

-- DELETE: intentionally no policy — no client, authenticated or
-- otherwise, may delete rows through the API.
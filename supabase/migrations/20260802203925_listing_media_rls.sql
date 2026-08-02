-- Migration: enable and force RLS on public.listing_media, define baseline policies
-- Ownership is derived from the parent listing (listing_media has no
-- supplier_id of its own), checked via EXISTS subqueries against
-- public.listings.
-- Kept modular (one concern per policy) so admin-override policies can be
-- added later without editing these.

alter table public.listing_media enable row level security;
alter table public.listing_media force row level security;

-- SELECT: anyone can view media belonging to a Published listing
create policy "listing_media_select_public"
  on public.listing_media
  for select
  to public
  using (
    exists (
      select 1
      from public.listings
      where listings.id = listing_media.listing_id
        and listings.status = 'Published'
    )
  );

-- SELECT: a supplier can view media belonging to their own listings,
-- regardless of listing status
create policy "listing_media_select_own"
  on public.listing_media
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.listings
      where listings.id = listing_media.listing_id
        and listings.supplier_id = auth.uid()
    )
  );

-- INSERT: a supplier may only attach media to their own listings
create policy "listing_media_insert_own"
  on public.listing_media
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.listings
      where listings.id = listing_media.listing_id
        and listings.supplier_id = auth.uid()
    )
  );

-- UPDATE: a supplier may only update media belonging to their own listings
create policy "listing_media_update_own"
  on public.listing_media
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.listings
      where listings.id = listing_media.listing_id
        and listings.supplier_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.listings
      where listings.id = listing_media.listing_id
        and listings.supplier_id = auth.uid()
    )
  );

-- DELETE: a supplier may only delete media belonging to their own listings
create policy "listing_media_delete_own"
  on public.listing_media
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.listings
      where listings.id = listing_media.listing_id
        and listings.supplier_id = auth.uid()
    )
  );

-- Admin override policies (e.g. full SELECT/UPDATE/DELETE for admins)
-- are intentionally deferred to a future migration.
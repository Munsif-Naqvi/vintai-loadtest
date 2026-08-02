-- Migration: RLS policies on storage.objects for the listing-media bucket
-- Assumes the bucket already exists and RLS is already enabled on
-- storage.objects (enabled by default in Supabase).
-- Object paths follow the format <listing_id>/<uuid>.<extension>; ownership
-- is derived by extracting the first path segment via storage.foldername()
-- and checking it against public.listings.supplier_id.
-- Kept modular (one concern per policy) so admin-override policies can be
-- added later without editing these.

-- SELECT: anyone, including anonymous users, can read objects in the
-- listing-media bucket
create policy "listing_media_objects_select_public"
  on storage.objects
  for select
  to public
  using (bucket_id = 'listing-media');

-- INSERT: a supplier may only upload objects into a folder matching a
-- listing they own
create policy "listing_media_objects_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'listing-media'
    and exists (
      select 1
      from public.listings
      where listings.id = (storage.foldername(name))[1]::uuid
        and listings.supplier_id = auth.uid()
    )
  );

-- UPDATE: a supplier may only update objects belonging to a listing they own
create policy "listing_media_objects_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'listing-media'
    and exists (
      select 1
      from public.listings
      where listings.id = (storage.foldername(name))[1]::uuid
        and listings.supplier_id = auth.uid()
    )
  )
  with check (
    bucket_id = 'listing-media'
    and exists (
      select 1
      from public.listings
      where listings.id = (storage.foldername(name))[1]::uuid
        and listings.supplier_id = auth.uid()
    )
  );

-- DELETE: a supplier may only delete objects belonging to a listing they own
create policy "listing_media_objects_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'listing-media'
    and exists (
      select 1
      from public.listings
      where listings.id = (storage.foldername(name))[1]::uuid
        and listings.supplier_id = auth.uid()
    )
  );

-- Admin override policies are intentionally deferred to a future migration.
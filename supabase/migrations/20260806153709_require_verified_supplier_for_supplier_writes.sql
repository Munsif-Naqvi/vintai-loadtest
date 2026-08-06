-- Migration: require verified suppliers for write access
-- Recreates the existing supplier write (INSERT/UPDATE/DELETE) policies on
-- public.listings, public.live_sessions, public.presentations, and
-- public.listing_media to additionally require that the authenticated
-- user's public.users.supplier_verification_status = 'Verified', on top of
-- the existing ownership checks. SELECT policies, and backend-managed
-- tables (orders, grading_jobs, grading_job_media), are untouched.

-- =========================================================================
-- public.listings
-- =========================================================================

drop policy if exists "listings_insert_own" on public.listings;
create policy "listings_insert_own"
  on public.listings
  for insert
  to authenticated
  with check (
    supplier_id = auth.uid()
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  );

drop policy if exists "listings_update_own" on public.listings;
create policy "listings_update_own"
  on public.listings
  for update
  to authenticated
  using (
    supplier_id = auth.uid()
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  )
  with check (
    supplier_id = auth.uid()
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  );

-- =========================================================================
-- public.live_sessions
-- =========================================================================

drop policy if exists "live_sessions_insert_own" on public.live_sessions;
create policy "live_sessions_insert_own"
  on public.live_sessions
  for insert
  to authenticated
  with check (
    supplier_id = auth.uid()
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  );

drop policy if exists "live_sessions_update_own" on public.live_sessions;
create policy "live_sessions_update_own"
  on public.live_sessions
  for update
  to authenticated
  using (
    supplier_id = auth.uid()
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  )
  with check (
    supplier_id = auth.uid()
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  );

-- =========================================================================
-- public.presentations
-- =========================================================================

drop policy if exists "presentations_insert_own" on public.presentations;
create policy "presentations_insert_own"
  on public.presentations
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = presentations.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  );

drop policy if exists "presentations_update_own" on public.presentations;
create policy "presentations_update_own"
  on public.presentations
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = presentations.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  )
  with check (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = presentations.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  );

-- =========================================================================
-- public.listing_media
-- =========================================================================

drop policy if exists "listing_media_insert_own" on public.listing_media;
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
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  );

drop policy if exists "listing_media_update_own" on public.listing_media;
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
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  )
  with check (
    exists (
      select 1
      from public.listings
      where listings.id = listing_media.listing_id
        and listings.supplier_id = auth.uid()
    )
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  );

drop policy if exists "listing_media_delete_own" on public.listing_media;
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
    and exists (
      select 1
      from public.users
      where users.id = auth.uid()
        and users.supplier_verification_status = 'Verified'
    )
  );
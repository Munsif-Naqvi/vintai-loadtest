-- Migration: allow OutOfStock listings in pre-selection
--
-- Widens live_session_selected_listings_insert_own to match the same
-- Published/OutOfStock eligibility rule already used by the existing
-- ad-hoc presenting picker and present_listing() itself
-- (20260819020000_present_listing_status_check.sql) — the original
-- pre-selection migration was narrower (Published only) by initial
-- design choice, not by any deeper requirement; this brings it in line
-- with the rest of the presenting flow now that OutOfStock is wanted
-- here too. Draft/Archived remain excluded, unchanged.

drop policy "live_session_selected_listings_insert_own" on public.live_session_selected_listings;

create policy "live_session_selected_listings_insert_own"
  on public.live_session_selected_listings
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = live_session_selected_listings.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
    and exists (
      select 1
      from public.listings
      where listings.id = live_session_selected_listings.listing_id
        and listings.supplier_id = auth.uid()
        and listings.status in ('Published', 'OutOfStock')
    )
  );
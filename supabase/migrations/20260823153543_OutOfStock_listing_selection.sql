-- Migration: 20260823153543_OutOfStock_listing_selection.sql
-- Allow suppliers to pre-select both 'Published' and 'OutOfStock' listings for live sessions.

alter policy "live_session_selected_listings_insert_own"
  on public.live_session_selected_listings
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
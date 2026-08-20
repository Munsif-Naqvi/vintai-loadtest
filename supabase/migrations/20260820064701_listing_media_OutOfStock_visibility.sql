-- Migration: Widen listing_media_select_public to include OutOfStock
--
-- Same class of bug as the earlier listings_select_published fix
-- (20260819000000_sync_listing_status_with_inventory.sql), on a
-- different table: listing_media has its OWN independent RLS policy,
-- with its own hardcoded `listings.status = 'Published'` check inside an
-- EXISTS subquery. Widening the listings table's own policy has no
-- effect on this one at all — RLS policies on different tables are
-- fully independent, even when one references the other via a subquery.
--
-- Symptom this fixes: once a listing transitions to OutOfStock, the
-- listing row itself remains visible (per the earlier fix), but every
-- listing_media row for it — including the cover image — becomes
-- invisible under RLS, since this policy's own condition still only
-- matches 'Published'. The listing page correctly shows title/price/the
-- Out of Stock badge, but the cover image silently disappears.
--
-- Same non-weakening reasoning as before: OutOfStock listings are still
-- ordinary public marketplace items, just temporarily depleted — their
-- media was already public while they had stock.

drop policy "listing_media_select_public" on public.listing_media;

create policy "listing_media_select_public"
  on public.listing_media
  for select
  to public
  using (
    exists (
      select 1
      from public.listings
      where listings.id = listing_media.listing_id
        and listings.status in ('Published', 'OutOfStock')
    )
  );
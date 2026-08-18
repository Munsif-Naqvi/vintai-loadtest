import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListingCover } from '../types'

// Separate from getPublishedListings(): retrieves at most one row per
// listing (is_cover = true), not the full media collection, keeping the
// marketplace grid's cost independent of how many images each listing has.
//
// listings!inner(status) + .eq('listings.status', 'Published') enforces
// "only media belonging to publicly discoverable listings" directly in
// the query — a cover on a Draft/Archived/OutOfStock listing is excluded
// here, not filtered out afterward in application code. Listings with no
// cover simply produce no row; they are not represented with a null entry.
export async function getPublishedListingCovers(
  supabase: SupabaseClient
): Promise<PublicListingCover[]> {
  const { data, error } = await supabase
    .from('listing_media')
    .select('listing_id, storage_path, listings!inner(status)')
    .eq('is_cover', true)
    .eq('listings.status', 'Published')

  if (error || !data) {
    return []
  }

  // Strip the embedded listings relation — callers only get listing_id +
  // storage_path, per the public data boundary.
  return data.map((row) => ({
    listing_id: row.listing_id as string,
    storage_path: row.storage_path as string,
  }))
}
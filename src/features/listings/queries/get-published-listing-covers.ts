import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListingCover } from '../types'

// At most one row per listing (is_cover = true), so grid cost doesn't
// grow with image count. The inner join filters to Published/OutOfStock
// listings in the query itself; listings without a cover return no row.
export async function getPublishedListingCovers(
  supabase: SupabaseClient
): Promise<PublicListingCover[]> {
  const { data, error } = await supabase
    .from('listing_media')
    .select('listing_id, storage_path, listings!inner(status)')
    .eq('is_cover', true)
    .in('listings.status', ['Published', 'OutOfStock'])

  if (error || !data) {
    return []
  }

  // Return only listing_id + storage_path.
  return data.map((row) => ({
    listing_id: row.listing_id as string,
    storage_path: row.storage_path as string,
  }))
}
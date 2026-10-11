import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListingCover } from '../types'

// Covers for explicit listing ids, any status: RLS decides visibility
// (own listings always; others when Published/OutOfStock). Used for the
// supplier's own listings and order displays. At most one row per
// listing, none when there's no cover.
export async function getListingCoversByIds(
  supabase: SupabaseClient,
  listingIds: string[]
): Promise<PublicListingCover[]> {
  if (listingIds.length === 0) {
    return []
  }

  const { data, error } = await supabase
    .from('listing_media')
    .select('listing_id, storage_path')
    .eq('is_cover', true)
    .in('listing_id', listingIds)

  if (error || !data) {
    return []
  }

  return data.map((row) => ({
    listing_id: row.listing_id as string,
    storage_path: row.storage_path as string,
  }))
}

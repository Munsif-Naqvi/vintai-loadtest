import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicListingCover } from '../types'

// Refinement 4 (2026-08-28): the general-purpose counterpart to
// getPublishedListingCovers — that one is scoped to the public
// marketplace (status = 'Published' only), which is wrong for a
// supplier viewing their own listings (any status) or an order display
// (the listing behind an order isn't necessarily Published any more).
// This one takes an explicit list of listing_ids instead of a status
// filter and lets the existing listing_media RLS policies decide what's
// actually visible to the caller — listing_media_select_own for a
// supplier's own listings regardless of status,
// listing_media_select_public for anyone else's Published/OutOfStock
// ones. Same "at most one row per listing (is_cover = true), no rows
// for a listing with no cover" contract as getPublishedListingCovers —
// deliberately not the single-listing detail page's own
// fallback-to-first-uploaded-image behavior, since this is a bulk
// list/row query, not a full detail page (see that page's own comment
// for why it fallback differently).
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

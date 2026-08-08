import type { SupabaseClient } from '@supabase/supabase-js'
import type { ListingMedia } from '../types'

// Same pattern as getMyListings()/getListingForEdit(): accepts an
// already-created Supabase client, no Next.js coupling. listing_media has
// no supplier_id of its own, so this query does not itself verify
// ownership — callers must confirm ownership of listingId first (e.g. via
// getListingForEdit), the same way every listing-media Server Action does
// before calling this.
export async function getListingMedia(
  supabase: SupabaseClient,
  listingId: string
): Promise<ListingMedia[]> {
  const { data, error } = await supabase
    .from('listing_media')
    .select('id, listing_id, storage_path, is_cover, created_at')
    .eq('listing_id', listingId)
    .order('created_at', { ascending: true })

  if (error) {
    return []
  }

  return data as ListingMedia[]
}
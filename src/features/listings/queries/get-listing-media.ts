import type { SupabaseClient } from '@supabase/supabase-js'
import type { ListingMedia } from '../types'

// Doesn't check ownership (listing_media has no supplier_id): callers
// must verify the listing first, e.g. via getListingForEdit.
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
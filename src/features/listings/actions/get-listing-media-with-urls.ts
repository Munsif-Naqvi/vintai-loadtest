'use server'

import { createClient } from '@/lib/supabase/server'
import { getListingMedia } from '../queries/get-listing-media'
import type { ListingMedia } from '../types'

const STORAGE_BUCKET = 'listing-media'

// Lets New Listing (a client flow with no listingId route) refetch media
// and public URLs after each change. listing_media has no RLS check of
// its own; callers must already hold a legitimate listingId.
export async function getListingMediaWithUrls(
  listingId: string
): Promise<{ item: ListingMedia; publicUrl: string }[]> {
  const supabase = await createClient()
  const media = await getListingMedia(supabase, listingId)

  return media.map((item) => ({
    item,
    publicUrl: supabase.storage.from(STORAGE_BUCKET).getPublicUrl(item.storage_path).data.publicUrl,
  }))
}

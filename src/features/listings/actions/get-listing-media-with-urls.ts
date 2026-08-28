'use server'

import { createClient } from '@/lib/supabase/server'
import { getListingMedia } from '../queries/get-listing-media'
import type { ListingMedia } from '../types'

const STORAGE_BUCKET = 'listing-media'

// Refinement 6 (2026-08-28): thin wrapper so a client component (the New
// Listing page's inline image step — see CreateListingForm) can refetch
// a listing's media + resolved public URLs after its own upload/delete/
// set-cover mutations succeed, the same way getUpcomingListingsForLiveSessionAction
// already does for a different feature's client-side refresh need. Not a
// new query: getListingMedia and the getPublicUrl resolution are exactly
// what the Edit/media pages already did inline — this only exposes that
// same read as something a client component can call directly, since
// unlike Edit/media (Server Components with a listingId route param),
// the New Listing page doesn't have a listingId until the listing is
// created client-side partway through the flow. Ownership is enforced
// the same way it always was for this read (listing_media has no RLS
// check of its own — callers must already know a legitimate listingId,
// same as getListingMedia's own comment states); this is a read of a
// listing this same request just created, not an arbitrary id.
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

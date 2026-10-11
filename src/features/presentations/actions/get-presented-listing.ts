'use server'

import { createClient } from '@/lib/supabase/server'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import type { PublicListing } from '@/features/listings/types'

// Lets the viewer fetch listing details when a postgres_changes event
// delivers only a listing_id.
export async function getPresentedListingDetails(
  listingId: string
): Promise<PublicListing | null> {
  const supabase = await createClient()
  return getPublishedListingById(supabase, listingId)
}
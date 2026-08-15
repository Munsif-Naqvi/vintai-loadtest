'use server'

import { createClient } from '@/lib/supabase/server'
import { getPublishedListingById } from '@/features/listings/queries/get-published-listing-by-id'
import type { PublicListing } from '@/features/listings/types'

// Thin wrapper so the reseller viewer's client component (which learns
// about a presentation change via postgres_changes, and only receives
// listing_id from that event's row data) can fetch the corresponding
// listing's public details reactively, without duplicating
// getPublishedListingById's query logic. Called directly (not bound as
// a form action), same convention as getBroadcastConnectionInfo.
export async function getPresentedListingDetails(
  listingId: string
): Promise<PublicListing | null> {
  const supabase = await createClient()
  return getPublishedListingById(supabase, listingId)
}
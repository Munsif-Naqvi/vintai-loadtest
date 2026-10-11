'use server'

import { createClient } from '@/lib/supabase/server'
import { getUpcomingListingsForLiveSession } from '../queries/get-upcoming-listings-for-live-session'
import type { UpcomingListing } from '../queries/get-upcoming-listings-for-live-session'

// Lets the reseller viewer refetch upcoming listings when a
// postgres_changes event arrives (those rows lack joined listing
// details). Always a full refetch: the list is small and this can't
// drift from the DB.
export async function getUpcomingListingsForLiveSessionAction(
  liveSessionId: string
): Promise<UpcomingListing[]> {
  const supabase = await createClient()
  return getUpcomingListingsForLiveSession(supabase, liveSessionId)
}
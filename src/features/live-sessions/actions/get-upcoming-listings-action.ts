'use server'

import { createClient } from '@/lib/supabase/server'
import { getUpcomingListingsForLiveSession } from '../queries/get-upcoming-listings-for-live-session'
import type { UpcomingListing } from '../queries/get-upcoming-listings-for-live-session'

// Thin wrapper so the reseller viewer's client component (which learns
// about a selection or presentation change via postgres_changes, but
// those events' raw rows don't carry joined listing details) can
// refetch the current upcoming list reactively, without duplicating
// getUpcomingListingsForLiveSession's query logic. Called directly, same
// convention as getPresentedListingDetails.
//
// A full refetch on every relevant change event, not a partial/
// incremental update — this list is always small (a handful of listings
// a supplier plans to show), so refetching the whole thing is simpler
// and avoids any risk of local state drifting from the true DB state,
// at negligible cost.
export async function getUpcomingListingsForLiveSessionAction(
  liveSessionId: string
): Promise<UpcomingListing[]> {
  const supabase = await createClient()
  return getUpcomingListingsForLiveSession(supabase, liveSessionId)
}
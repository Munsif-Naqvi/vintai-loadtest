'use server'

import { createClient } from '@/lib/supabase/server'
import { getSelectedListingsForLiveSession } from '../queries/get-selected-listings-for-live-session'
import type { SelectedListing } from '../queries/get-selected-listings-for-live-session'

// Thin wrapper so the reseller viewer's client component (which learns
// about a selection change via postgres_changes, but that event's raw
// row only carries live_session_id/listing_id — not joined listing
// details or the already_shown flag) can refetch the full, correctly
// computed selection reactively, without duplicating
// getSelectedListingsForLiveSession's query logic. Called directly, same
// convention as getPresentedListingDetails.
//
// A full refetch on every change event, not a partial/incremental
// update — this list is always small (a handful of listings a supplier
// plans to show), so refetching the whole thing is simpler and avoids
// any risk of local state drifting from the true DB state, at
// negligible cost.
export async function getSelectedListingsForLiveSessionAction(
  liveSessionId: string
): Promise<SelectedListing[]> {
  const supabase = await createClient()
  return getSelectedListingsForLiveSession(supabase, liveSessionId)
}
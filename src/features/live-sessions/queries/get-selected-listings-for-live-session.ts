import type { SupabaseClient } from '@supabase/supabase-js'
import type { UpcomingListing } from './get-upcoming-listings-for-live-session'
import { getAlreadyPresentedThisSelection } from './get-already-presented-this-selection'

export interface SelectedListing extends UpcomingListing {
  // Drives the supplier's "Presented" badge (see getAlreadyPresentedThisSelection).
  presented: boolean
}

// The supplier's full selection, including presented listings, so they
// stay visible with a Remove option. Separate from
// getUpcomingListingsForLiveSession, which always hides presented ones.
// RLS (live_session_selected_listings_select_own) scopes it to the owner.
export async function getSelectedListingsForLiveSession(
  supabase: SupabaseClient,
  liveSessionId: string
): Promise<SelectedListing[]> {
  const { data: selections, error } = await supabase
    .from('live_session_selected_listings')
    .select('listing_id, created_at, listings(id, title, brand, category, price, declared_grade)')
    .eq('live_session_id', liveSessionId)

  if (error || !selections) {
    return []
  }

  const rows = selections as unknown as {
    listing_id: string
    created_at?: string
    listings: UpcomingListing | null
  }[]

  const alreadyPresented = await getAlreadyPresentedThisSelection(supabase, liveSessionId, rows)

  return rows
    .map((row) =>
      row.listings ? { ...row.listings, presented: alreadyPresented.get(row.listing_id) ?? false } : null
    )
    .filter((listing): listing is SelectedListing => listing !== null)
}

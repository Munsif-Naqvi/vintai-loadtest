import type { SupabaseClient } from '@supabase/supabase-js'
import type { UpcomingListing } from './get-upcoming-listings-for-live-session'
import { getAlreadyPresentedThisSelection } from './get-already-presented-this-selection'

export interface SelectedListing extends UpcomingListing {
  // Refinement 3 (2026-08-28): surfaced purely for the supplier's own
  // "Presented" badge — same underlying fact
  // getUpcomingListingsForLiveSession uses to hide a listing from
  // viewers, just exposed as a flag here instead of a filter. No new
  // domain state: this is read straight from the existing
  // `presentations` table via getAlreadyPresentedThisSelection.
  presented: boolean
}

// Refinement 2 (2026-08-28): the supplier's own present page needs the
// FULL current selection — including a listing that's already been
// presented — so it stays visible there with a Remove option instead of
// silently reappearing as "available to add" (which would fail on the
// live_session_selected_listings primary key, since the row was never
// removed). This is deliberately a separate, simpler query from
// getUpcomingListingsForLiveSession rather than a parameter on it: that
// function's whole purpose is hiding already-presented listings for
// viewers, and reusing it here would mean threading a flag through the
// one thing it's meant to always do. RLS
// (live_session_selected_listings_select_own) is what actually scopes
// this to the calling supplier's own session.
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

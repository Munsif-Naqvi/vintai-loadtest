import type { SupabaseClient } from '@supabase/supabase-js'

export interface UpcomingListing {
  id: string
  title: string
  brand: string
  category: string
  price: number
  declared_grade: 'A' | 'B'
}

// Simplified design (2026-08-26, revised from the original Option A+B):
// "Upcoming" now means exactly one thing — selected, and never yet
// presented in this session. No "already shown" tag, no keeping a
// presented listing in the list. The instant a listing has any
// presentations row for this session, it drops out of this result
// permanently (for this session) — the supplier can still re-present it
// via the existing, completely separate ad-hoc picker at any time; it
// just won't appear here again. This also means the currently-active
// listing needs no special exclusion of its own: present_listing()
// inserts its presentations row synchronously as part of the same
// switch that makes it active, so by the time anything re-fetches this
// list, the active listing already has a presentations row and is
// already excluded by the same rule as any other previously-shown one.
//
// Reused by both the supplier's present page and the reseller's watch
// page — deliberately ONE function, not two. RLS
// (live_session_selected_listings_select_public / _select_own,
// presentations_select_public / _select_own) transparently scopes what's
// visible depending on who's asking.
//
// Two queries, not one complex join: the Supabase JS query builder
// doesn't express "exclude rows with a matching presentations row" as a
// clean single call, and this runs infrequently (page load / a realtime
// event, not a hot path) — a second, small query against presentations,
// used to filter in application code, is simpler and just as correct.
export async function getUpcomingListingsForLiveSession(
  supabase: SupabaseClient,
  liveSessionId: string
): Promise<UpcomingListing[]> {
  const { data: selections, error: selectionsError } = await supabase
    .from('live_session_selected_listings')
    .select('listing_id, listings(id, title, brand, category, price, declared_grade)')
    .eq('live_session_id', liveSessionId)

  if (selectionsError || !selections) {
    return []
  }

  const listingIds = selections
    .map((row) => (row as unknown as { listing_id: string }).listing_id)
    .filter(Boolean)

  if (listingIds.length === 0) {
    return []
  }

  const { data: presented } = await supabase
    .from('presentations')
    .select('listing_id')
    .eq('live_session_id', liveSessionId)
    .in('listing_id', listingIds)

  const alreadyPresentedIds = new Set(
    (presented ?? []).map((row) => (row as { listing_id: string }).listing_id)
  )

  return selections
    .map((row) => (row as unknown as { listings: UpcomingListing | null }).listings)
    .filter((listing): listing is UpcomingListing => listing !== null)
    .filter((listing) => !alreadyPresentedIds.has(listing.id))
}